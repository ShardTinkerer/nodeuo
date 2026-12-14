// `[stable` — pet stable system. Stores tame pets so they don't decay
// or wander off while the master is logged out / away. ServUO models
// this as a per-player `Stabled` array on the PlayerMobile; we store
// the same data on the mobile itself so save/load picks it up.
//
// Subcommands:
//   list       enumerate currently stabled pets
//   store      store an adjacent owned pet (max 5 by default)
//   withdraw <name>   recover a stabled pet by its name
//   pickall    withdraw every stabled pet at once

// Audit #31 P2 #5 — stable cap formula. ServUO `AnimalTrainer.cs` reads
// `sklsum = Taming + AnimalLore + Veterinary` (face-value sum) and tiers:
//   ≥ 240 → 5 slots, ≥ 200 → 4, ≥ 160 → 3, else 2  (+rewardStableSlots)
// Earlier impl read only Taming and gave 5+(t-60)/20 → at GM 7 slots,
// at 120 = 8. ServUO caps at 5 for free players, so a pure-tamer got
// +3 phantom slots; conversely a pure-Tamer with 0 Vet/Lore lost
// legitimate slots. Skill ids from `apps/scripts/src/data/config/skills.json`:
//   3 = Animal Lore, 36 = Animal Taming, 40 = Veterinary.
import { normalizeSkillValue } from '../../_rules.js';
import { childrenOf } from '../../_inventory.js';
import { allMobiles, sendToClientsNear } from '../../_spatial.js';
import { mobileBySerial } from '../../_entities.js';
import { destroyItemBySerial } from '../../_items.js';
import { createMobile, destroyMobileBySerial } from '../../_mobiles.js';
const STABLE_COST = 30;
function stableCapFor(mob) {
  const taming = normalizeSkillValue(mob?.skills?.[36] ?? mob?.skills?.['36'] ?? 0);
  const lore   = normalizeSkillValue(mob?.skills?.[3]  ?? mob?.skills?.['3']  ?? 0);
  const vet    = normalizeSkillValue(mob?.skills?.[40] ?? mob?.skills?.['40'] ?? 0);
  const sklsum = taming + lore + vet;
  let max = sklsum >= 240 ? 5
          : sklsum >= 200 ? 4
          : sklsum >= 160 ? 3
          : 2;
  max += (mob?.rewardStableSlots | 0);
  return max;
}
// PHASE DJ: 30-day expiration. Pets stabled longer than this without a
// withdraw are released into the wild on next `[stable list/withdraw`.
const STABLE_EXPIRY_MS = 30 * 24 * 60 * 60 * 1000;

// Reserve the complete fee before consuming any pile. A failed store,
// claim or batch claim must not destroy the player's remaining gold.
function planPayment(api, mob, cost) {
  const account = mob.client?.account;
  if (!account || ['GM', 'Admin'].includes(account.accessLevel) || !cost) return () => {};
  const pack = api.game?.inventory?.findBackpack?.(mob)
    ?? api.game?.inventory?.findEquipped?.(mob, 21);
  if (!pack) return null;
  let remaining = cost;
  const charges = [];
  for (const item of childrenOf(api, pack)) {
    if (item.itemId !== 0x0EED) continue;
    const available = item.amount ?? 1;
    if (available < 1) continue;
    const debit = Math.min(available, remaining);
    charges.push({ item, left: available - debit });
    remaining -= debit;
    if (!remaining) break;
  }
  if (remaining) return null;
  return (state) => {
    for (const { item, left } of charges) {
      if (!left) destroyItemBySerial(api, item.serial);
      else {
        item.amount = left;
        api.world.markEntityProperties?.(item, 'item');
      }
    }
    state.sendSystemMessage(`The animal trainer takes ${cost} gold.`);
  };
}

