import { CITADEL_BUILDERS } from './citadel.js';
import { enclosure } from './kurak.js';
import { ROOM_BUILDERS } from './underworld-room.js';
// Special handling for active XML sources. Never instantiate a scripted
// encounter just because its base item is present in item-types.json.
import { destroyItemBySerial } from '../../../_items.js';
import { itemBySerial, mobileBySerial } from '../../../_entities.js';
import { findBackpack, findInPack, isInPack } from '../../../_inventory.js';
import { inRange, nearbyClients, nearbyMobiles } from '../../../_spatial.js';
import { teleportMobile } from '../../../_movement.js';
import { consumeOne } from '../_shared/consume.js';
import { buildWealdKey } from '../../../systems/twisted-weald.js';

function accessible(api, item, user, range) {
  if (!user?.client || user.ghost || itemBySerial(api, item.serial) !== item) return false;
  if (item.parent != null) return !!findBackpack(api, user) && isInPack(api, item, user);
  return inRange(item, user, range) && Math.abs(item.z - user.z) <= 16;
}

function removeSource(api, item) {
  if (!destroyItemBySerial(api, item)) return;
  if (!api.protocol?.removeEntity || item.parent != null) return;
  const packet = api.protocol.removeEntity(item.serial);
  for (const mob of nearbyClients(api, item)) {
    try { mob.client.send(packet); } catch { /* disconnected */ }
  }
}

const FOUR_HOURS = 4 * 60 * 60 * 1000;

function updateRose(item, now) {
  const bloom = item.bloom;
  if (!bloom || bloom.petals >= 10 || now < bloom.nextAt) return;
  const grown = 1 + Math.floor((now - bloom.nextAt) / FOUR_HOURS);
  bloom.petals = Math.min(10, bloom.petals + grown);
  bloom.nextAt += grown * FOUR_HOURS;
}

// RoseOfTrinsic.cs. Growth is evaluated on use, including offline time.
function rose(api) {
  return {
    name: 'rose-of-trinsic',
    onUse(_world, item, user) {
      if (!accessible(api, item, user, 2)) return true;
      const now = Date.now();
      updateRose(item, now);
      if (!item.bloom?.petals) {
        user.client.sendSystemMessage?.('There are no petals to pick yet.');
        return true;
      }
      const petals = api.game?.mobile?.giveItem?.(user, {
        definitionId: 'RoseOfTrinsicPetal', name: 'Petal of the Rose of Trinsic', script: 'trinsic-petal',
        itemId: 0x1021, hue: 0x0E, weight: 1, stackable: true, amount: item.bloom.petals,
      }, { randomGrid: true });
      if (petals) {
        item.bloom = { petals: 0, nextAt: now + FOUR_HOURS };
        api.world.markEntityProperties?.(item, 'item');
      } else user.client.sendSystemMessage?.('Make room in your backpack first.');
      return true;
    },
  };
}

function petal(api) {
  return {
    name: 'trinsic-petal',
    onUse(world, item, user) {
      if (!item.parent || !accessible(api, item, user, 0) || !api.statusEffects?.apply) return true;
      if (api.statusEffects.has(user, 'trinsic-petal')) {
        user.client.sendSystemMessage?.('Another petal would have no effect.');
        return true;
      }
      user.str += 5;
      api.statusEffects.apply(user, {
        name: 'trinsic-petal', durationMs: 300_000,
        onRemove(mob) {
          mob.str -= 5;
          world.markEntityProperties?.(mob, 'mobile');
        },
      });
      world.markEntityProperties?.(user, 'mobile');
      consumeOne(api, world, item, user);
      user.client.sendSystemMessage?.('You feel stronger for five minutes.');
      return true;
    },
  };
}

function prism(api) {
  return {
    name: 'prismatic-crystal',
    onUse(_world, item, user) {
      if (item.parent || !accessible(api, item, user, 2)) return true;
      const pack = findBackpack(api, user);
      if (!pack) return true;
      if (findInPack(api, user, it => it.definitionId === 'PrismaticAmber')) {
        user.client.sendSystemMessage?.('You already carry a piece of prismatic amber.');
        return true;
      }
      const amber = api.game?.mobile?.giveItem?.(user, {
        definitionId: 'PrismaticAmber', name: 'Prismatic Amber', itemId: 0x0F25, script: 'prismatic-amber',
        blessed: true, questItem: true, stackable: false, weight: 1,
        amberOwner: user.serial, amberPack: pack.serial,
      }, { randomGrid: true });
      if (amber) removeSource(api, item);
      else user.client.sendSystemMessage?.('Make room in your backpack first.');
      return true;
    },
  };
}

// PrismaticAmber.cs destroys a dropped crystal. A drag temporarily parents
// the item to its owner, so wait for the user to finish the drag.
function amber(api) {
  return {
    name: 'prismatic-amber', hasTick: true,
    onTick(_world, item) {
      const owner = mobileBySerial(api, item.amberOwner);
      if (item.parent === item.amberPack && itemBySerial(api, item.parent)?.parent === item.amberOwner) return;
      if (owner?.client?.heldItem?.serial === item.serial) return;
      removeSource(api, item);
      owner?.client?.sendSystemMessage?.('The prismatic amber crumbles.');
    },
  };
}

