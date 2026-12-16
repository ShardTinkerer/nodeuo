import { tint } from './diorama-craft.js';
import { metalFinish, tailored } from './diorama-couture.js';

const sides = [-1, 1];
const brass = 0xb48b47;

// Lay out a second shell using exactly the same waist and shoulder widths
// as the breathing torso. A flat diagonal across these rings goes straight
// through the abdomen. All piping, studs and wear follow the same curve.
export function fittedJerkin(r, m, base, waist, shoulder, finish) {
  const panel = m.gear?.[13];
  if (tailored(m) && metalFinish(panel, finish) === 39) return false;
  if (!panel || m.bindSkin || m.detailTier < 2 || !/stud|leather|dragon|bone/.test(panel.name)) return false;
  const fine = m.detailTier === 3 && !m.compact;
  const stud = /stud|bone/.test(panel.name);
  const thread = tint(base, 1.53);
  const piping = tint(base, 0.68);
  const rows = [
    [0.956, waist + 0.022, 0.146],
    [1.012, waist + 0.013, 0.145],
    [1.102, waist + 0.024, 0.152],
    [1.19, shoulder + 0.008, 0.171],
    [1.259, shoulder + 0.019, 0.177],
    [1.306, shoulder + 0.024, 0.163],
    [1.349, shoulder + 0.012, 0.144],
  ];
  const sample = (index, u, raise = 0) => {
    const i = Math.floor(index),
      t = index - i;
    const a = rows[i],
      b = rows[i + 1] ?? a;
    const y = a[0] + t * (b[0] - a[0]);
    const rx = a[1] + t * (b[1] - a[1]);
    const rz = a[2] + t * (b[2] - a[2]);
    return [Math.sin(u) * rx, y, Math.cos(u) * rz + raise];
  };
  const n = m.portrait ? 14 : fine ? 7 : 3;
  const line = (i, u = 0.11, raise = 0) =>
    Array.from({ length: n + 1 }, (_, j) => sample(i, u + (Math.sign(u) * j * 1.082) / n, raise));
  for (const s of sides) {
    const patch = rows.map((_, i) => line(i, 0.114 * s));
    r.surface(patch, tint(base, 1.075), finish);
    // Edge binding forms a continuous inset around each half. Darkened
    // borders keep the construction readable in the untextured wardrobe.
    for (const i of [0, 5.74]) {
      const strip = [line(i, 0.112 * s, 0.003), line(i + 0.26, 0.112 * s, 0.003)];
      r.surface(strip, piping, finish);
    }
    // The chest seam arcs up to meet the sleeve. Offset the thread
    // from the darker welt so both stay legible on a dyed jerkin.
    if (fine) {
      const arc = (u, t) => sample(4.41 + 1.23 * u * u + t, s * (0.127 + 1.053 * u), 0.004);
      r.surface(
        [0, 0.139].map((t) => Array.from({ length: n + 1 }, (_, j) => arc(j / n, t))),
        piping,
        finish,
      );
      if (m.portrait) {
        for (let j = 0; j < 17; j++) {
          const a = (j + 0.07) / 17,
            b = (j + 0.65) / 17;
          r.quad(arc(a, -0.126), arc(a, -0.073), arc(b, -0.073), arc(b, -0.126), thread, 40);
        }
      }
    }
    for (let i = 0; i < rows.length - 1; i++) {
      const a = sample(i, s * 0.115, 0.003),
        b = sample(i + 1, s * 0.115, 0.003);
      r.link(a, b, 0.006, 0.006, piping, finish, 4);
      if (fine) {
        for (const t of [0.09, 0.58]) {
          const u = sample(i + t, 0.179 * s, 0.004);
          const v = sample(i + t + 0.27, 0.179 * s, 0.004);
          r.quad(u, v, [v[0] + 0.002, v[1], v[2]], [u[0] + 0.002, u[1], u[2]], thread, 15);
        }
      }
    }
    if (stud)
      for (const i of [1.5, 2.52, 3.54, 4.56, 5.48]) {
        for (let j = 0; j < 3; j++) {
          const a = s * (0.332 + 0.343 * j);
          const point = sample(i, a, 0.012);
          const top = sample(i + 0.144, a, 0.005),
            base = sample(i - 0.144, a, 0.005);
          for (const d of sides)
            r.tri(top, sample(i, a + 0.056 * d, 0.005), point, d > 0 ? brass : thread, 16);
          r.tri(base, sample(i, a - 0.056, 0.005), point, brass, 16);
          r.tri(base, sample(i, a + 0.056, 0.005), point, piping, 16);
        }
      }
  }
  // A continuous tongue and shared eyelet positions keep the cords
  // seated against the breathing chest, including on wider bodies.
  const tongue = rows.map((_, i) => [sample(i, -0.115, 0.002), sample(i, 0.115, 0.002)]);
  r.surface(tongue, tint(base, 0.59), finish);
  const eye = (t, s, h) => sample(t, s * 0.134, h);
  const holes = [0.62, 1.27, 1.79, 2.32, 2.86, 3.48, 4.16, 5.08];
  const cord = tint(thread, 0.88);
  for (let i = 0; i < holes.length; i++) {
    for (const s of sides) {
      if (m.portrait) {
        const [x, y, z] = eye(holes[i], s, 0.01);
        const ring = (d) =>
          Array.from({ length: 8 }, (_, j) => {
            const a = (j * Math.PI) / 4;
            return [x + d * Math.cos(a), y + d * Math.sin(a), z];
          });
        r.surface([ring(0.004), ring(0.007)], brass, 16, true);
      }
      if (i) {
        const raise = i % 2 === (s > 0 ? 1 : 0) ? 0.014 : 0.01;
        r.link(
          eye(holes[i - 1], s, raise),
          eye(holes[i], -s, raise),
          0.0035,
          0.0035,
          s > 0 ? cord : thread,
          finish,
          4,
        );
      }
    }
  }
  // Only actual server-supplied durability enables the rubbed patches.
  if (panel.wear)
    for (let i = 0; i < 2 * panel.wear; i++) {
      const u = (i % 2 ? -1 : 1) * (0.489 + 0.117 * i);
      const v = 4.87 - 0.391 * i;
      const a = sample(v, u, 0.006),
        b = sample(v - 0.486, u - 0.177, 0.005);
      r.tri(a, b, sample(v - 0.151, u - 0.012, 0.006), tint(base, 0.62), finish);
      r.tri(a, b, sample(v - 0.411, u - 0.171, 0.006), thread, finish);
    }
  return true;
}

