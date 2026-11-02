/** A complete containment tree, including legacy items absent from indexes. */
export function characterInventorySerials(world, serial) {
  const children = new Map();
  for (const item of world.items.values()) {
    const parent = Number(item.parent) >>> 0;
    if (!parent) continue;
    const rows = children.get(parent) ?? [];
    rows.push(item.serial >>> 0);
    children.set(parent, rows);
  }
  const result = [serial >>> 0];
  const seen = new Set(result);
  for (let index = 0; index < result.length; index++) {
    for (const child of children.get(result[index]) ?? []) {
      if (!seen.has(child)) { seen.add(child); result.push(child); }
    }
  }
  return result;
}
