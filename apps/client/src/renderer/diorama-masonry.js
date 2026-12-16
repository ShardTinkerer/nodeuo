// suppinfo marks the castle's crenellations as dots (they do not
// support other tiles). They still have a direction in the world.
// These families include BOTH ends of the passage and its lintel.
import { FLAG_IMPASSABLE } from '../shared/tiledata-flags.js';
const axes = new Map();
for (const [axis, pieces] of [
  [
    'x',
    [
      0x80, 0x81, 0x83, 0x86, 0x88, 0x8a, 0x8d, 0x241, 0x245, 0x247, 0x249, 0x2d0, 0x2d2, 0x2d6, 0x2d7, 0x2fa,
      0x2fe,
    ],
  ],
  [
    'z',
    [
      0x82, 0x84, 0x85, 0x87, 0x89, 0x8b, 0x8f, 0x242, 0x246, 0x248, 0x24a, 0x2d3, 0x2d5, 0x2d8, 0x2d9, 0x2fb,
      0x2ff,
    ],
  ],
  ['both', [0x243, 0x2fd, 0x2cf]],
  ['post', [0x244, 0x2ce, 0x2d1, 0x2d4, 0x300]],
])
  for (const id of pieces) axes.set(id, axis);

export function masonryAxis(t) {
  if (/stone wall|stone arch|dungeon |^window$/.test(t.name)) return axes.get(t.id);
}

// Group contiguous pieces on the same axis AND storey. A gate in a
// curtain wall may have a second arch in the floor directly above.
// Split adjacent arches at a shared pier. Do not close a clipped span
// at a streaming boundary when the end is missing.
export function drawArches(g, tiles, orientation, style) {
  const rows = new Map();
  for (const t of tiles) {
    const axis = orientation(t);
    const along = axis === 'x' || (axis !== 'z' && (t.id & 1) === 0);
    const cross = along ? t.z : t.x;
    const k = [along, cross, Math.round(t.y * 7), t.height].join(',');
    if (!rows.has(k)) rows.set(k, { along, cross, pieces: [] });
    rows.get(k).pieces.push({ t, u: along ? t.x : t.z });
  }
  for (const { along, cross, pieces } of rows.values()) {
    pieces.sort((a, b) => a.u - b.u);
    for (let i = 0; i < pieces.length; ) {
      const start = pieces[i++];
      const h = (start.t.height || 20) / 7;
      const [color, material] = style(start.t);
      let end = start;
      while (i < pieces.length && pieces[i].u === end.u + 1 && h > 1.8) {
        end = pieces[i++];
        if (end.t.flags & FLAG_IMPASSABLE) break;
      }
      const c = (end.u + start.u) / 2,
        y = start.t.y,
        w = end.u - start.u + 1;
      const p = (u, v, d) => (along ? [c + u, y + v, cross + 0.5 + d] : [cross + 0.5 + d, y + v, c + u]);
      const block = (u, v, width, height, depth, s = 1) =>
        g.box(...p(u, v, 0), along ? width : depth, height, along ? depth : width, color, s, material);
      if (h < 1.8) {
        block(0, 0, 1, h, 0.36);
        continue;
      }
      // Only blocked end cells can receive a load-bearing pier.
      // An isolated passable piece remains an overhead lintel.
      const left = !!(start.t.flags & FLAG_IMPASSABLE);
      const right = !!(end.t.flags & FLAG_IMPASSABLE);
      if (w === 1) {
        if (left) {
          block(0, 0, 0.62, h, 0.55);
          block(0, 0, 0.78, 0.28, 0.7, 0.8);
        }
        block(0, h - 0.3, 1, 0.3, 0.49, 1.05);
        continue;
      }
      const pier = w > 2 ? 0.76 : 0.43;
      const a = -w / 2 + (left ? pier : 0),
        b = w / 2 - (right ? pier : 0);
      const radius = (b - a) * 0.5,
        centre = (a + b) * 0.5;
      const rise = Math.min(0.84, radius * 0.57),
        crown = h - 0.42,
        spring = crown - rise;
      for (const sign of [-1, 1]) {
        if (!(sign < 0 ? left : right)) continue;
        const u = (w - pier) * 0.5 * sign;
        block(u, 0, pier, spring, 0.57, 0.91);
        block(u, spring, pier, h - spring, 0.37, 0.93);
        block(u, 0, pier + 0.13, 0.25, 0.71, 0.76);
        block(u, 0.25, pier + 0.06, 0.117, 0.64, 1.05);
        block(u, spring - 0.207, pier + 0.075, 0.088, 0.63, 0.72);
        block(u, spring - 0.12, pier + 0.175, 0.134, 0.72, 1.1);
      }
      // The clear opening is a segmental arch. Radial joints, recessed
      // spandrels, soffit and a projecting keystone read from either side.
      const n = Math.min(25, 7 + 2 * w);
      const bevel = w >= 3 && Math.abs(c) < 14 && Math.abs(cross) < 14 && g.count < 150000;
      function profile(i) {
        const angle = (i * Math.PI) / n;
        const u = centre - radius * Math.cos(angle);
        const v = spring + rise * Math.sin(angle);
        return { u, v, outer: centre - (radius + 0.21) * Math.cos(angle), high: v + 0.235 * Math.sin(angle) };
      }
      let l = profile(0);
      for (let j = 1; j <= n; j++) {
        const r = profile(j);
        const centreStone = j === (n + 1) / 2;
        const shade = centreStone ? 1.21 : 0.964 + 0.082 * Math.cos(j * 2.39);
        const depth = centreStone ? 0.344 : 0.29;
        g.quad(
          p(l.u, l.v, -depth),
          p(l.u, l.v, depth),
          p(r.u, r.v, depth),
          p(r.u, r.v, -depth),
          color,
          0.67,
          bevel && material === 4 ? 5 : material,
        );
        for (const s of [-1, 1]) {
          const d = s * depth,
            back = s * 0.187;
          // Follow the arch all the way through its soffit. Horizontal
          // brick texture would otherwise cut across the radial joints.
          if (bevel && j > 1) {
            const u = l.u + 0.026 * (r.u - l.u),
              v = l.v + 0.026 * (r.v - l.v);
            g.quad(
              p(l.u, l.v - 0.004, s * 0.004),
              p(l.u, l.v - 0.004, s * 0.284),
              p(u, v - 0.004, s * 0.284),
              p(u, v - 0.004, s * 0.004),
              color,
              0.36,
              5,
            );
          }
          const rim = [p(l.u, l.v, d), p(r.u, r.v, d), p(r.outer, r.high, d), p(l.outer, l.high, d)];
          const finish = material === 4 ? 5 : material;
          if (bevel) {
            // Inset each stone on both sides. All facets stay outside
            // the original opening, including under the keystone.
            const face = rim.map((v, i) => {
              const across = rim[i ^ 1],
                up = rim[3 - i];
              return v.map(
                (coord, k) =>
                  coord +
                  0.072 * (across[k] - coord) +
                  0.133 * (up[k] - coord) +
                  (k === (along ? 2 : 0) ? s * (centreStone ? 0.064 : 0.029) : 0),
              );
            });
            for (let i = 0; i < 4; i++) {
              const next = (i + 1) & 3;
              g.quad(rim[i], rim[next], face[next], face[i], color, i === 2 ? 1.12 : 0.74, finish);
            }
            g.quad(...face, color, shade, finish);
          } else g.quad(...rim, color, shade, finish);
          g.quad(
            p(l.outer, l.high, d),
            p(r.outer, r.high, d),
            p(r.outer, r.high, back),
            p(l.outer, l.high, back),
            color,
            0.8,
            material,
          );
          g.quad(
            p(l.outer, l.high, back),
            p(r.outer, r.high, back),
            p(r.outer, h, back),
            p(l.outer, h, back),
            color,
            0.91,
            material,
          );
          if (centreStone) {
            const q = s < 0 ? l : r;
            g.quad(
              p(q.u, q.v, -depth),
              p(q.outer, q.high, -depth),
              p(q.outer, q.high, depth),
              p(q.u, q.v, depth),
              color,
              0.76,
              material,
            );
          }
        }
        l = r;
      }
      block(0, h - 0.13, w, 0.13, 0.53, 0.83);
    }
  }
}