function broadcastIncoming(api, mob) {
  if (!api.protocol?.mobileIncoming) return;
  const incoming = api.protocol.mobileIncoming({
    serial: mob.serial, body: mob.body, x: mob.x, y: mob.y, z: mob.z,
    direction: mob.direction, hue: mob.hue, flags: mob.flags,
    notoriety: mob.notoriety, equipment: [],
  });
  // BUGFIX #78 (PHASE DJ): visibility-gate. The previous global loop
  // shipped 0x78 mobileIncoming to every connected client on the
  // shard whenever someone withdrew a pet. Same bug class as #65 but
  // unmissed during the audit pass because stable was buried.
  sendToClientsNear(api, mob, incoming);
}

function pruneExpired(mob, now = Date.now()) {
  const slots = mob.stabled;
  const before = slots.length;
  for (let i = slots.length - 1; i >= 0; i--) {
    const since = slots[i].stabledAt;
    if (since != null && now - since >= STABLE_EXPIRY_MS) slots.splice(i, 1);
  }
  if (before !== slots.length) mob._world?.markEntityProperties?.(mob, 'mobile');
  return before - slots.length;
}

function followerCost(snapshot) {
  return Math.max(0, (snapshot._followerCost ?? snapshot.controlSlots ?? 1) | 0);
}

function claimPets(api, ctx, first, count, batch = false) {
  const mob = ctx.sender;
  const snapshots = mob.stabled.slice(first, first + count);
  const slots = snapshots.reduce((sum, snapshot) => sum + followerCost(snapshot), 0);
  if ((mob.followers | 0) + slots > (mob.followersMax ?? 5)) {
    ctx.state.sendSystemMessage('You have too many followers to claim these pets.');
    return;
  }
  const total = STABLE_COST * snapshots.length;
  const pay = planPayment(api, mob, total);
  if (!pay) {
    ctx.state.sendSystemMessage(`You need ${total} gold to claim ${batch ? 'them all' : 'a pet'}.`);
    return;
  }
  // Prepare the entire group before removing slots or taking gold. Until
  // committed, removal must not release any of the owner's active slots.
  const created = [];
  try {
    for (const snapshot of snapshots) {
      const pet = createMobile(api, api.world, {
        ...snapshot, serial: undefined, x: mob.x, y: mob.y, z: mob.z, map: mob.map,
        controlMaster: mob.serial >>> 0, controlled: true, team: mob.serial >>> 0,
        _followerCost: 0, _listensToSpeech: true, _speechKeywords: ['all'], petCommand: 'follow',
      });
      if (!pet) throw new Error('Failed to create a stabled pet');
      created.push(pet);
    }
  } catch {
    for (const pet of created) destroyMobileBySerial(api, pet.serial);
    ctx.state.sendSystemMessage('Unable to return the pets. They remain in the stable.');
    return;
  }
  mob.stabled.splice(first, snapshots.length);
  mob.followers = (mob.followers | 0) + slots;
  for (const [i, pet] of created.entries()) {
    pet._followerCost = followerCost(snapshots[i]);
    api.world._pets?.add(pet.serial);
  }
  api.world.markEntityProperties?.(mob, 'mobile');
  pay(ctx.state);
  for (const pet of created) {
    api.ai?.attach?.(pet, 'pet', { command: 'follow', targetSerial: 0 });
    broadcastIncoming(api, pet);
  }
  ctx.state.sendSystemMessage(batch
    ? `${created.length} pet${created.length === 1 ? '' : 's'} returned.`
    : `${created[0].name ?? created[0].kind} returns to your side.`);
}

