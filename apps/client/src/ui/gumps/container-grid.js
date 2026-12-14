// Grid slots are a presentation detail. Server pixel positions never change
// when a player toggles layouts. Reserve uncontested positions before filling
// collisions so a pile at (0,0) cannot displace an adjacent item.
export function preferredSlot(item, columns, cellWidth, cellHeight) {
  const x = Math.max(0, Math.min(columns - 1, Math.floor((item.gridX | 0) / cellWidth)));
  const y = Math.max(0, Math.floor((item.gridY | 0) / cellHeight));
  return y * columns + x;
}

export function assignContainerSlots(items, columns, cellWidth, cellHeight) {
  const occupied = new Set();
  const result = new Map();
  const collisions = [];
  const sorted = [...items].sort((a, b) => (a.serial >>> 0) - (b.serial >>> 0));
  for (const item of sorted) {
    const serial = item.serial >>> 0;
    if (result.has(serial)) continue;
    const slot = preferredSlot(item, columns, cellWidth, cellHeight);
    if (occupied.has(slot)) collisions.push({ serial, slot });
    else {
      occupied.add(slot);
      result.set(serial, slot);
    }
  }
  // With collisions ordered by preferred cell, the next free slot can only
  // move forward. Avoid rebuilding and scanning an occupied set per item.
  collisions.sort((a, b) => a.slot - b.slot);
  let next = 0;
  for (const { serial, slot } of collisions) {
    if (result.has(serial)) continue;
    next = Math.max(next, slot);
    while (occupied.has(next)) next++;
    result.set(serial, next++);
  }
  return result;
}
