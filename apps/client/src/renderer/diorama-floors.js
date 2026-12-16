import { FLAG_BRIDGE, FLAG_WET, FLAG_IMPASSABLE, FLAG_SURFACE } from '../shared/tiledata-flags.js';
import { masonryAxis } from './diorama-masonry.js';

// Several expansions use neither the "floor" label nor the Wall bit.
// Classify those map blocks even when the upper surface is flush with land.
// Do not treat furniture such as the gargoyle floor mirror as paving.
const paving =
  /^(?:wood floor|blacktile|marble(?:floor|trim)\b|floor(?:trim[a-z]?)? (?:east|[a-z]\d |tile)|serpentdesign |medusafloor|simple floortile|ruin floo(?:rkey|keyr)|crumbling floor|empty tile)/;
export function districtPiece(t) {
  if (t.serial || t.role === 'wall' || t.role === 'roof') return;
  const { name, id, height, flags } = t;
  if (!name && t.unnamed && t.exhibit === 'district') {
    if (!height && flags & FLAG_SURFACE && id >= 0x361a && id <= 0x3622) return 'floor';
    if (height === 10 && id === 0x3609 && flags === 0x2600) return 'support';
    if (height === 5 && id >= 0x360a && id <= 0x360d && flags & FLAG_BRIDGE) return 'stairs';
    return;
  }
  if (!height && paving.test(name)) return 'floor';
  if (name === 'eodon' && flags & FLAG_SURFACE && height > 0) {
    if (height === 5 && ((id >= 0x9ae7 && id <= 0x9ae9) || (id >= 0x9b4c && id <= 0x9b4e))) return 'corner';
    return 'support';
  }
  if (height === 5) {
    if (/^(gargstair|gragstair)/.test(name) && id >= 0x435a && id <= 0x4369) return 'stairs';
    if (name === 'wood' && (id === 0x720 || (id >= 0x7b3 && id <= 0x7b6)))
      return id === 0x720 ? 'support' : 'corner';
    if (name === 'staitcube east') return 'support';
  }
}

export function districtMaterial(t) {
  if (t.name === 'eodon') return [t.color ?? (t.id < 0x9b00 ? 0xb48852 : 0x958886), 4];
  if (!t.name && t.exhibit === 'district' && t.id >= 0x3609 && t.id <= 0x3622)
    return [t.color ?? 0x68717d, 4];
  if (t.name === 'blacktile' || t.name === 'empty tile') return [0x11151c, 0];
  if (t.name === 'medusafloor' || t.name === 'crumbling floor') return [0x686264, 11];
  if (/^marble(?:floor|trim)/.test(t.name)) return [t.color ?? 0x578482, 11];
  if ((/^floor/.test(t.name) && paving.test(t.name)) || /^(?:gargstair|gragstair|staitcube)/.test(t.name))
    return [t.color ?? 0xc4aa89, 11];
}

// A half square borders a diagonal walking surface. A full cuboid would
// close the inside corner and obscure the water or lower level below.
export function drawCorner(g, t, [colour, material]) {
  const h = (t.flags & FLAG_BRIDGE ? t.height >> 1 : t.height) / 7;
  const points = [
    [-0.5, -0.5],
    [0.5, -0.5],
    [0.5, 0.5],
    [-0.5, 0.5],
  ];
  const skip =
    t.id < 0x9ae7 ? [1, 3, 2, 0][t.id - 0x7b3] : [1, 0, 3][t.id - (t.id < 0x9b00 ? 0x9ae7 : 0x9b4c)];
  const bottom = points.filter((_, i) => i !== skip).map(([x, z]) => [t.x + x, t.y, t.z + z]);
  const top = bottom.map(([x, y, z]) => [x, y + h, z]);
  g.face(top[0], top[2], top[1], colour, 1, material);
  g.face(...bottom, colour, 0.62, material);
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3;
    g.quad(bottom[i], top[i], top[j], bottom[j], colour, 0.88, material);
  }
}