export function tailoredCap(r, mat, color, edge, leather, portrait = false) {
  const band = tint(color, 0.64);
  const n = portrait ? 32 : 20;
  const crown = [
    [1.635, 0.129, 0.152],
    [1.665, 0.13, 0.151],
    [1.707, 0.122, 0.142, -0.009],
    [1.737, 0.108, 0.131, -0.018, 0.004],
    [1.754, 0.082, 0.103, -0.024, 0.007],
    [1.767, 0.049, 0.069, -0.036, 0.009],
    [1.771, 0, 0, -0.045],
  ];
  r.profile(0, 0, 0, crown, color, mat, n);
  r.profile(
    0,
    0,
    0,
    [
      [1.628, 0.131, 0.158],
      [1.637, 0.136, 0.161],
      [1.663, 0.134, 0.156],
    ],
    band,
    mat,
    n,
    2,
  );
  r.profile(
    0,
    0,
    0,
    [
      [1.656, 0.135, 0.158],
      [1.662, 0.134, 0.158],
    ],
    tint(color, 1.37),
    mat,
    n,
  );
  for (const s of sides) {
    let v;
    for (const [h, x, z, dz = 0, dx = 0] of crown.slice(1)) {
      const p = [dx + s * 0.617 * x, h + 0.002, z * 0.801 + dz];
      if (v) r.link(v, p, 0.0025, 0.0025, band, mat, 4);
      v = p;
    }
  }
  if (leather) {
    // Two softly backed cheek flaps with an inset running stitch.
    for (const s of sides) {
      const p = (u, v, d = 0) => {
        const a = 1.026 + u * 1.092 + 0.18 * v;
        const y = 1.645 - 0.113 * v + 0.036 * (2 * u - 1) ** 2 * v;
        return [s * (0.128 - 0.007 * v + d) * Math.sin(a), y, (0.15 + d) * Math.cos(a) - 0.01 * v];
      };
      const row = (t, d = 0) => Array.from({ length: 10 }, (_, i) => p(i / 9, t, d));
      r.surface(
        [0, 0.43, 0.88, 1].map((t) => row(t)),
        tint(color, 0.896),
        mat,
      );
      r.surface([row(0.901, 0.002), row(1, 0.002)], band, mat);
      const welt = (i, t) => p(0.051 + i * 0.035, t, 0.002);
      r.surface(
        [0, 0.43, 0.88, 1].map((t) => [welt(0, t), welt(1, t)]),
        band,
        mat,
      );
      if (portrait)
        for (let i = 0; i < 11; i++)
          r.link(
            p(0.129, i / 11, 0.003),
            p(0.129, (i + 0.62) / 11, 0.003),
            0.0011,
            0.0011,
            tint(color, 1.56),
            40,
            4,
          );
      r.oval(...p(0.161, 0.747, 0.003), 0.005, 0.006, 0.006, edge, 16, 6);
      const at = (t) => [s * t * 0.061, 1.636 + 0.009 * t, 0.163 - 0.019 * t * t];
      r.link(at(0.14), at(0.41), 0.0032, 0.0032, tint(edge, 0.69), 16, 5);
    }
    // Double-stitched quarter panels wrap over the crown.
    for (const t of [-2.49, -1.58, -0.622, 0.622, 1.58, 2.49]) {
      const seam = (u, d) =>
        crown
          .slice(1)
          .map(([h, x, z, dz = 0, dx = 0]) => [
            dx + Math.sin(u) * (x + d),
            h + 0.002,
            dz + Math.cos(u) * (z + d),
          ]);
      r.surface([seam(t - 0.041, 0.0015), seam(t + 0.041, 0.0015)], band, mat);
      if (portrait) {
        const curve = seam(t, 0.002);
        for (let i = 1; i < curve.length; i++)
          for (let j = 0; j < 4; j++) {
            const sample = (w) => curve[i - 1].map((v, k) => v + (curve[i][k] - v) * w);
            r.link(sample(j / 4), sample((j + 0.56) / 4), 0.00092, 0.00092, tint(color, 1.65), 40, 4);
          }
      }
    }
    for (let i = -2; i <= 2; i++) {
      const a = i * 0.448;
      const v = [0.135 * Math.sin(a), 1.645, 0.159 * Math.cos(a)];
      r.oval(...v, 0.006, 0.006, 0.005, edge, 16, 5);
    }
  } else r.oval(0, 1.78, -0.015, 0.018, 0.011, 0.019, band, mat, 6);
}

