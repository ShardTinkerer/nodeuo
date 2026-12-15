import { rig } from './diorama-craft.js';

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
  let dx = 0,
    dz = 0;
  for (const { x, z } of rapids.values()) {
    const h = levels.get(key(x, z));
    dx += Math.abs((levels.get(key(x + 1, z)) ?? h) - h);
    dz += Math.abs((levels.get(key(x, z + 1)) ?? h) - h);
  }
  const acrossX = dx >= dz;
  const width = acrossX ? 1 : 128;
  const surface = (k) => {
    const h = levels.get(k);
    if (!rapids.has(k)) return h;
    return (h * 2 + (levels.get(k - width) ?? h) + (levels.get(k + width) ?? h)) * 0.25;
  };
  function corner(x, z) {
    let h = 0,
      n = 0,
      fixed = 0,
      w = 0;
    for (const dx of [-1, 0])
      for (const dz of [-1, 0]) {
        const k = key(x + dx, z + dz);
        if (!levels.has(k)) continue;
        if (!rapids.has(k)) {
          fixed += levels.get(k);
          w++;
        }
        h += surface(k);
        n++;
      }
    return [x - 0.5, w ? fixed / w : h / n, z - 0.5];
  }
  for (const { x, z } of rapids.values()) {
    const a = corner(x, z),
      b = corner(x + 1, z),
      c = corner(x + 1, z + 1),
      d = corner(x, z + 1);
    g.quad(a, b, c, d, 0x75bcc0, 1, acrossX ? 28 : 29);
    function bank(u, v, dx, dz) {
      if (levels.has(key(x + dx, z + dz))) return;
      g.quad(u, v, [v[0], v[1] - 2.1, v[2]], [u[0], u[1] - 2.1, u[2]], 0x586358, 0.92, 21);
      const { oval } = rig(g, x + 0.5 * dx, (u[1] + v[1]) * 0.5, z + 0.5 * dz);
      oval(0, -0.17, 0, 0.68, 0.78, 0.62, 0x635f4b, 21, 6);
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
