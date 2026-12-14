// Auction and player-vendor payouts use real, protocol-sized gold piles.
import { containerContentUpdate, removeEntity } from '@uo/protocol';
import { containerChildren, createItem, destroyItem } from '../../world/items.js';

export function resolveBackpack(world, mob) {
  if (!mob) return null;
  for (const item of containerChildren(world, mob.serial)) {
    if ((item.layer | 0) === 21) return item;
  }
  return null;
}

// Keep open backpacks current. A disconnect during notification cannot
// turn an already delivered lot into a second, reclaimable item.
export function notifyInventory(mob, item, removed = false) {
  if (!mob?.client?.send) return;
  try {
    mob.client.send(removed ? removeEntity(item.serial) : containerContentUpdate(item, item.parent));
  } catch { /* the next container snapshot is authoritative */ }
}

export function creditGold(world, mob, amount) {
  const credit = Math.max(0, Math.trunc(Number(amount) || 0));
  if (!Number.isSafeInteger(credit)) return false;
  if (!mob || credit <= 0) return credit === 0;
  const pack = resolveBackpack(world, mob);
  if (!pack) {
    mob.gold = (mob.gold | 0) + credit;
    return true;
  }
  const piles = [];
  try {
    for (let remaining = credit; remaining > 0; remaining -= 60_000) {
      piles.push(createItem(world, {
        itemId: 0x0EED, amount: Math.min(60_000, remaining), parent: pack.serial,
        x: 60, y: 60, z: 0, map: mob.map ?? 1,
        name: 'gold coins', stackable: true,
      }));
    }
  } catch {
    for (const pile of piles) destroyItem(world, pile.serial);
    return false;
  }
  for (const pile of piles) notifyInventory(mob, pile);
  return true;
}
