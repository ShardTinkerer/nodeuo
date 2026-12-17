// Validate the equipped pack before charging points or consuming event items.
// Callers group the delivery and debit in the same mutation-journal operation.
import { createItem, containerChildren } from '../../world/items.js';
import { canCarry, pileWeight, totalContainerWeight } from '../../world/weight.js';
import { resolveBackpack } from '../economy/market-delivery.js';

export function deliverEventItem(world, player, data, freedSlots = 0) {
  const pack = resolveBackpack(world, player);
  if (!pack || pack.locked || pack.lockedDown) return null;
  const weight = pileWeight(data);
  const slots = world._childrenByParent?.get(pack.serial)?.size ?? [...containerChildren(world, pack.serial)].length;
  if (slots - freedSlots >= (pack.capacity ?? 125) || !canCarry(world, player, weight)
    || (pack.maxWeight > 0 && totalContainerWeight(world, pack.serial) + weight > pack.maxWeight)) return null;
  return createItem(world, {
    ...data, parent: pack.serial, movable: true, layer: 0,
    map: player.map, x: 55, y: 55, z: 0, gridX: 55, gridY: 55,
  });
}
