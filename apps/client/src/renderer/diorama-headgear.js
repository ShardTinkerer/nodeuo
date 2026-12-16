import { tint } from './diorama-craft.js';
import { metalFinish, tailored } from './diorama-couture.js';
import { setStone } from './diorama-filigree.js';
const sides = [-1, 1],
  tau = Math.PI * 2;
const { sin, cos } = Math;
const circle = (n, point) => Array.from({ length: n }, (_, i) => point((tau * i) / n));
const curve = (n, point) => Array.from({ length: n + 1 }, (_, i) => point(i / n));

// A rolled, double-sided brim climbs into the hatband. Irregular waves
// live in head space, keeping the folded side over the same ear.
function brim(r, m, k, c, edge) {
  const wizard = k === 'wizard',
    pirate = k === 'tricorne';
  const radius = k === 'straw' ? 0.286 : wizard ? 0.249 : 0.227;
  const n = m.portrait ? 42 : 20;
  const at = (u, t, dy = 0) => {
    const raise = pirate
      ? 0.123 * Math.pow(0.5 + 0.5 * cos(u * 3 + 0.4), 2)
      : 0.026 * sin(2 * u + 0.6) + 0.012 * cos(3 * u + 1.23);
    const x = 0.126 + (radius - 0.126) * t,
      z = 0.143 + (radius * 0.948 - 0.143) * t;
    return [x * sin(u), 1.683 - 0.019 * t + 0.008 * cos(u) + raise * t * t + dy, z * cos(u) - 0.011];
  };
  const fabric = (colors, dy) =>
    r.surface(
      [0, 0.27, 0.68, 0.921, 1].map((t) => circle(n, (u) => at(u, t, dy))),
      colors,
      15,
      true,
    );
  fabric(c, 0);
  if (m.portrait) fabric(tint(c, 0.67), -0.006);
  r.surface(
    [-0.006, 0.003].map((v) => circle(n, (u) => at(u, 1, v))),
    tint(c, 1.22),
    15,
    true,
  );
  r.surface(
    [0.914, 0.966].map((t) => circle(n, (u) => at(u, t, 0.002))),
    wizard ? edge : tint(c, 1.48),
    40,
    true,
  );
  const cone = wizard
    ? [
        [1.658, 0.129, 0.15],
        [1.712, 0.136, 0.152],
        [1.739, 0.132, 0.148],
        [1.755, 0.119, 0.135, 0, -0.006],
        [1.766, 0.124, 0.139, 0, -0.006],
        [1.794, 0.108, 0.122, -0.012, -0.013],
        [1.853, 0.098, 0.101, -0.017, -0.015],
        [1.879, 0.075, 0.09, -0.011, -0.022],
        [1.901, 0.081, 0.088, -0.028, -0.033],
        [1.915, 0.067, 0.074, -0.028, -0.044],
        [1.973, 0.052, 0.059, -0.036, -0.074],
        [2.012, 0.037, 0.04, -0.043, -0.114],
        [2.037, 0.024, 0.027, -0.058, -0.159],
        [2.046, 0, 0, -0.073, -0.207],
      ]
    : [
        [1.657, 0.133, 0.154],
        [1.688, 0.143, 0.157],
        [1.732, 0.136, 0.151],
        [1.761, 0.13, 0.149],
        [1.786, 0.119, 0.131, -0.007],
        [1.794, 0.099, 0.111, -0.013],
        [1.798, 0.076, 0.081, -0.019],
        [1.787, 0.039, 0.037, -0.021],
        [1.789, 0, 0, -0.024],
      ];
  r.profile(0, 0, 0, cone, c, 15, m.portrait ? 32 : 17);
  r.profile(
    0,
    0,
    0,
    [
      [1.691, 0.145, 0.16],
      [1.7, 0.148, 0.161],
      [1.73, 0.14, 0.158],
      [1.741, 0.137, 0.156],
    ],
    0x543122,
    37,
    n,
  );
  r.profile(
    0,
    0,
    0,
    [
      [1.734, 0.14, 0.159],
      [1.739, 0.139, 0.158],
    ],
    edge,
    40,
    n,
  );
  setStone(r, [0, 1.716, 0.157], 0.023, edge, wizard ? 0x4ea2a4 : 0x9f4338, m.portrait);
  if (k === 'feathered' || pirate) {
    const tip = (t, w) => [
      -0.106 - 0.11 * t - w * 0.032 * sin(Math.PI * t),
      1.72 + 0.232 * t,
      -0.151 * t + 0.08 + w * 0.022 * sin(Math.PI * t),
    ];
    for (const sign of sides)
      for (let i = 0; i < 17; i++) {
        const a = i / 17,
          b = (i + 1) / 17;
        r.quad(
          tip(a, 0),
          tip(a + 0.056, sign),
          tip(b + 0.052, sign),
          tip(b, 0),
          sign === 1 ? 0xd4c3a0 : 0xc39763,
          15,
        );
      }
    r.link(tip(0, 0), tip(1, 0), 0.005, 0.002, 0xb08a5d, 15, 7);
  }
}