export default function register(api) {
  if (!api.commands) return () => {};

  function adjacentMyPet(mob) {
    const candidates = api.game?.mobilesNear?.(mob, { range: 1, self: mob })
      ?? api.query?.mobilesNear?.(mob, 1, mob)
      ?? allMobiles(api);
    for (const m of candidates) {
      if (m === mob) continue;
      if ((m.controlMaster >>> 0) !== (mob.serial >>> 0)) continue;
      if (m.map !== mob.map) continue;
      if (Math.abs(m.x - mob.x) > 1 || Math.abs(m.y - mob.y) > 1) continue;
      return m;
    }
    return null;
  }

  api.commands.register({
    name: 'stable',
    help: '[stable <list|store|withdraw|pickall>',
    access: 'Player',
    run(ctx) {
      const sub = String(ctx.args[0] ?? '').toLowerCase();
      const mob = ctx.sender;
      mob.stabled ??= mob._stable ?? [];

      if (sub === 'gump') {
        // Open the client-side PetStableGump. The client subscribes to
        // chat:system, watches for the sentinel `@@OPEN_STABLE_GUMP@@`,
        // and toggles the gump. We follow up with one STABLE-prefixed
        // line per slot so the gump can populate its rows without an
        // extra round-trip.
        pruneExpired(mob);
        const cap = stableCapFor(mob);
        ctx.state.sendSystemMessage('@@OPEN_STABLE_GUMP@@');
        for (let i = 0; i < Math.max(cap, mob.stabled.length); i++) {
          const p = mob.stabled[i];
          if (!p) {
            ctx.state.sendSystemMessage(`STABLE ${i} empty`);
          } else {
            const kind = (p.kind ?? '?').replace(/\s+/g, '-');
            const name = (p.name ?? p.kind ?? '?').replace(/\s+/g, '_');
            const hp = p.hp | 0;
            const hpMax = p.hpMax | 0 || hp;
            ctx.state.sendSystemMessage(`STABLE ${i} ${kind} ${name} ${hp}/${hpMax}`);
          }
        }
        return;
      }

      if (sub === 'list' || !sub) {
        const expired = pruneExpired(mob);
        if (expired > 0) {
          ctx.state.sendSystemMessage(
            `${expired} stabled pet${expired === 1 ? '' : 's'} reached the 30-day boarding limit and ran off.`,
          );
        }
        if (mob.stabled.length === 0) {
          ctx.state.sendSystemMessage('You have no stabled pets.');
          return;
        }
        const now = Date.now();
        const lines = mob.stabled.map((p, i) => {
          const days = p.stabledAt != null
            ? Math.floor((now - p.stabledAt) / (24 * 60 * 60 * 1000))
            : 0;
          return `  ${i + 1}. ${p.name ?? p.kind} (${days} days boarded)`;
        });
        ctx.state.sendSystemMessage([`Stabled (${mob.stabled.length}/${stableCapFor(mob)}):`, ...lines].join('\n'));
        return;
      }

      if (sub === 'store' || sub === 'deposit') {
        pruneExpired(mob);
        if (mob.stabled.length >= stableCapFor(mob)) {
          ctx.state.sendSystemMessage(`Stable is full (${stableCapFor(mob)}).`);
          return;
        }
        const pet = adjacentMyPet(mob);
        if (!pet) {
          ctx.state.sendSystemMessage('Stand next to your pet first.');
          return;
        }
        // Audit #34 P2 #4 — ServUO `AnimalTrainer.EndStable` refuses
        // five pet states: dead, summoned, combat-busy, allured, and
        // pack-animal-with-cargo. Without these gates a player could
        // park summoned dragons, dead bonded pets, or pack horses full
        // of loot (free vault) in the stable.
        if (pet.ghost || (pet.hp ?? 0) <= 0) {
          ctx.state.sendSystemMessage('I cannot stable a dead pet.');
          return;
        }
        if (pet.summoned || pet.summonedUntil) {
          ctx.state.sendSystemMessage('I cannot stable summoned creatures.');
          return;
        }
        if ((pet._combatTarget | 0) > 0 || (pet._combatUntil ?? 0) > Date.now()) {
          const tgt = pet._combatTarget ? mobileBySerial(api, pet._combatTarget) : null;
          if (tgt && tgt.map === pet.map
              && Math.max(Math.abs(tgt.x - pet.x), Math.abs(tgt.y - pet.y)) <= 12) {
            ctx.state.sendSystemMessage('Your pet seems busy fighting.');
            return;
          }
        }
        // Pack animal cargo refuse — reverse parent index lookup.
        const isPackAnimal = ['pack horse', 'pack llama', 'beetle', 'giant beetle']
          .includes((pet.kind ?? '').toLowerCase())
          || ['pack horse', 'pack llama', 'beetle']
          .includes((pet.name ?? '').toLowerCase());
        if (isPackAnimal) {
          let hasCargo = false;
          for (const it of childrenOf(api, pet)) {
            if (it.layer === 21) { hasCargo = true; break; }  // backpack
          }
          if (hasCargo) {
            ctx.state.sendSystemMessage('I will not stable that with cargo.');
            return;
          }
        }
        const pay = planPayment(api, mob, STABLE_COST);
        if (!pay) {
          ctx.state.sendSystemMessage(`You need ${STABLE_COST} gold to stable a pet.`);
          return;
        }
        const stable = api.systems?.petStable?.stable;
        if (stable?.deposit) {
          const result = stable.deposit(null, mob, pet, { slots: stableCapFor(mob) });
          if (!result.ok) {
            ctx.state.sendSystemMessage(result.reason === 'carrying-items'
              ? 'I will not stable that with cargo.' : 'I cannot stable that creature.');
            return;
          }
        } else {
          // Lightweight script hosts can omit the engine stable service.
          const fields = ['serial', 'kind', 'name', 'body', 'hue', 'hp', 'hpMax', 'str', 'dex', 'int',
            'mana', 'manaMax', 'stam', 'stamMax', 'notoriety', 'controlMaster', 'map', 'bonded',
            'tameSince', 'skills', 'armor', 'resists', 'attackInterval', 'loyalty', 'hunger',
            'controlSlots', '_followerCost', 'petXp', 'petLevel', 'lineage', 'nextBreedingAt',
            '_origPetHpMax', '_origPetStr', 'petTrainingAbilities', '_petTrainingBaseline',
            '_petBonusDamage', '_petCaster', '_petFireBreath', '_petPoisonAttack'];
          const snapshot = Object.fromEntries(fields.map((key) => [key, pet[key]]));
          mob.stabled.push({ ...snapshot, stabledAt: Date.now() });
        }
        pay(ctx.state);
        // Drop pet from the world through the mobile lifecycle.
        if (api.protocol?.removeEntity) {
          const rm = api.protocol.removeEntity(pet.serial);
          sendToClientsNear(api, pet, rm);
        }
        destroyMobileBySerial(api, pet.serial);
        api.ai?.detach?.(pet);
        api.world.markEntityProperties?.(mob, 'mobile');
        ctx.state.sendSystemMessage(`${pet.name ?? pet.kind} is now stabled.`);
        return;
      }

      if (sub === 'withdraw' || sub === 'claim') {
        // The `withdraw` path is 1-indexed for the `[stable list` text UI;
        // the `claim` alias is 0-indexed because the PetStableGump on the
        // client maps slot ids straight from the STABLE-prefixed lines.
        const raw = Number(ctx.args[1] ?? (sub === 'claim' ? 0 : 1)) | 0;
        const idx = sub === 'claim' ? Math.max(0, raw) : Math.max(0, raw - 1);
        const snap = mob.stabled[idx];
        if (!snap) { ctx.state.sendSystemMessage('No pet at that slot.'); return; }
        if (snap.stabledAt != null && Date.now() - snap.stabledAt >= STABLE_EXPIRY_MS) {
          pruneExpired(mob);
          ctx.state.sendSystemMessage('That pet has reached the 30-day boarding limit.');
          return;
        }
        claimPets(api, ctx, idx, 1);
        return;
      }

      if (sub === 'pickall') {
        pruneExpired(mob);
        claimPets(api, ctx, 0, mob.stabled.length, true);
        return;
      }

      ctx.state.sendSystemMessage('Usage: [stable <list|store|withdraw <slot>|pickall>');
    },
  });

  return () => api.commands.unregister('stable');
}
