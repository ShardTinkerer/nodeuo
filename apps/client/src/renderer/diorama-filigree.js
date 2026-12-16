import { tint } from './diorama-craft.js';
import { metalFinish, tailored } from './diorama-couture.js';

const sides = [-1, 1],
  brass = 0xb38949,
  gold = 0xe6c88b,
  watchet = 0x488b93;
const tau = Math.PI * 2;
const { sin, cos } = Math;
const move = ([x, y, z], a, b, c) => [x + a, y + b, z + c];
const steps = (n, point) => Array.from({ length: n + 1 }, (_, i) => point(i / n));

// A rolled bezel, a recessed seat and alternating facets retain the
// original hue of a trinket. Only the small inset stone catches glass light.
export function setStone(r, p, width, metal, gem, portrait) {
  const n = portrait ? 12 : 7;
  const ring = (i, diameter, depth) =>
    move(
      p,
      cos((i * tau) / n) * width * diameter,
      sin((i * tau) / n) * width * diameter * 1.14,
      width * depth,
    );
  const band = (i, radius, depth, R, D, c, mat) => {
    r.quad(ring(i, radius, depth), ring(i + 1, radius, depth), ring(i + 1, R, D), ring(i, R, D), c, mat);
  };
  for (let i = 0; i < n; i++) {
    band(i, 1, -0.28, 1, 0.12, metal, 16);
    band(i, 1, 0.12, 0.765, 0.236, tint(metal, i % 2 ? 1.39 : 1.04), 16);
    band(i, 0.765, 0.236, 0.643, 0.18, tint(metal, 0.64), 16);
    band(i, 0.65, 0.18, 0.4, 0.493, tint(gem, 0.85 + 0.4 * cos((i * tau) / n)), 31);
    r.tri(ring(i, 0.4, 0.493), ring(i + 1, 0.4, 0.493), ring(0, 0, 0.53), gem, 31);
    if (portrait && !(i % 3)) {
      const q = ring(i, 0.697, 0.242);
      r.oval(...q, width * 0.095, width * 0.087, width * 0.094, gold, 16, 5);
    }
  }
}

export function chain(r, at, metal, links, portrait) {
  for (let i = 0; i < links; i++) {
    const a = at(i / links),
      b = at((i + 1) / links);
    const dx = b[0] - a[0],
      dy = b[1] - a[1];
    const radius = 0.004 / Math.max(0.0001, Math.hypot(dx, dy));
    const q = (t, s) => {
      const w = s * radius * (i % 2 ? 0.54 : 1);
      return [
        a[0] + t * dx + w * dy,
        a[1] + t * dy - w * dx,
        a[2] + t * (b[2] - a[2]) + (i % 2 ? s * 0.003 : 0),
      ];
    };
    if (portrait)
      for (const s of sides) {
        r.quad(q(-0.17, 0), q(0.5, s), q(0.5, s * 0.51), q(0.04, 0), s > 0 ? metal : tint(metal, 1.435), 16);
        r.quad(
          q(1.17, 0),
          q(0.5, s),
          q(0.5, s * 0.51),
          q(0.96, 0),
          s > 0 ? tint(metal, 1.282) : tint(metal, 0.739),
          16,
        );
      }
    else r.quad(q(0, -0.644), q(0, 0.644), q(1, 0.644), q(1, -0.644), metal, 16);
  }
}

