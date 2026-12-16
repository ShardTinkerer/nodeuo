import { FLAG_BRIDGE, FLAG_WET, FLAG_IMPASSABLE } from '../shared/tiledata-flags.js';
import { masonryAxis } from './diorama-masonry.js';

// Group the exposed edges of each floor, not the footprint of the house.
// Balconies, landings, bridge decks and holes above stairwells are all
// preserved. A pier row may contain hundreds of adjacent wooden statics.
export function drawFloors(g, floors, style, levels, model) {
  const pos = (x, z, h) => x + ',' + z + ',' + h;
  // Keep the walk plane on the integer UO Z used by CalcHeight.
  const top = (t) => Math.round(t.y * 14) + (t.flags & FLAG_BRIDGE ? (t.height >> 1) * 2 : (t.height || 0) * 2);
  const surface = new Map();
  const water = new Map();
  if (floors.some((t) => /boards|plank|wood/.test(t.name))) {
    for (const t of model.ground)
      if (t.flags & FLAG_WET || t.name === 'water') water.set(t.x + ',' + t.z, t.y);
    for (const t of model.objects)
      if (t.flags & FLAG_WET || t.name === 'water') water.set(t.x + ',' + t.z, t.y);
  }
  for (const t of floors) {
    const k = pos(t.x, t.z, top(t));
    if (!surface.has(k)) surface.set(k, t);
  }
  // Castle paving stops one tile short under the blocked south/east
  // curtain. Close only that overhang with the adjoining soffit. No
  // free-standing tile is inferred in a door, stairwell or walkable gap.
  const overhang = [];
  for (const t of model.objects) {
    if (!(t.flags & FLAG_IMPASSABLE) || !((t.id >= 0x80 && t.id <= 0x8f) || (t.id >= 0x2ce && t.id <= 0x2d9)))
      continue;
    const level = Math.round(t.y * 14);
    if (surface.has(pos(t.x, t.z, level)) || t.y <= (levels.get(t.x + ',' + t.z) ?? 0)) continue;
    const axis = masonryAxis(t);
    const neighbour =
      axis === 'x'
        ? surface.get(pos(t.x, t.z - 1, level))
        : axis === 'z'
          ? surface.get(pos(t.x - 1, t.z, level))
          : null;
    if (neighbour && !neighbour.height && /paver|cobblestone|flagstone/.test(neighbour.name))
      overhang.push({ ...neighbour, x: t.x, z: t.z });
  }
  for (const t of overhang) surface.set(pos(t.x, t.z, top(t)), t);
  for (const t of surface.values()) {
    const { x, z, y } = t;
    const [colour, material] = style(t);
    const level = top(t);
    const land = levels.get(x + ',' + z);
    const y1 = level / 14;
    const y0 = Math.min(y, y1 - 0.119);
    const deck = material === 3;
    const sea = water.get(x + ',' + z);
    const bridge = deck && land != null && sea != null && sea < y;
    const dock = bridge && y - sea < 0.87;
    const lift = y1 === land ? 0.018 : 0;
    const topLeft = [x - 0.5, y1 + lift, z - 0.5],
      topRight = [x + 0.5, y1 + lift, z - 0.5],
      nearRight = [x + 0.5, y1 + lift, z + 0.5],
      nearLeft = [x - 0.5, y1 + lift, z + 0.5];
    g.quad(topLeft, nearLeft, nearRight, topRight, colour, 0.96, material);
    const low = ([a, , b]) => [a, y0, b];
    g.quad(low(topLeft), low(topRight), low(nearRight), low(nearLeft), colour, 0.64, material);
    const edge = (dx, dz, a, b) => {
      if (surface.has(pos(x + dx, z + dz, level))) return;
      g.quad(a, b, low(b), low(a), colour, 0.82, material);
      if (!deck || land == null || y - land < 0.65) return;
      const ex = x + 0.455 * dx,
        ez = z + 0.455 * dz;
      // Fascia on the outer face, beams under a balcony and pile caps
      // beneath a wooden pier. Mooring posts above the deck come from
      // actual map objects, never from synthetic piles in the path.
      g.box(ex, y0 - 0.132, ez, dx ? 0.14 : 1, 0.135, dz ? 0.14 : 1, 0x563925, 1, 3);
      if ((((dx ? z : x) + (dx ? model.oz : model.ox)) & 3) !== 0) return;
      if (bridge) {
        const h = Math.min(7, y0 - land + 0.15);
        g.cone(ex, y0 - h, ez, 0.168, 0.132, h, 0x513728, 7, 0.8, 3);
        g.box(ex, y0 - 0.276, ez, dx ? 0.55 : 0.24, 0.18, dx ? 0.24 : 0.55, 0x4a3223, 1, 3);
        if (!dock)
          for (const sign of [-1, 1]) {
            const slope = (d, u, v) => [ex + dx * d + dz * u * sign, y0 - v, ez + dz * d + dx * u * sign];
            for (const d of [-0.072, 0.072])
              g.quad(
                slope(d, 0, 1.22),
                slope(d, 1.25, 0.126),
                slope(d, 1.54, 0.126),
                slope(d, 0, 1.432),
                0x503320,
                0.87,
                3,
              );
            g.quad(
              slope(-0.072, 0, 1.432),
              slope(0.072, 0, 1.432),
              slope(0.072, 1.54, 0.126),
              slope(-0.072, 1.54, 0.126),
              0x503320,
              0.73,
              3,
            );
          }
      } else {
        g.box(
          ex - 0.25 * dx,
          y0 - 0.27,
          ez - 0.25 * dz,
          dx ? 0.77 : 0.18,
          0.14,
          dx ? 0.18 : 0.77,
          0x5d402c,
          1,
          3,
        );
      }
    };
    edge(-1, 0, topLeft, nearLeft);
    edge(0, 1, nearLeft, nearRight);
    edge(1, 0, nearRight, topRight);
    edge(0, -1, topRight, topLeft);
  }
}