function helm(r, m, k, hat, c, edge) {
  const n = m.portrait ? 32 : m.avatarLod === 1 ? 12 : 18;
  const mat = metalFinish(hat, 16);
  const closed = k === 'closed';
  const mail = mat === 38;
  const peak = [
    [1.615, 0.127, 0.158],
    [1.648, 0.132, 0.156],
    [1.689, 0.126, 0.152],
    [1.723, 0.111, 0.135, -0.004],
    [1.76, 0.083, 0.101, -0.008],
    [1.785, 0.041, 0.054, -0.014],
    [1.791, 0, 0, -0.016],
  ];
  if (mail) {
    for (const row of peak) row[0] = 1.64 + (row[0] - 1.615) * 0.86;
    r.profile(0, 0, 0, peak, c, mat, n);
    r.profile(
      0,
      0,
      0,
      [
        [1.632, 0.132, 0.16],
        [1.642, 0.134, 0.161],
        [1.653, 0.132, 0.16],
      ],
      0x684331,
      37,
      n,
    );
    for (const s of sides) {
      const sample = (t, u, extra = 0) => {
        const opening = 0.776 + 0.188 * Math.sin(t * Math.PI) - 0.618 * t * t;
        const theta = opening + (Math.PI - opening) * u;
        const loose = Math.max(0, t - 0.65);
        const ripple = Math.sin(6 * theta + t) * 0.016 * t * t;
        const width = 0.125 + 0.188 * loose + ripple + extra;
        return [
          s * width * Math.sin(theta),
          1.647 - t * 0.277 - 0.026 * t * Math.cos(theta),
          (0.156 - 0.022 * t + 0.096 * loose + ripple + extra) * Math.cos(theta) - 0.011 * t,
        ];
      };
      const row = (t, d = 0) => curve(n / 2, (u) => sample(t, u, d));
      const rows = [0, 0.18, 0.33, 0.458, 0.55, 0.629, 0.728, 0.829, 0.931, 1];
      r.surface(
        rows.map((t) => row(t)),
        c,
        mat,
      );
      r.surface([row(0.964, 0.002), row(1, 0.002)], 0x664737, 37);
      r.surface(
        rows.map((t) => [sample(t, 0, 0.002), sample(t, 0.026, 0.002)]),
        0x6a4833,
        37,
      );
      for (const v of [0.33, 0.68, 0.921])
        r.oval(...sample(v, 0.013, 0.004), 0.005, 0.006, 0.005, edge, 16, 6);
    }
    return;
  }
  r.profile(0, 0, 0, peak, c, mat, n);
  r.profile(
    0,
    0,
    0,
    [
      [1.614, 0.133, 0.16],
      [1.619, 0.137, 0.164],
      [1.638, 0.136, 0.164],
      [1.642, 0.133, 0.161],
    ],
    tint(c, 0.782),
    16,
    n,
  );
  r.profile(
    0,
    0,
    0,
    [
      [1.636, 0.137, 0.165],
      [1.642, 0.135, 0.164],
    ],
    edge,
    16,
    n,
  );
  const rim = (u, t, d = 0) => {
    const a = 0.831 + t * 0.118 + (Math.PI - 0.831 - t * 0.118) * u;
    return [
      (0.128 + 0.014 * t + d) * sin(a),
      1.628 - 0.16 * t + t * 0.024 * Math.sin(a * 2),
      (0.151 + 0.01 * t + d) * cos(a),
    ];
  };
  for (const s of sides) {
    const cheek = (u, t, d) => {
      const [x, y, z] = rim(u, t, d);
      return [x * s, y, z];
    };
    const row = (t, d) => curve(n / 2, (u) => cheek(u, t, d));
    r.surface(
      [0, 0.15, 0.55, 0.88, 1].map((t) => row(t, 0)),
      c,
      mat,
    );
    r.surface([row(0.907, 0.003), row(0.956, 0.003)], edge, 16);
    for (const u of [0.047, 0.24, 0.47, 0.77])
      r.oval(...cheek(u, 0.016, 0.005), 0.007, 0.007, 0.007, edge, 16, 6);
    if (mat === 39) {
      for (let j = 0; j < 3; j++) {
        const x = s * (0.195 + 0.013 * j),
          h = 1.84 - 0.061 * j;
        const points = [
          [[s * 0.116, 1.66, 0], 0.022, 0.028],
          [[s * 0.161, 1.684 - 0.015 * j, -0.012], 0.018, 0.021],
          [[x, h - 0.044, -0.061], 0.01, 0.016],
          [[x + s * 0.011, h, -0.108], 0],
        ];
        r.sweep(points, [1, 0, 0], j === 1 ? c : edge, 16, m.portrait ? 9 : 5);
      }
    }
    if (closed) {
      const visor = (u, t, d = 0) => [
        s * (0.128 - 0.011 * t) * u,
        1.577 - 0.123 * t + 0.018 * u,
        0.186 - 0.041 * t - 0.077 * u * u + d,
      ];
      const band = (t, d) => curve(n / 2, (u) => visor(u, t, d));
      r.surface(
        [0, 0.22, 0.46, 0.74, 0.96, 1].map((t) => band(t, 0)),
        c,
        16,
      );
      r.surface([band(0.91, 0.003), band(0.98, 0.003)], edge, 16);
      for (let i = 0; i < 5; i++) {
        const u = i * 0.143 + 0.153;
        r.quad(
          visor(u, 0.209, 0.003),
          visor(u + 0.057, 0.209, 0.003),
          visor(u + 0.073, 0.638, 0.003),
          visor(u + 0.017, 0.638, 0.003),
          0x241d19,
          0,
        );
      }
    }
  }
  r.sweep(
    [
      [[0, 1.565, 0.181], 0.007, 0.004],
      [[0, 1.621, 0.159], 0.012, 0.008],
      [[0, 1.687, 0.151], 0.012, 0.008],
      [[0, 1.75, 0.116], 0.012, 0.008],
      [[0, 1.79, 0.041], 0.012, 0.008],
      [[0, 1.793, -0.041], 0.012, 0.008],
      [[0, 1.756, -0.111], 0.012, 0.008],
      [[0, 1.694, -0.152], 0.012, 0.008],
    ],
    [1, 0, 0],
    edge,
    16,
    m.portrait ? 12 : 6,
  );
}
export function shapedHeadwear(r, m, k, hat, c, edge) {
  if (!tailored(m) || !r.surface) return false;
  if (['wizard', 'hat', 'straw', 'feathered', 'tricorne'].includes(k)) brim(r, m, k, c, edge);
  else if (k === 'closed' || k === 'helmet' || metalFinish(hat, 16) === 39) helm(r, m, k, hat, c, edge);
  else return false;
  return true;
}