// The breastplate and its overlapping waist lames share a continuous
// outline. Thin raised trim and the rivets sample that very same surface.
export function forgedChest(r, m, base, metal) {
  const item = m.gear?.[13];
  if (!item || !tailored(m) || !r.surface) return false;
  const finish = metalFinish(item, 16);
  if (!metal && finish !== 38 && finish !== 39) return false;
  const portrait = m.portrait;
  const n = portrait ? 32 : m.avatarLod === 1 ? 10 : 16;
  const feminine = [401, 606, 667].includes(m.body);
  const shoulder = feminine ? 0.193 : 0.234;
  if (finish === 38 || finish === 39) {
    // Leave the central links visible, retaining a reinforced collar,
    // a vented leather apron and a narrow strip at the shirt bottom.
    for (const [h, width, depth] of [
      [1.339, shoulder + 0.002, 0.149],
      [0.769, 0.22, 0.164],
    ]) {
      const curve = (u, v, rise) => [
        (width + rise) * sin(u),
        h + v - (h > 1 ? 0.036 : 0) * cos(u),
        (depth + rise) * cos(u) + 0.002,
      ];
      for (const [low, high, tone] of [
        [0, 0.026, 0x563b2b],
        [0.006, 0.011, brass],
      ])
        r.surface(
          [low, high].map((v) => steps(n, (t) => curve(t * tau, v, low ? 0.002 : 0))),
          tone,
          low ? 16 : 37,
        );
    }
    for (const s of sides) {
      r.link([s * 0.109, 1.36, 0.127], [s * 0.14, 1.257, 0.137], 0.021, 0.016, 0x654332, 37, 8);
      r.oval(s * 0.137, 1.25, 0.148, 0.013, 0.013, 0.007, brass, 16, 8);
    }
    return true;
  }
  const rings = [
    [1.046, feminine ? 0.16 : 0.183, 0.146, 0.014],
    [1.084, feminine ? 0.177 : 0.193, 0.15, 0.014],
    [1.128, shoulder - 0.034, 0.156, 0.016],
    [1.17, shoulder - 0.018, 0.169, 0.018],
    [1.223, shoulder + 0.003, 0.18, 0.018],
    [1.26, shoulder + 0.011, 0.18, 0.014],
    [1.287, shoulder + 0.014, 0.173, 0.013],
    [1.316, shoulder + 0.012, 0.164, 0.009],
    [1.342, shoulder + 0.002, 0.151, 0.006],
    [1.361, shoulder - 0.017, 0.134, 0.003],
    [1.389, shoulder - 0.048, 0.12, 0],
  ];
  const sample = (index, u, rise = 0) => {
    const i = Math.floor(index),
      a = rings[i],
      b = rings[i + 1] ?? a;
    const [y, rx, rz, z] = a.map((v, j) => v + (b[j] - v) * (index - i));
    const ridge = Math.max(0, 1 - Math.abs(u) * 4.5) * 0.013 * sin((Math.PI * index) / 10);
    return [
      (rx + rise) * sin(u),
      y + (1 - cos(u)) * (index > 7 ? 0.014 : 0.026),
      (rz + rise + ridge) * cos(u) + z,
    ];
  };
  const arc = (i, u = 1.38, d = 0) => steps(n, (t) => sample(i, (2 * t - 1) * u, d));
  r.surface(
    rings.map((_, i) => arc(i)),
    base,
    finish,
  );
  r.surface([arc(0.044, 1.38, 0.003), arc(0.378, 1.38, 0.003)], brass, 16);
  r.surface([arc(9.43, 1.38, 0.003), arc(10, 1.38, 0.004)], brass, 16);
  for (const s of sides) {
    const seam = (at, t0, t1, mat) =>
      r.surface(
        steps(12, (t) => [at(t, t0), at(t, t1)]),
        mat,
        16,
      );
    seam((t, u) => sample(10 * t, s * u, 0.004), 1.308, 1.378, brass);
    seam((t, u) => sample(t * 9.38, s * u, 0.003), 0.003, 0.022, brass);
    for (const [i, length] of [
      [1, 0.97],
      [2, 0.69],
      [3, 0.45],
    ]) {
      seam(
        (t, u) => sample(i + t * (6.941 - i), s * (u + length * t * t), 0.0035),
        0.05,
        0.072,
        portrait ? gold : brass,
      );
    }
    for (const i of m.avatarLod === 1 ? [1, 8.99] : [1, 3.8, 6.6, 8.99])
      r.oval(...sample(i, s * 1.198, 0.005), 0.007, 0.007, 0.008, brass, 16, 6);
    if (m.mounted) continue;
    for (let i = 0; i < 3; i++) {
      const piece = (u, v) => [
        s * (0.047 + u * 0.129 + 0.023 * v + 0.008 * i),
        0.903 - i * 0.057 - v * 0.082 + 0.022 * u,
        0.166 - 0.056 * u * u + 0.031 * v + 0.007 * i,
      ];
      const row = (t) => steps(portrait ? 9 : 4, (u) => piece(u, t));
      r.surface([row(0), row(0.77), row(1)], tint(base, 1 - 0.046 * i), finish);
      r.surface(
        [row(0.92), row(1)].map((line) => line.map((p) => move(p, 0, 0, 0.002))),
        brass,
        16,
      );
    }
  }
  for (let i = 0; i < 3; i++) {
    const w = (feminine ? 0.178 : 0.193) + 0.005 * i;
    const y = 0.935 + i * 0.049;
    r.profile(
      0,
      y,
      0,
      [
        [0, w, 0.17],
        [0.007, w + 0.003, 0.176],
        [0.019, w, 0.17],
        [0.069, w - 0.008, 0.159],
      ],
      tint(base, 0.878 + i * 0.036),
      finish,
      n,
    );
    r.profile(
      0,
      y,
      0,
      [
        [0.003, w + 0.003, 0.176],
        [0.008, w + 0.004, 0.178],
      ],
      brass,
      16,
      n,
    );
  }
  if (!m.gear?.[10] && !m.gear?.[17]) setStone(r, sample(6.7, 0, 0.012), 0.027, brass, watchet, portrait);
  if (item.wear)
    for (let i = 0; i < item.wear * 2; i++) {
      const u = (i % 2 ? 1 : -1) * (0.49 + i * 0.122);
      r.tri(
        sample(6.5, u, 0.005),
        sample(6.71, u + 0.027, 0.005),
        sample(5.2, u - 0.19, 0.005),
        tint(base, 0.51),
        16,
      );
    }
  return true;
}

