// The targeting command and reward bazaar share a physical, tagged currency.
// Common treats add five sweets. Collectible rare drops are never currency.
import { playSound } from '@uo/protocol';
import { containerChildren, destroyItem, mutateInventory } from '../../world/items.js';
import { nearbyClients } from '../../world/visibility.js';
import { alive, beside, online, mark, inform } from '../frontier-common.js';
import { resolveBackpack, notifyInventory } from '../economy/market-delivery.js';
import { deliverEventItem } from '../rewards/event-delivery.js';

const CANDY_ID = 'halloween-candy';
const CANDY_ART = 0x469e; // Wrapped candy. Do not spend generic food or reagents sharing artwork.
const COSTUMES = [
  ['witch-hat', 'Witch Hat', 50, 0x1718, 6, 0x455],
  ['pumpkin-head', 'Pumpkin Head', 75, 0x1549, 6, 0x21],
  ['skull-mask', 'Skull Mask', 100, 0x1451, 6, 0x47e],
  ['ghost-shroud', 'Ghost Shroud', 150, 0x2683, 22, 0x481],
  ['vampiric-cloak', 'Vampiric Cloak', 200, 0x1515, 20, 0x26],
  ['mummy-wraps', 'Mummy Wraps', 250, 0x1f04, 22, 0x3e9],
].map(([key, label, cost, itemId, equipLayer, hue]) => ({ key, label, cost, itemId, equipLayer, hue }));

const CANDIES = [
  ['orange', 0x21], ['cinnamon', 0x47], ['blueberry', 0x46], ['vanilla', 0x44e],
  ['spiced apple', 0x44], ['pumpkin', 0x2b], ['dark chocolate', 0x455], ['caramel', 0x35],
].map(([flavour, hue]) => ({
  definitionId: CANDY_ID, itemId: CANDY_ART, name: 'Halloween candy (' + flavour + ')',
  hue, amount: 5, weight: 0, stackable: true,
}));

const RARE_TREATS = [
  { itemId: 0x4691, hue: 0x21, name: 'jack-o-lantern', light: 1 },
  { itemId: 0x1545, hue: 0x000, name: 'bear mask', equipLayer: 6 },
  { itemId: 0x1547, hue: 0x6b6, name: 'deer mask', equipLayer: 6 },
  { itemId: 0x141b, hue: 0x000, name: 'orc mask', equipLayer: 6 },
  { itemId: 0x154b, hue: 0x000, name: 'tribal mask', equipLayer: 6 },
  { itemId: 0x26a3, hue: 0x47e, name: 'spectre mask', equipLayer: 6 },
].map(item => ({ ...item, weight: 1, rare: true }));

const ULTRA_TREATS = [
  { itemId: 0x1605, hue: 0x21, name: 'eerie candy bowl', weight: 1, rare: true, ultra: true },
];

const PRANK_SOUNDS = [
  0x055,  // ghostly howl
  0x375,  // banshee scream
  0x174,  // skeletal rattle
];

let _override = null; // 'on' | 'off' | null

/** True if the Halloween event window is currently active. */
export function isActive(now = new Date()) {
  if (_override === 'on') return true;
  if (_override === 'off') return false;
  // October — month index 9 (0-based). UTC to keep timezone-free.
  return now.getUTCMonth() === 9;
}

/** Admin override. Pass null to clear. */
export function setOverride(mode) {
  if (mode === 'on' || mode === 'off' || mode === null) _override = mode;
}

/**
 * Roll a single trick-or-treat outcome for `mob` from `npc`. Returns:
 *   { kind: 'treat', item }  — caller spawns the item in mob's pack
 *   { kind: 'prank', sound } — caller plays the sound near mob
 *
 * 75 % treat, 25 % prank; among treats 5 % rare (jack-o-lantern).
 */
export function roll(now = Date.now()) {
  const r = Math.random();
  if (r < 0.25) {
    return { kind: 'prank', sound: PRANK_SOUNDS[Math.floor(Math.random() * PRANK_SOUNDS.length)] };
  }
  // Tiered rare roll:
  //   • 0.5% ultra-rare (eerie candy bowl)
  //   • 4.5% rare (masks + jack-o-lantern)
  //   • 95%  common (candy / pumpkin / chocolate)
  const rareRoll = Math.random();
  const pool = rareRoll < 0.005 ? ULTRA_TREATS : rareRoll < 0.05 ? RARE_TREATS : CANDIES;
  const pick = pool[Math.floor(Math.random() * pool.length)];
  return { kind: 'treat', item: { ...pick }, ts: now };
}

