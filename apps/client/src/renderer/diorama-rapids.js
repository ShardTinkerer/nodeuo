import { rig } from './diorama-craft.js';
import { packNormal } from './diorama-normal.js';

// Waterfalls often stack a dozen spray frames across the same strip.
// Join their *surface* heights, including calm water on both sides.
// A tile at the lip and one on the apron then share exactly two corners.
export function drawRapids(g, model, handled) {
  const key = (x, z) => 128 * x + z;
  const levels = new Map(),
    rapids = new Map(),
    edges = new Set();
  for (const t of model.objects) {
    if (t.name === 'suspension bridge') edges.add(key(t.x, t.z));
    if (t.name !== 'water' && t.name !== 'waterfall') continue;
    const k = key(t.x, t.z);
    const fall = t.name === 'waterfall';
    if (fall) {
      handled.add(t);
      rapids.set(k, t);
    }
    const h = t.y + 0.012;
    levels.set(k, Math.max(h, levels.get(k) ?? -Infinity));
  }
  for (const t of model.objects) {
    // On the lip, flat water sprites may be stacked over a sloped
    // spray tile. Keep their height above, but emit only one surface.
    if (t.name === 'water' && !t.serial && rapids.has(key(t.x, t.z))) handled.add(t);
    if (t.name !== 'suspension bridge' || handled.has(t)) continue;
    handled.add(t);
    const { x, y, z } = t;
    const along = edges.has(key(x, z - 1)) || edges.has(key(x, z + 1));
    const { link } = rig(g, x, y, z, along ? 0 : Math.PI * 0.5);
    for (const dy of [1.32, 2.4]) link([0, dy, -0.5], [0, dy, 0.5], 0.038, 0.038, 0x795133, 17, 5);
    link([0, 1.3, -0.48], [0, 2.44, -0.48], 0.035, 0.035, 0x977649, 17, 5);
    link([0, 1.3, -0.48], [0, 2.44, 0.5], 0.026, 0.026, 0x815e3e, 17, 4);
  }
  if (!rapids.size) return;
  // Smooth stacked spray frames across the width of the falls. Clamped
  // calm-water corners at either bank still meet the flat water surface.
  const currents = new Map();
  for (const start of rapids.keys()) {
    if (currents.has(start)) continue;
    const stream = { acrossX: true, direction: 1 };
    currents.set(start, stream);
    let dx = 0,
      dz = 0,
      dropX = 0,
      dropZ = 0;
    // Measure each connected run separately. Two falls feeding the
    // same lake can face in opposite directions.
    const queue = [start];
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const k = queue[cursor];
      const h = levels.get(k);
      const sx = (levels.get(k - 128) ?? h) - (levels.get(k + 128) ?? h);
      const sz = (levels.get(k - 1) ?? h) - (levels.get(k + 1) ?? h);
      dx += Math.abs(sx);
      dz += Math.abs(sz);
      dropX += sx;
      dropZ += sz;
      for (const next of [k - 128, k + 128, k - 1, k + 1]) {
        if (currents.has(next) || !rapids.has(next)) continue;
        currents.set(next, stream);
        queue.push(next);
      }
    }
    stream.acrossX = dx >= dz;
    // Carry the current in the otherwise unused brightness channel.
    stream.direction = (stream.acrossX ? dropX : dropZ) < 0 ? 0.5 : 1;
  }
  const surface = (k) => {
    const h = levels.get(k);
    const current = currents.get(k);
    if (!current) return h;
    const width = current.acrossX ? 1 : 128;
    return (h * 2 + (levels.get(k - width) ?? h) + (levels.get(k + width) ?? h)) * 0.25;
  };
  const corners = new Map();
  function corner(x, z) {
    const index = key(x, z);
    if (corners.has(index)) return corners.get(index);
    let h = 0,
      n = 0,
      fixed = 0,
      w = 0,
      gx = 0,
      gz = 0;
    for (const dx of [-1, 0])
      for (const dz of [-1, 0]) {
        const k = key(x + dx, z + dz);
        if (!levels.has(k)) continue;
        if (!rapids.has(k)) {
          fixed += levels.get(k);
          w++;
        }
        const height = surface(k);
        h += height;
        if (dx === -1 && levels.has(k + 128)) gx += height - surface(k + 128);
        if (dz === -1 && levels.has(k + 1)) gz += height - surface(k + 1);
        n++;
      }
    const point = [x - 0.5, w ? fixed / w : h / n, z - 0.5, 0, 0, packNormal(gx, 2, gz)];
    corners.set(index, point);
    return point;
  }
  const side = model.half * 2 + 2;
  function floor(p) {
    return model.ground?.[(p[0] + 0.5 + model.half) * side + p[2] + 0.5 + model.half]?.y ?? p[1];
  }
  for (const { x, z } of rapids.values()) {
    const { acrossX, direction } = currents.get(key(x, z));
    const a = corner(x, z),
      b = corner(x + 1, z),
      c = corner(x + 1, z + 1),
      d = corner(x, z + 1);
    g.quad(a, b, c, d, 0x75bcc0, direction, acrossX ? 28 : 29);
    function bank(u, v, dx, dz) {
      if (levels.has(key(x + dx, z + dz))) return;
      // Some shores sit many metres above their land samples. Embed
      // the rocks into a continuous footing down to that actual bed.
      const top = Math.max(u[1], v[1]);
      const bed = Math.min(floor(u), floor(v), u[1] - 1.4, v[1] - 1.4) - 0.18;
      const seed = Math.sin(((model.ox ?? 0) + x) * 31 + ((model.oz ?? 0) + z) * 47 + dx * 6 + dz);
      const ledge = top - 0.14 + 0.17 * seed;
      const { taper } = rig(g, x + 0.63 * dx, bed, z + 0.63 * dz);
      const span = 0.71 + 0.09 * seed;
      taper(0, 0, 0, 0.93, 0.93, span, 0.79, ledge - bed, 0x5b584a, 21, 7, -dx * 0.1, -dz * 0.1, 0);
      taper(
        -dx * 0.1,
        ledge - bed,
        -dz * 0.1,
        span,
        0.79,
        0.38,
        0.43,
        0.3 + seed * 0.12,
        0x706c58,
        21,
        7,
        dx * 0.16,
        dz * 0.16,
      );
    }
    bank(a, b, 0, -1);
    bank(b, c, 1, 0);
    bank(c, d, 0, 1);
    bank(d, a, -1, 0);
    const slope = Math.max(a[1], b[1], c[1], d[1]) - Math.min(a[1], b[1], c[1], d[1]);
    if (slope < 0.41 && (x + model.ox + 3 * (z + model.oz)) % 5 === 0) {
      const { oval } = rig(g, x, Math.min(a[1], c[1]), z);
      oval(0, -0.1, 0, 0.43, 0.32, 0.49, 0x635f4b, 21, 6);
      oval(0.3, 0, 0.3, 0.28, 0.22, 0.38, 0x6a705e, 21, 6);
    }
  }
}
