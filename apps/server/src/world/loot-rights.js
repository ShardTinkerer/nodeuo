import { inWorldLayer } from './visibility.js';
import { childrenOf } from './items.js';

// The corpse's private window is shared by drag, carving and quick loot.
// A monster's loot goes to the top contributor and their party. In PvP the
// attacker keeps that priority. On a PvE death, the fallen player's party
// needs that player's explicit consent to recover their possessions early.
export function canLootCorpse(world, corpse, actor, now = Date.now()) {
  if (!actor || !corpse || !inWorldLayer(actor, corpse)) return false;
  const ownerId = corpse.lootOwnerSerial >>> 0;
  if (!ownerId || !(corpse.lootLockUntil > now) || ownerId === actor.serial) return true;
  const party = world.mobiles.get(ownerId)?._party;
  if (
    !party ||
    actor._party !== party ||
    !party.members.includes(actor.serial) ||
    !party.members.includes(ownerId)
  )
    return false;
  return !corpse.recoveryLock || party.canLoot.get(ownerId) === true;
}

// An open container can remain on screen after a teleport or death.
// Verify the bag and all descendants before transferring any of them.
export function canLiftCorpseItem(state, corpse, item) {
  const mob = state.mobile;
  if (
    mob.ghost ||
    mob.dead ||
    mob.hp <= 0 ||
    corpse.map !== mob.map ||
    Math.max(Math.abs(corpse.x - mob.x), Math.abs(corpse.y - mob.y)) > 3 ||
    Math.abs(corpse.z - mob.z) > 16
  )
    return false;
  const account = String(state.accountName ?? state.account?.username ?? mob.accountName ?? '')
    .trim()
    .toLowerCase();
  const pending = [item];
  const seen = new Set();
  while (pending.length) {
    const next = pending.pop();
    if (seen.has(next.serial)) return false;
    seen.add(next.serial);
    if (
      (next.accountBound || next.boundAccount) &&
      (!account ||
        String(next.boundAccount ?? '')
          .trim()
          .toLowerCase() !== account)
    )
      return false;
    for (const child of childrenOf(state.ctx.world, next.serial)) pending.push(child);
  }
  return true;
}