// Place the lower loops along the upper-arm joint and bias the upper
// loops towards the neck. The result is a continuous sloping yoke, even
// when aiming a spell or folding the elbow around a heavy shield.
export function garmentYoke(r, side, arm, elbow, c, mat, portrait) {
  const n = portrait ? 24 : 14;
  const x = arm,
    z = 0;
  const raised = Math.max(0, elbow[1] - 1.061);
  const stations = [
    [0.347, 0.091, 0.101, 0, 0],
    [0.29, 0.093, 0.104, 0.001, 0],
    [0.244, 0.094, 0.108, 0.001, 0],
    [0.117, 0.094, 0.111, -0.002, 0],
    [0.038, 0.093, 0.109, -0.011, 0.005],
    [0, 0.084, 0.103, -0.022, 0.025],
    [0, 0.071, 0.089, -0.041, 0.039],
    [0, 0.052, 0.064, -0.066, 0.054],
    [0, 0.035, 0.038, -0.082, 0.064],
    [0, 0.009, 0.012, -0.103, 0.064],
  ];
  const sample = (i, angle, extra = 0) => {
    const [t, w, d, dx, rise] = stations[i];
    const a = Math.sin(angle),
      b = Math.cos(angle);
    const low = 1 - Math.min(i / 7, 1);
    const height = 1.339 + (elbow[1] - 1.339) * t + rise;
    const bend = -b * Math.min(1, elbow[2] / 0.28) * 0.064 * low;
    return [
      x + (elbow[0] - x) * t + side * (dx + a * (w + extra)),
      height + bend - a * (0.014 + 0.009 * low) + raised * 0.083,
      z + elbow[2] * t + b * (d + extra),
    ];
  };
  const ring = (i, d = 0) => Array.from({ length: n }, (_, j) => sample(i, (j * Math.PI * 2) / n, d));
  r.surface(
    stations.map((_, i) => ring(i)),
    c,
    mat,
    true,
  );
  const edge = tint(c, 0.718);
  r.surface([ring(0, 0.001), ring(1, 0.001)], edge, mat, true);
  if (mat === 37) {
    const line = (i, u) => sample(i, u, 0.003);
    r.surface(
      stations.map((_, i) => [line(i, 0.37), line(i, 0.47)]),
      edge,
      mat,
    );
    for (const j of [1, 3, 5]) {
      r.oval(...line(j, 0.425), 0.004, 0.005, 0.004, brass, 16, 5);
    }
    if (portrait) {
      for (let j = 0; j < 23; j++) {
        const a = (j * Math.PI) / 14;
        r.link(line(1, a), line(1, a + 0.137), 0.0011, 0.0011, tint(c, 1.58), 40, 4);
      }
    }
  }
}

