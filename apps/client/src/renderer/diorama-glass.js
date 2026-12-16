import { packNormal } from './diorama-normal.js';
import { tint } from './diorama-craft.js';

const circles = new Map();

// Surface of revolution in the same vertex format as the terrain. Use
// smooth normals along the body and flat caps at a rim or stopper. Optional
// elliptical sections let soft goods use the same generator as glassware.
// Each row holds height, radius and the colour of the band starting there.
export function turned(g, x, y, z, profile, material, n = 12, depth = 1, yaw = 0) {
  let circle = circles.get(n);
  if (!circle) {
    circle = Array.from({ length: n }, (_, i) => {
      const t = (i * Math.PI * 2) / n;
      return [Math.sin(t), Math.cos(t)];
    });
    circles.set(n, circle);
  }
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  let prev;
  for (let k = 0; k < profile.length; k++) {
    const [h, r] = profile[k];
    const a = profile[Math.max(0, k - 1)],
      b = profile[Math.min(profile.length - 1, k + 1)];
    const slope = (a[1] - b[1]) / Math.max(0.001, b[0] - a[0]);
    const ring = circle.map(([u, v]) => [
      x + r * (cos * u + sin * depth * v),
      y + h,
      z + r * (cos * depth * v - sin * u),
      0,
      0,
      packNormal(cos * u + (sin * v) / depth, slope, (cos * v) / depth - sin * u),
    ]);
    if (prev) {
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        g.quad(prev[i], prev[j], ring[j], ring[i], profile[k - 1][2], 1, material);
      }
    }
    if (k === profile.length - 1) {
      const top = ring.map((v) => [v[0], v[1], v[2]]);
      for (let i = 2; i < n; i++)
        g.face(top[0], top[i - 1], top[i], profile[k][2] ?? profile[k - 1][2], 1, material);
    }
    prev = ring;
  }
}

export function potionGlass(g, o, color) {
  const { x, y, z } = o;
  const dark = tint(color, 0.65),
    light = tint(color, 1.32);
  const shoulder = o.id % 2 ? 0.235 : 0.207;
  turned(
    g,
    x,
    y,
    z,
    [
      [0.006, 0.08, dark],
      [0.023, 0.116, dark],
      [0.084, 0.149, color],
      [0.147, 0.151, color],
      [shoulder, 0.129, light],
      [shoulder + 0.009, 0.124, color],
      [0.261, 0.092, 0x899f9b],
      [0.293, 0.057, 0x9cadad],
      [0.354, 0.055, 0x8eacad],
    ],
    31,
  );
  // A gold crimp and a wax seal distinguish the stopper from the glass.
  g.cone(x, y + 0.327, z, 0.071, 0.07, 0.034, 0xe6bc72, 12, 1, 16);
  g.cone(x, y + 0.359, z, 0.046, 0.056, 0.046, 0x995936, 10, 1, 15);
  g.cone(x, y + 0.405, z, 0.056, 0.05, 0.019, light, 10, 1, 31);
  const sealY = y + 0.143;
  for (const s of [-1, 1]) {
    const base = [x, sealY, z + s * 0.154],
      r = 0.07;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2,
        b = a + Math.PI / 2;
      g.face(
        base,
        [x + Math.sin(a) * r, sealY + Math.cos(a) * r, z + s * 0.151],
        [x + Math.sin(b) * r, sealY + Math.cos(b) * r, z + s * 0.151],
        i % 2 ? 0xf3ddad : 0xce994d,
        1,
        16,
      );
    }
  }
}

export function gemstone(g, o, color, near) {
  const { x, y, z, id } = o;
  const n = !near ? 5 : [7, 10, 8, 6][id % 4];
  const depth = [0.82, 1, 0.67][id % 3];
  const point = (i, radius, h) => {
    const a = (i * Math.PI * 2) / n;
    return [x + radius * Math.sin(a), y + h, z + radius * depth * Math.cos(a)];
  };
  if (!near) return g.cone(x, y + 0.007, z, 0.143, 0.087, 0.111, color, 5, 1, 31);
  const tip = [x, y + 0.006, z],
    table = [x, y + 0.194, z];
  for (let i = 0; i < n; i++) {
    const a = point(i, 0.183, 0.114),
      b = point(i + 1, 0.183, 0.114);
    const p = point(i - 0.5, 0.098, 0.194),
      q = point(i + 0.5, 0.098, 0.194);
    g.face(tip, b, a, tint(color, i % 2 ? 0.74 : 0.56), 1, 31);
    g.face(a, b, q, color, 1, 31);
    g.face(a, q, p, tint(color, i % 2 ? 1.42 : 1.2), 1, 31);
    g.face(p, q, table, tint(color, 1.17), 1, 31);
  }
}