function crystalField(api) {
  return {
    name: 'crystal-field-tele', hasTick: true,
    onTick(_world, item) {
      if (Date.now() >= item.fieldExpiresAt) removeSource(api, item);
    },
    onWalkOn(_world, item, user) {
      if (!user?.client || item.parent || !inRange(item, user, 0) || Math.abs(user.z - item.z) > 16
        || itemBySerial(api, item.serial) !== item) return;
      removeSource(api, item);
      if (Math.random() >= 0.5) return;
      const dest = { map: user.map, x: 6523, y: 71, z: -10 };
      const pets = [...nearbyMobiles(api, user, user, 3)].filter(m => m.controlMaster === user.serial && !m.ghost);
      if (teleportMobile(api, user, dest, { refresh: user.client })) {
        for (const pet of pets) teleportMobile(api, pet, dest);
      }
    },
  };
}

const WEED_CREATURES = ['snake', 'mongbat', 'silver-serpent', 'raptor', 'ballem'];
function weeds(api) {
  return {
    name: 'creepy-weeds', hasTick: true,
    onTick(_world, item) {
      if (Date.now() >= item.weedsExpireAt) removeSource(api, item);
    },
    onUse(_world, item, user) {
      if (item.parent || !accessible(api, item, user, 1)) return true;
      const roll = Math.floor(Math.random() * 18);
      const kind = WEED_CREATURES[roll];
      if (kind && !api.spawner.spawn(kind, item)) return true;
      if ([5, 10, 15].includes(roll) && Math.random() < 0.2) {
        const tpl = api.itemTypes.resolve('FNPitchfork');
        if (!tpl?.itemId || !api.game.mobile.giveItem(user, {
          definitionId: tpl.definitionId, itemId: tpl.itemId, contentDef: tpl,
          name: "Farmer Nash's Pitchfork", questItem: true,
        }, { randomGrid: true })) return true;
        user.client.sendSystemMessage?.("You find Farmer Nash's pitchfork in the weeds.");
      }
      removeSource(api, item);
      return true;
    },
  };
}

function automaton(api) {
  // The item scheduler samples nearby players once per second. A player
  // who stands still gets just one roll, even across many timer passes.
  const positions = new WeakMap();
  return {
    name: 'kotl-statue', hasTick: true,
    onTick(world, item) {
      const src = item._xmlSpawnerEntry;
      const group = world._xmlItemGroups?.get(src?.itemGroup);
      if (!group || group.slots[src.index]?.serial !== item.serial || item.parent) return;
      const before = positions.get(item);
      const current = new Map();
      positions.set(item, current);
      for (const user of nearbyClients(api, item, null, 5)) {
        const access = user.client?.account?.accessLevel ?? user.accessLevel ?? 'Player';
        if (user.ghost || (access !== 'Player' && access !== 0)) continue;
        const pos = user.x * 65536 + user.y;
        current.set(user.serial, pos);
        if (before?.get(user.serial) === pos || Math.random() >= 0.5) continue;
        const mob = api.spawner.spawn('kotl-automaton', item);
        if (!mob) continue;
        mob.combatTarget = user.serial;
        mob._xmlSpawnerEntry = { ...src, guardian: true };
        world.markEntityProperties?.(mob, 'mobile');
        group.slots[src.index] = { guardian: mob.serial, x: src.x, y: src.y };
        removeSource(api, item);
        return;
      }
    },
  };
}

// Use the existing Last Words quest and its ordinary turn-in command.
// A second deliberate use next to Verity transfers the journal.
function denthesJournal(api) {
  return {
    name: 'denthes-journal',
    onUse(_world, item, user) {
      const ml = api.mlQuests ?? api.systems?.mlQuests;
      if (!ml?.getQuest?.('last-words') || !accessible(api, item, user, 2)) return true;
      if (item.parent == null) {
        user.client.sendSystemMessage?.('Put the journal in your backpack to read it.');
        return true;
      }
      const q = user.mlQuests?.find(row => row.id === 'last-words' && !row.turnedIn);
      if (!q) {
        if (ml.offer(user, 'last-words').ok) {
          user.client.sendSystemMessage?.("Lord Denthe's journal tells of his final expedition to the Prism of Light. Use it beside Verity in Britain to donate it.");
        }
        return true;
      }
      if (!q.completed) {
        const verity = [...nearbyMobiles(api, user, user, 2)].find(m =>
          !m.client && !m.ghost && m.hp > 0 && Math.abs(m.z - user.z) <= 16 &&
          (m.kind === 'verity' || m.definitionId === 'verity' || m.servuoClass === 'Verity'));
        if (!verity) {
          user.client.sendSystemMessage?.('Bring the journal to Verity in Britain.');
          return true;
        }
        ml.trackTalk(user, verity.serial, 'last-words');
        if (!q.completed) return true;
        consumeOne(api, api.world, item, user);
      }
      user.client.sendSystemMessage?.('Verity has accepted the journal. Use [mlquest turn last-words to collect your reward.');
      return true;
    },
  };
}

export const XML_OBJECT_BUILDERS = [enclosure, ...CITADEL_BUILDERS, ...ROOM_BUILDERS, rose, petal, prism, amber, crystalField, weeds, automaton, denthesJournal, buildWealdKey];
