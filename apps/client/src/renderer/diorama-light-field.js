import { masonryAxis } from './diorama-masonry.js';
import { FLAG_IMPASSABLE } from '../shared/tiledata-flags.js';

// Each light gets a 48² slice covering its 13-tile falloff. Rasterise the
// shadows of *edges*, not the square occupied by the UO wall sprite. Door
// state and orientation are from the same streamed snapshot as the mesh.
const size = 48;
const rays = 256;
const X = [],
  Z = [];
for (let i = 0; i < rays; i++) {
  const phi = ((i + 0.5) * Math.PI * 2) / rays;
  X.push(Math.cos(phi));
  Z.push(Math.sin(phi));
}
const length = new Float32Array(size * size),
  angle = new Uint8Array(size * size);
for (let j = 0, k = 0; j < size; j++)
  for (let i = 0; i < size; i++, k++) {
    const x = i + 0.5 - size / 2,
      z = j + 0.5 - size / 2;
    length[k] = (Math.hypot(x, z) * 13) / size;
    angle[k] = Math.floor((Math.atan2(z, x) * rays) / (2 * Math.PI));
  }

export function lightField(model, lamps) {
  if (!lamps.length) return null;
  return bake(walls(model), lamps);
}
// Share the lamp's visibility test with the contact pass. One texel
// lookup per potential pair avoids another set of visibility rays.
export function lightReaches(field, lamp, dx, dz) {
  const u = Math.floor((0.5 + dx / 13) * size),
    v = Math.floor((0.5 + dz / 13) * size);
  return u >= 0 && v >= 0 && u < size && v < size && field?.[(lamp.index * size + v) * size + u] > 127;
}
function walls(model) {
  const segments = [];
  function wall(o) {
    if (o.height < 9 || o.doorOpen || !o.name || /torch|window/.test(o.name)) return;
    if (!/wall|door|fence|arch/.test(o.name) || (!(o.flags & FLAG_IMPASSABLE) && o.role !== 'door')) return;
    const axis = masonryAxis(o) ?? o.axis ?? (o.doorIndex & 2 ? 'z' : 'x');
    if (axis === 'post') return;
    const add = (along) => segments.push({ x: o.x, z: o.z, bottom: o.y, top: o.y + o.height / 7, along });
    if (axis !== 'z') add(true);
    if (axis !== 'x') add(false);
  }
  for (const o of model.objects ?? []) wall(o);
  for (const h of model.houses ?? []) for (const o of h.tiles ?? []) wall(o);
  return segments;
}
function bake(segments, lamps) {
  const pixels = new Uint8Array(size * size * lamps.length);
  const ranges = new Float32Array(rays);
  let offset = 0;
  for (const lamp of lamps) {
    ranges.fill(9);
    for (const s of segments) {
      const x = s.x - lamp.x,
        z = s.z - lamp.z;
      if (Math.abs(x) > 7 || Math.abs(z) > 7 || lamp.y < s.bottom - 0.15 || lamp.y > s.top + 0.3) continue;
      const plane = (s.along ? z : x) + 0.5;
      const centre = s.along ? x : z;
      const cross = s.along ? Z : X;
      const axis = s.along ? X : Z;
      for (let i = 0; i < rays; i++) {
        const d = plane / cross[i];
        if (d > 0.14 && d < ranges[i] && Math.abs(axis[i] * d - centre) < 0.507) ranges[i] = d;
      }
    }
    for (let i = 0; i < size * size; i++) {
      let total = 0;
      for (let j = -3; j <= 3; j++) {
        const d = ranges[(angle[i] + j) & 255] - length[i];
        total += Math.min(1, Math.max(0, 0.82 + d * 1.52));
      }
      pixels[offset++] = Math.round((255 * total) / 7);
    }
  }
  return pixels;
}

// Keep moving lights within the existing per-pixel limit. These three
// additional occlusion slices are independent of the worker's 48 static ones.
export const MAX_CARRIED = 3;
export const STATIC_SLICES = 48;
export function carriedShadows(model) {
  let edges;
  const previous = [];
  return (slot, lamp) => {
    const p = previous[slot];
    if (p && Math.max(Math.abs(lamp.x - p.x), Math.abs(lamp.y - p.y), Math.abs(lamp.z - p.z)) < 0.125)
      return null;
    previous[slot] = { x: lamp.x, y: lamp.y, z: lamp.z };
    return bake((edges ??= walls(model)), [lamp]);
  };
}