// The suspension links follow the collar and then curve down to the
// pendant at the front of the upper chest.
export function pendant(r, m, c, gem) {
  const armored = /plate/i.test(m.gear?.[13]?.name) && !m.gear?.[22];
  const lip = armored ? 0.224 : 0.183;
  const time = m.portraitTime ?? 0;
  const sway = 0.0028 * sin(time * 1.64);
  for (const side of sides) {
    const at = (t) => [
      side * 0.095 * (1 - t * t) + sway * t,
      1.419 - 0.165 * t,
      0.074 + (0.133 - 0.074) * t + (lip - 0.133) * (1 - (1 - t) ** 3),
    ];
    chain(r, at, c, m.portrait ? 18 : 8, m.portrait);
  }
  const point = [sway, 1.233, lip + 0.007];
  setStone(r, point, 0.027, c, gem, m.portrait);
  if (m.portrait) {
    r.link(move(point, 0, -0.024, 0), move(point, 0.001, -0.043, 0.003), 0.006, 0.004, c, 16, 7);
    setStone(r, move(point, 0.001, -0.052, 0.003), 0.011, c, gem, true);
  }
}

// Each articulated plate is narrower than the one over it. The arm is
// free to rise below the upper shell without splitting away at the seam.
export function forgedYoke(r, m, side, arm, elbow, c, mat) {
  const simple = m.avatarLod === 1;
  const n = m.portrait ? 24 : simple ? 9 : 14;
  const soft = mat === 38 || mat === 39;
  const at = (t) => [arm + t * (elbow[0] - arm), 1.339 + t * (elbow[1] - 1.339), t * elbow[2]];
  const a = at(0.354),
    b = at(0.192);
  const shells = [
    [a[1] - 0.021, 0.101, 0.109, a[2], a[0] - arm],
    [a[1], 0.104, 0.112, a[2], a[0] - arm],
    [b[1], 0.107, 0.12, b[2], b[0] - arm],
    [1.328, 0.104, 0.123, 0.012, -side * 0.003],
    [1.364, 0.096, 0.117, 0.004, -side * 0.014],
    [1.387, 0.082, 0.102, 0, -side * 0.041],
    [1.401, 0.062, 0.083, 0, -side * 0.068],
    [1.409, 0.049, 0.048, 0, -side * 0.083],
    [1.411, 0.012, 0.02, 0, -side * 0.104],
  ];
  r.profile(arm, 0, 0, shells, c, mat, n, 1);
  const strip = (first, last, w, color, material) => {
    r.sweep(
      [
        [at(first), w - 0.009, w - 0.006],
        [at((first + last) / 2), w, w + 0.003],
        [at(last), w + 0.002, w + 0.005],
      ],
      [1, 0, 0],
      color,
      material,
      n,
    );
  };
  if (soft) {
    strip(0.247, 0.59, 0.098, c, mat);
    strip(0.539, 0.596, 0.1, brass, 16);
    for (const s of sides)
      r.oval(arm + s * 0.04, 1.321, 0.112 + 0.014 * elbow[2], 0.01, 0.01, 0.011, brass, 16, 6);
    return;
  }
  for (const [t, w] of [
    [0.662, 0.094],
    [0.538, 0.099],
    [0.405, 0.108],
  ]) {
    strip(t - 0.192, t, w, c, mat);
    if (!simple) strip(t - 0.054, t + 0.007, w + 0.002, tint(c, 0.6), 16);
    strip(t - 0.027, t + 0.013, w + 0.003, brass, 16);
  }
  const outer = (i, u, d = 0) => {
    const [y, rx, rz, dz, dx] = shells[i];
    return [arm + dx + side * (rx + d) * sin(u), y - (i <= 5 ? 0.012 : 0) * cos(u), dz + (rz + d) * cos(u)];
  };
  if (simple) return;
  function rim(i, d) {
    return steps(n, (t) => outer(i, t * tau, d));
  }
  r.surface([rim(2, 0.006), rim(3, 0.004), rim(4, 0.003), rim(5, 0.002), rim(6, 0.001)], c, 16);
  r.surface([rim(1, 0.01), rim(2, 0.008)], tint(c, 0.87), 16);
  const point = outer(3, 0.113, 0.016);
  setStone(r, point, 0.016, brass, tint(c, 0.63), m.portrait);
  for (const u of [0.496, 0.902, 1.354, 1.812, 2.382, 2.847])
    r.oval(...outer(2, u, 0.011), 0.005, 0.006, 0.006, brass, 16, 6);
}