// Cloth turns over the neck, folds outward, then disappears into a
// narrow placket. The buttons sit on eyelets along the front seam.
export function foldedLapel(r, base, trim, edge, formal) {
  for (const s of sides) {
    const flap = [
      [
        [s * 0.017, 1.274, 0.176],
        [s * 0.038, 1.27, 0.175],
        [s * 0.059, 1.284, 0.165],
      ],
      [
        [s * 0.004, 1.313, 0.168],
        [s * 0.051, 1.325, 0.16],
        [s * 0.092, 1.325, 0.147],
      ],
      [
        [s * 0.034, 1.381, 0.146],
        [s * 0.073, 1.373, 0.146],
        [s * 0.123, 1.365, 0.116],
      ],
      [
        [s * 0.051, 1.424, 0.106],
        [s * 0.074, 1.403, 0.109],
        [s * 0.121, 1.382, 0.099],
      ],
    ];
    if (s < 0) flap.forEach((row) => row.reverse());
    r.surface(flap, trim, 15);
    const point = (i) => flap[i][s < 0 ? 2 : 0];
    for (let i = 1; i < 4; i++) r.link(point(i - 1), point(i), 0.002, 0.002, tint(trim, 0.68), 15, 4);
    const width = 0.012 * s;
    r.surface(
      [
        [
          [0, 0.957, 0.151],
          [width, 0.957, 0.15],
        ],
        [
          [0, 1.101, 0.148],
          [width, 1.101, 0.147],
        ],
        [
          [0, 1.191, 0.168],
          [width, 1.191, 0.166],
        ],
        [
          [0, 1.264, 0.17],
          [width, 1.264, 0.168],
        ],
        [
          [0, 1.337, 0.152],
          [width, 1.337, 0.149],
        ],
      ].map((row) => (s < 0 ? row.reverse() : row)),
      tint(base, s > 0 ? 0.83 : 1.074),
      15,
    );
  }
  for (const [y, z] of [
    [1.259, 0.176],
    [1.197, 0.175],
    [1.136, 0.162],
    [1.076, 0.154],
    [1.015, 0.154],
  ]) {
    r.oval(0, y, z, 0.0071, 0.0073, 0.0038, formal ? edge : tint(trim, 1.15), formal ? 16 : 15, 6);
  }
}
