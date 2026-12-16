import { tint } from './diorama-craft.js';

// Hold only head-local samples. Camera, world position and dye never enter
// cached transforms. The cutoff bounds memory even with many different NPCs.
const cuts = new Map();
const maxPoints = 24576;
let stored = 0;
export function cachedLocks(r, lod, key, build) {
  if (lod === 3) return build(r);
  let group = cuts.get(key);
  if (!group) {
    const surfaces = [];
    let points = 0;
    const roots = build({
      surface(rows, color, mat) {
        surfaces.push({ rows, color, mat });
        points += rows.length * rows[0].length;
      },
    });
    group = { roots, surfaces, points };
    while (stored + points > maxPoints && cuts.size) {
      const oldest = cuts.keys().next().value;
      stored -= cuts.get(oldest).points;
      cuts.delete(oldest);
    }
    if (points <= maxPoints) {
      stored += points;
      cuts.set(key, group);
    }
  }
  for (const { rows, color, mat } of group.surfaces) r.surface(rows, color, mat);
  return group.roots;
}

export const detail = (lod, full, hero, npc) => (lod === 3 ? full : lod === 2 ? hero : npc);
export const unit = (v) => Math.min(1, Math.max(0, v));
export function ease(t) {
  t = unit(t);
  return t * t * (3 - 2 * t);
}

// Work in millimetres around the facial landmarks. Each row has an
// independent fibre coordinate, including on the bends behind the ears.
export function sheet(r, tone, steps, width, point) {
  const rows = new Array(steps + 1);
  for (let j = 0; j <= steps; j++) {
    const row = (rows[j] = new Array(width + 1));
    for (let i = 0; i <= width; i++) {
      const p = point(i / width, j / steps);
      for (let k = 0; k < 5; k++) p[k] *= 0.001;
      row[i] = p;
    }
  }
  r.surface(rows, tone, 41);
}

// A continuous bed seals the scalp or jaw. Overlapping ridges follow
// that same surface with slightly different tips, pigment and curvature.
export function comb(r, lod, tone, point, { steps, columns, locks, span, height, reach = 0, seed = 1 }) {
  sheet(r, tint(tone, 0.84), steps, columns, (u, t) => point(u, t, 0));
  const layers = lod === 3 ? 2 : 1;
  for (let layer = 0; layer < layers; layer++) {
    const count = layer ? Math.floor(locks * 1.26) : locks;
    for (let i = 0; i < count; i++) {
      const phase = i * 13.47 + seed * 3.93 + layer * 7.9;
      const rand = Math.sin(i * 1.93 + seed);
      const root = (i + 0.5 + 0.22 * rand) / count;
      const half = (span * (0.83 + 0.24 * Math.cos(phase)) * (layer ? 0.27 : 1)) / count;
      const finish = 1 + reach * (0.49 + 0.54 * Math.sin(phase * 1.6)) * (layer ? 1.42 : 0.94);
      const toneShift = (layer ? 1.088 : 1) + 0.133 * Math.cos(phase * 2.7);
      const start = layer ? 0.08 + 0.26 * (1 + rand) : 0;
      const h = height * (0.9 + 0.3 * rand);
      sheet(
        r,
        tint(tone, toneShift),
        layer ? Math.ceil(steps * 0.56) : steps,
        lod < 3 || layer ? 2 : 3,
        (u, t) => {
          const col = u * 2 - 1;
          const arc = Math.sin(t * Math.PI);
          const fan = half * (0.08 + 0.91 * ease(5 * t)) * (1 - 0.98 * ease((t - 0.58) * 2.4));
          const wave = (0.41 * arc * Math.sin(5.4 * t + phase)) / count;
          const drift = (0.32 * rand * t * t) / count;
          const fraction = unit(root + fan * col + wave + drift);
          const lift =
            h * ((layer ? 0.69 : 0.96) - col * col * (layer ? 0.25 : 1.04)) * (0.16 + 0.84 * arc) + 0.38;
          const p = point(fraction, start + (finish - start) * t, lift);
          // Keep a lock's texture parallel to its own centreline.
          p[3] = phase * 17 + u * half * columns * 12;
          return p;
        },
      );
    }
  }
}

// Catmull-Rom interpolation for the few loose locks that leave the bed.
// A control point stores x, y, z and the half width of the curl.
export function curl(r, lod, tone, path, axis = [1, 0, 0], thickness = 0.32, fine = false) {
  const steps = (path.length - 1) * (lod === 3 ? 2 : 1);
  const width = fine ? 2 : detail(lod, 4, 3, 2);
  const extent = Math.max(...path.map((k) => k[3]));
  const [ax, ay, az] = axis;
  let last = -1,
    p,
    dx,
    dy,
    dz;
  sheet(r, tone, steps, width, (u, t) => {
    if (last !== t) {
      const f = t * (path.length - 1);
      const i = Math.min(Math.floor(f), path.length - 2);
      const a = path[i - 1] ?? path[i],
        b = path[i],
        c = path[i + 1],
        d = path[i + 2] ?? c;
      const v = f - i;
      p = b.map(
        (y, k) =>
          y +
          0.5 *
            v *
            (c[k] - a[k] + v * (2 * a[k] - 5 * y + 4 * c[k] - d[k] + v * (3 * (y - c[k]) + d[k] - a[k]))),
      );
      const x = c[0] - b[0],
        y = c[1] - b[1],
        z = c[2] - b[2];
      dx = ay * z - az * y;
      dy = az * x - ax * z;
      dz = ax * y - ay * x;
      const scale = thickness / (Math.hypot(dx, dy, dz) || 1);
      dx *= scale;
      dy *= scale;
      dz *= scale;
      last = t;
    }
    const w = Math.max(0.08, p[3]);
    const q = 2 * u - 1,
      off = w * q,
      h = w * (1 - q * q);
    return [
      p[0] + off * ax + h * dx,
      p[1] + off * ay + h * dy,
      p[2] + off * az + h * dz,
      path[0][0] + 2 * extent * u,
      200 * t,
    ];
  });
}