function inlay(g, t, y) {
  const { x, z, id, name } = t;
  const marble = /^marbletrim/.test(name);
  const trim = marble || /^floortrim/.test(name);
  const emblem =
    name === 'serpentdesign east' || (!name && t.exhibit === 'district' && id >= 0x361e && id <= 0x3622);
  if (!trim && !emblem && !/^floor [a-e]\d/.test(name)) return;
  const edge = (dx, dz, breadth, inset, c) => {
    const at = (u, v) => [x + dx * v - dz * u, y, z + dz * v + dx * u];
    g.quad(at(-0.5, inset), at(0.5, inset), at(0.5, inset + breadth), at(-0.5, inset + breadth), c, 1, 11);
  };
  if (trim) {
    const d = (id + (marble ? 3 : 1)) & 3,
      dx = [0, 1, 0, -1][d],
      dz = [-1, 0, 1, 0][d];
    edge(dx, dz, 0.2, 0.3, marble ? 0xd4d7c8 : 0x326c7b);
    edge(dx, dz, 0.035, 0.238, 0xbe9858);
    return;
  }
  const at = (i, r) => [x + Math.sin((i * Math.PI) / 2) * r, y, z + Math.cos((i * Math.PI) / 2) * r];
  for (let i = 0; i < 4; i++)
    g.quad(at(i, 0.28), at(i + 1, 0.28), at(i + 1, 0.36), at(i, 0.36), emblem ? 0x9d8e68 : 0x715337, 1, 11);
}

// Group the exposed edges of each floor, not the footprint of the house.
// Balconies, landings, bridge decks and holes above stairwells are all
// preserved. A pier row may contain hundreds of adjacent wooden statics.
export function drawFloors(g, floors, style, levels, model) {
  const pos = (x, z, h) => x + ',' + z + ',' + h;
  // Keep the walk plane on the integer UO Z used by CalcHeight.
  const top = (t) =>
    Math.round(t.y * 14) + (t.flags & FLAG_BRIDGE ? (t.height >> 1) * 2 : (t.height || 0) * 2);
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
    // A continuous surface treatment over the existing walk plane.
    // Board seams use world coordinates, independent of source block edges.
    if (dock) for (const vertex of [topLeft, nearLeft, nearRight, topRight]) vertex[7] = 6;
    g.quad(topLeft, nearLeft, nearRight, topRight, colour, 0.96, material);
    if (dock) for (const vertex of [topLeft, nearLeft, nearRight, topRight]) vertex.length = 3;
    inlay(g, t, y1 + lift + 0.006);
    const low = ([a, , b]) => [a, y0, b];
    g.quad(low(topLeft), low(topRight), low(nearRight), low(nearLeft), colour, 0.64, material);
    const edge = (dx, dz, a, b) => {
      if (surface.has(pos(x + dx, z + dz, level))) return;
      g.quad(a, b, low(b), low(a), colour, 0.82, material);
      if (!deck || land == null || (dock ? y - sea < 0.22 : y - land < 0.65)) return;
      const ex = x + 0.455 * dx,
        ez = z + 0.455 * dz;
      // Fascia on the outer face, beams under a balcony and pile caps
      // beneath a wooden pier. Mooring posts above the deck come from
      // actual map objects, never from synthetic piles in the path.
      g.box(ex, y0 - 0.132, ez, dx ? 0.14 : 1, 0.135, dz ? 0.14 : 1, 0x563925, 1, 3);
      if ((((dx ? z : x) + (dx ? model.oz : model.ox)) & 3) !== 0) return;
      if (bridge) {
        const h = Math.min(7, y0 - land + (dock ? 0.32 : 0.15));
        g.cone(ex, y0 - h, ez, 0.168, 0.132, h, 0x513728, 7, 0.8, 3);
        g.box(ex, y0 - 0.276, ez, dx ? 0.55 : 0.24, 0.18, dx ? 0.24 : 0.55, 0x4a3223, 1, 3);
        if (dock && x * x + z * z < 196 && g.remaining > 19000) {
          // Wet, tarred foot at the actual water level. Corroded strap
          // bolts sit on the outer face, outside the playable surface.
          g.cone(ex, sea - 0.101, ez, 0.176, 0.159, 0.152, 0x26301f, 7, 0.9, 3);
          if (y0 > sea + 0.22)
            g.cone(
              ex,
              sea + 0.042,
              ez,
              0.161,
              0.148,
              Math.min(0.164, y0 - sea - 0.052),
              0x433322,
              7,
              0.94,
              3,
            );
          g.box(
            ex + dx * 0.081,
            y0 - 0.184,
            ez + dz * 0.081,
            dx ? 0.024 : 0.119,
            0.312,
            dx ? 0.119 : 0.024,
            0x433931,
            1,
            16,
          );
          g.box(ex + dx * 0.098, y0 - 0.103, ez + dz * 0.098, 0.039, 0.037, 0.039, 0x8e7962, 1, 16);
        }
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