function candyStacks(world, pack) {
  if (!pack || pack.locked || pack.lockedDown) return [];
  const found = [], pending = [pack.serial], seen = new Set(pending);
  while (pending.length) {
    for (const it of containerChildren(world, pending.pop())) {
      if (seen.has(it.serial) || it.locked || it.lockedDown || it.movable === false) continue;
      seen.add(it.serial);
      if (it.gumpId || it.container) pending.push(it.serial);
      else if (it.definitionId === CANDY_ID && it.itemId === CANDY_ART &&
        Number.isSafeInteger(it.amount) && it.amount > 0 && it.amount <= 60_000) found.push(it);
    }
  }
  return found;
}

/** The server price list and accessible inventory are the only source of truth. */
export function bazaar(world, player) {
  const candyCount = candyStacks(world, resolveBackpack(world, player)).reduce((n, it) => n + it.amount, 0);
  return { candyCount, active: isActive(), costumes: COSTUMES.map(({ key, label, cost }) => ({ key, label, cost })) };
}

/** Exchange stamped sweets from the wearer's pack, including accessible bags. */
export function redeem(world, player, key) {
  if (!isActive()) return 'The Halloween bazaar is closed.';
  if (!online(world, player) || !alive(player)) return 'You must be alive to trade.';
  const reward = COSTUMES.find(c => c.key === key);
  if (!reward) return 'Unknown costume. Use [trickortreat to browse the bazaar.';
  const pack = resolveBackpack(world, player);
  let needed = reward.cost, released = 0;
  const debit = [];
  for (const it of candyStacks(world, pack)) {
    const take = Math.min(needed, it.amount);
    debit.push([it, take]);
    if (it.amount === take && it.parent === pack.serial) released++;
    needed -= take;
    if (!needed) break;
  }
  if (needed) return `You need ${needed} more Halloween candies.`;
  return mutateInventory(world, () => {
    const gift = deliverEventItem(world, player, {
      definitionId: 'halloween-' + key, name: reward.label, weight: 1, hue: reward.hue,
      itemId: reward.itemId, equipLayer: reward.equipLayer, clothing: true,
    }, released);
    if (!gift) return 'Make room in your backpack for the costume.';
    for (const [it, take] of debit) {
      it.amount -= take;
      if (it.amount === 0) destroyItem(world, it.serial);
      else world.markEntityProperties(it, 'item');
      notifyInventory(player, it, it.amount === 0);
    }
    notifyInventory(player, gift);
    return `You exchanged ${reward.cost} candies for ${gift.name}.`;
  });
}

/** Recheck eligibility on target resolution. A failed delivery spends no cooldown. */
export function apply(api, npc, player, world) {
  if (!isActive() || !online(world, player) || !alive(player)) return null;
  if (!npc || world.mobiles.get(npc.serial) !== npc || npc.client || npc.isPlayer || npc.accountName
    || npc.controlMaster || npc.summoned || npc.hidden || !alive(npc)
    || !(npc.vendor || npc.vocation || api.npcs?.get?.(npc.kind) || [400, 401, 605, 606].includes(npc.body))
    || !beside(player, npc, 2)) {
    inform(player, 'Choose a nearby living townsperson you can see.');
    return null;
  }
  const now = Date.now();
  const recent = (player._treatCooldowns ?? []).filter(entry => entry.until > now);
  if (recent.some(entry => entry.npc === npc.serial)) {
    inform(player, 'They have already given you something recently.');
    return null;
  }
  const result = roll(now);
  return mutateInventory(world, () => {
    let gift;
    if (result.kind === 'treat') {
      const pack = resolveBackpack(world, player);
      const { item } = result;
      if (!item.rare) {
        gift = candyStacks(world, pack).find(it => it.parent === pack.serial && it.hue === item.hue
          && it.amount <= 60_000 - item.amount);
      }
      if (gift) {
        gift.amount += item.amount;
        world.markEntityProperties(gift, 'item');
      } else gift = deliverEventItem(world, player, item);
      if (!gift) {
        inform(player, 'Make room in your backpack first.');
        return null;
      }
    }
    player._treatCooldowns = [...recent, { npc: npc.serial, until: now + 60_000 }];
    mark(world, player);
    if (gift) {
      notifyInventory(player, gift);
      inform(player, `${npc.name} gives you ${result.item.rare ? gift.name : '5 Halloween candies'}. Use [trickortreat to trade.`);
    } else {
      const sound = playSound({ soundId: result.sound, volume: 0xff, x: player.x, y: player.y, z: player.z });
      inform(player, `${npc.name} cackles ominously.`);
      for (const m of nearbyClients(world, player, null, 12)) m.client.send(sound);
    }
    return result;
  });
}