export function merlon(g, t, axis, color, material) {
  if (axis === 'both') {
    merlon(g, t, 'x', color, material);
    merlon(g, t, 'z', color, material);
    return;
  }
  const h = t.height / 7;
  const along = axis === 'x';
  const x = t.x + (along ? 0 : 0.5),
    z = t.z + (axis === 'z' ? 0 : 0.5);
  const slab = (y, w, height, depth, shade) =>
    g.box(x, t.y + y, z, along ? w : depth, height, axis === 'z' ? w : depth, color, shade, material);
  slab(0, 1, 0.15, 0.57, 0.72);
  slab(0.15, 1, 0.6, 0.43, 0.87);
  slab(0.75, 1, 0.106, 0.5, 1.09);
  if (h > 1) {
    slab(0.856, 0.8, h - 0.956, 0.46, 0.94);
    slab(h - 0.1, 0.86, 0.1, 0.53, 1.09);
  }
}

export function openingTrim(gap, h, block, point, g, color) {
  const centre = (gap + 1) * 0.5;
  for (const s of [-1, 1]) {
    const u = centre + s * (gap * 0.5 + 0.132);
    block(u, 0, 0, 0.256, h, 0.423, color, 5, 0.96);
    block(u, 0.01, 0, 0.363, 0.326, 0.515, color, 5, 0.84);
    block(u, 0.332, 0, 0.302, 0.113, 0.491, color, 5);
    block(u, h - 0.4, 0, 0.314, 0.11, 0.493, color, 5, 0.89);
    block(u, h - 0.298, 0, 0.414, 0.135, 0.548, color, 5, 1.13);
    const d = 0.253 * s;
    g.quad(
      point(centre - 0.09, h - 0.284, d),
      point(centre + 0.09, h - 0.284, d),
      point(centre + 0.17, h + 0.049, d),
      point(centre - 0.17, h + 0.049, d),
      color,
      1.12,
      5,
    );
    g.quad(
      point(centre - 0.09, h - 0.284, d),
      point(centre - 0.17, h + 0.049, d),
      point(centre - 0.17, h + 0.049, 0),
      point(centre - 0.09, h - 0.284, 0),
      color,
      0.79,
      5,
    );
    g.quad(
      point(centre + 0.09, h - 0.284, d),
      point(centre + 0.17, h + 0.049, d),
      point(centre + 0.17, h + 0.049, 0),
      point(centre + 0.09, h - 0.284, 0),
      color,
      0.79,
      5,
    );
  }
  g.quad(
    point(centre - 0.09, h - 0.284, 0.253),
    point(centre + 0.09, h - 0.284, 0.253),
    point(centre + 0.09, h - 0.284, -0.253),
    point(centre - 0.09, h - 0.284, -0.253),
    color,
    0.72,
    5,
  );
  block(centre, h - 0.18, 0, gap + 0.8, 0.18, 0.45, color, 5, 0.89);
  block(centre, h - 0.023, 0, gap + 0.91, 0.076, 0.493, color, 5, 1.05);
}
