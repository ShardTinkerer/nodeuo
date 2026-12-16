import { tint } from './diorama-craft.js';
import { jointFolds } from './diorama-folds.js';

const X = [1, 0, 0];
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const move = ([x, y, z], dx, dy, dz) => [x + dx, y + dy, z + dz];
const level = (lod, full, self, near) => (lod === 3 ? full : lod === 2 ? self : near);

// Neck and clavicles meet the top of a permanent base layer, underneath
// any removable accessories. The neck does not turn with the cranium.
export function throat(r, lod, skin, feminine, exposed) {
  const n = level(lod, 24, 16, 10);
  const width = feminine ? 0.055 : 0.063;
  const rows = [
    [1.328, 0.137, 0.107, -0.004],
    [1.359, 0.13, 0.103, -0.012],
    [1.384, 0.119, 0.092, -0.008],
    [1.406, 0.09, 0.078, -0.01],
    [1.423, width + 0.009, 0.069, -0.01],
    [1.449, width, 0.063, 0.001],
    [1.464, width, 0.062, 0.006],
    [1.483, width, 0.061, 0.005],
    [1.511, width - 0.002, 0.06, 0.001],
    [1.532, width - 0.009, 0.056, 0.001],
    // End inside the skull even with a turned head and a bare nape.
    [1.554, width - 0.021, 0.044, 0.004],
  ];
  if (lod === 1) return r.profile(0, 0, 0, rows, skin, 17, n);
  // Displace a continuous skin instead of laying separate ridges on
  // top of the neck. The clavicles turn gently around the collar.
  const bulge = (d, span) => Math.exp(-((d / span) ** 2));
  const slices = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i],
      next = rows[i + 1];
    slices.push(row);
    if (next && lod === 3) {
      slices.push(lerp(row, next, 0.333), lerp(row, next, 0.667));
    }
  }
  const count = lod === 3 ? 40 : n;
  r.surface(
    slices.map(([y, w, d, dz]) =>
      Array.from({ length: count }, (_, i) => {
        const a = (2 * Math.PI * i) / count;
        const x = w * Math.sin(a),
          face = Math.cos(a);
        let z = d * face + dz;
        if (face > 0) {
          const u = Math.abs(x);
          const tendon = bulge(u - 0.008 - 0.43 * (y - 1.388), 0.011) * bulge(y - 1.442, 0.052);
          const clavicle = exposed
            ? bulge(y - 1.38 - 0.01 * Math.sin(22 * u), 0.0056) * bulge(u - 0.052, 0.04)
            : 0;
          const larynx = feminine ? 0 : bulge(x, 0.013) * bulge(y - 1.451, 0.01);
          z += face * (0.0047 * tendon + 0.0037 * clavicle + 0.004 * larynx);
        }
        return [x, y, z];
      }),
    ),
    skin,
    17,
    true,
  );
}

export function baseLayer(r, lod, waist, shoulder, base, pants, feminine) {
  const n = level(lod, 32, 22, 12);
  const hip = feminine ? 0.192 : 0.19;
  // Loose woven under-shorts and a fitted sleeveless linen shirt.
  r.profile(
    0,
    0,
    0,
    [
      [0.735, 0.148, 0.118, -0.013],
      [0.765, hip, 0.14, -0.012],
      [0.809, hip + 0.009, 0.146, -0.007],
      [0.866, hip, 0.138, -0.003],
      [0.893, waist + 0.015, 0.13],
    ],
    pants,
    15,
    n,
    3,
  );
  const top = (t) => {
    const a = (2 * Math.PI * t) / n;
    const c = Math.cos(a),
      s = Math.sin(a);
    const notch = Math.max(c, 0) ** 5;
    return [s * 0.103, 1.397 - 0.041 * notch + 0.005 * s * s, c * (0.093 + 0.021 * notch) - 0.008];
  };
  const rows = [
    [0.873, hip + 0.002, 0.144, 0.001],
    [0.906, waist + 0.024, 0.138, 0.003],
    [0.946, waist + 0.011, 0.13, 0.002],
    [1, waist, 0.124, 0.003],
    [1.068, waist + 0.004, 0.121, 0.001],
    [1.125, waist + 0.014, 0.129, 0.001],
    [1.174, shoulder - 0.018, 0.135, 0.004],
    [1.214, shoulder - 0.001, 0.147, 0.009],
    [1.257, shoulder + 0.002, 0.15, 0.008],
    [1.299, shoulder - 0.002, 0.14, 0.006],
    [1.337, shoulder + 0.002, 0.123, 0.002],
    [1.365, shoulder - 0.006, 0.114, -0.001],
    [1.387, shoulder - 0.038, 0.095, -0.004],
  ].map(([y, w, d, z]) =>
    Array.from({ length: n }, (_, i) => {
      const angle = (Math.PI * 2 * i) / n,
        s = Math.sin(angle),
        c = Math.cos(angle);
      const seam = 0.0017 * Math.sin(10 * angle + 3.4 * y);
      const chest = Math.exp(-((y - 1.238) ** 2) * 315);
      const volume = feminine ? 0.014 : 0.006;
      const front = c > 0 ? (volume - 0.007 * Math.exp(-32 * s * s)) * chest * c : 0;
      const scoop = Math.max(0, y - 1.337) * Math.max(c, 0) ** 5 * 0.86;
      return [
        (w + seam) * s,
        y + 0.0023 * Math.sin(4 * angle + 10 * y) - scoop,
        (d + seam) * c + z + front + scoop * 0.56,
      ];
    }),
  );
  const neck = Array.from({ length: n }, (_, i) => top(i));
  rows.push(neck);
  r.surface(rows, base, 15, true);
  const edging = neck.map((p, i) => {
    const q = lerp(p, rows.at(-2)[i], 0.44);
    return [q[0] * 1.011, q[1] + 0.0007, q[2] * 1.018];
  });
  const stitch = neck.map((p) => [p[0] * 1.026, p[1] + 0.0007, p[2] * 1.021]);
  const lining = neck.map((p) => [p[0] * 0.89, p[1] - 0.002, p[2] * 0.88]);
  r.surface([edging, stitch, lining], tint(base, 1.26), 15, true);
  r.profile(
    0,
    0,
    0,
    [
      [0.876, hip + 0.005, 0.148],
      [0.884, hip + 0.004, 0.148],
      [0.893, hip - 0.002, 0.146],
    ],
    tint(base, 0.71),
    15,
    n,
  );
}

// Build both halves of a limb on its solved bend plane. This gives
// the elbow its own volume without detaching it in a cast or a salute.
export function bareArm(r, lod, skin, side, root, elbow, wrist, feminine) {
  const n = level(lod, 21, 14, 9);
  const bulk = feminine ? 0.88 : 1;
  const upper = (t, x = 0, z = 0) => move(lerp(root, elbow, t), x * side, 0, z);
  const lower = (t, x = 0, z = 0) => move(lerp(elbow, wrist, t), x * side, 0, z);
  const rows = [
    [move(root, -side * 0.02, 0.047, -0.007), 0],
    [move(root, -side * 0.016, 0.043, -0.004), 0.028, 0.034],
    [move(root, -side * 0.01, 0.028, -0.003), 0.057, 0.06],
    [upper(0.013), 0.072, 0.081],
    [upper(0.078, 0.002), 0.075, 0.084],
    [upper(0.16, 0.003), 0.076, 0.086],
    [upper(0.22, 0.003), 0.072, 0.082],
    [upper(0.323), 0.063, 0.077],
    [upper(0.403, -0.003, 0.002), 0.061, 0.078],
    [upper(0.525, -0.003, 0.004), 0.062, 0.081],
    [upper(0.651, -0.003, 0.005), 0.059, 0.077],
    [upper(0.785, -0.001, 0.002), 0.051, 0.065],
    [upper(0.899, 0.001, -0.003), 0.048, 0.053],
    [elbow, 0.048, 0.052],
    [lower(0.068, 0.002, -0.002), 0.048, 0.053],
    [lower(0.149, 0.003), 0.052, 0.062],
    [lower(0.238, 0.004, 0.002), 0.053, 0.066],
    [lower(0.324, 0.003, 0.001), 0.051, 0.064],
    [lower(0.446, 0.002), 0.047, 0.057],
    [lower(0.594), 0.041, 0.051],
    [lower(0.745), 0.033, 0.042],
    [lower(0.888), 0.029, 0.038],
    [lower(0.951), 0.03, 0.04],
    [wrist, 0.029, 0.039],
    [lower(1.055), 0.025, 0.035],
  ].map(([p, a, b = a], i) => [p, a * (i < 21 ? bulk : 1), b * (i < 21 ? bulk : 1)]);
  r.sweep(lod === 1 ? rows.filter((_, i) => !(i % 2)) : rows, X, skin, 17, n);
  if (lod === 1) return;
  const bend = move(elbow, 0.003 * side, 0, -0.036 * bulk);
  r.oval(...bend, 0.027 * bulk, 0.041, 0.019, skin, 17, 9);
  // Narrow tendon from the extensor ridge to the outer wrist.
  r.sweep(
    [
      [lower(0.38, 0.048 * bulk, -0.008), 0],
      [lower(0.61, 0.039 * bulk, -0.006), 0.0025],
      [lower(0.81, 0.031 * bulk, -0.003), 0.0022],
      [lower(0.938, 0.029), 0],
    ],
    X,
    tint(skin, 1.013),
    17,
    6,
  );
}

export function upperSleeve(r, root, elbow, wrist, color, material, lod, feminine, rigid) {
  const n = level(lod, 24, 14, 8);
  const f = (t) => lerp(root, elbow, t);
  const bulk = rigid ? 1.085 : feminine ? 0.92 : 1;
  const rows = [
    [f(-0.056), 0.033, 0.048],
    [root, 0.066, 0.07],
    [f(0.153), 0.08, 0.089],
    [f(0.295), 0.081, 0.091],
    [f(0.426), 0.074, 0.095],
    [f(0.579), 0.075, 0.094],
    [f(0.723), 0.069, 0.082],
    [f(0.759), 0.074, 0.086],
    [f(0.802), 0.066, 0.08],
    [f(0.853), 0.07, 0.08],
    [f(0.895), 0.062, 0.071],
    [f(0.947), 0.065, 0.074],
    [elbow, 0.062, 0.069],
    [lerp(elbow, wrist, 0.071), 0.062, 0.068],
    [lerp(elbow, wrist, 0.134), 0.056, 0.061],
  ];
  const outline = rows
    .filter((_, i) => (lod === 1 ? i % 2 === 0 && i !== 8 : !rigid || (i !== 7 && i !== 9)))
    .map(([p, a, b]) => [p, bulk * a, bulk * b]);
  if (!rigid && lod > 1 && (material === 15 || material === 37)) {
    // The yoke rounds inward above the deltoid. Ease the top of the
    // sleeve under its crown, then recover full width before the hem.
    for (let i = 0; i < 5; i++) {
      const taper = 0.57 + 0.087 * i;
      outline[i][1] *= taper;
      outline[i][2] *= taper;
    }
    const sign = root[0] < 0 ? -1 : 1;
    for (const [i, ridge, bias] of [
      [6, -0.002, 0.013],
      [7, 0.006, 0.016],
      [8, -0.003, 0.012],
      [9, 0.005, 0.006],
      [10, -0.002, -0.002],
      [11, 0.004, -0.006],
    ]) {
      outline[i][1] -= ridge * 0.58;
      outline[i][2] -= ridge * 0.58;
      outline[i].push(ridge, bias * sign);
    }
    if (jointFolds(r, outline, 12, color, material, n)) return;
  }
  r.sweep(outline, X, color, material, n);
}

export function bareLeg(r, lod, skin, hip, knee, ankle, pants, side, feminine) {
  const n = level(lod, 21, 14, 9);
  const t = (u) => lerp(hip, knee, u);
  const f = (u, x = 0, z = 0) => move(lerp(knee, ankle, u), x * side, 0, z);
  const bulk = feminine ? 0.927 : 1;
  r.sweep(
    [
      [t(0.116), 0.099, 0.117],
      [t(0.178), 0.103, 0.122],
      [t(0.339), 0.099, 0.116],
      [t(0.414), 0.098, 0.114],
      [t(0.433), 0.103, 0.117],
      [t(0.47), 0.1, 0.118],
      [t(0.489), 0.098, 0.113],
    ],
    X,
    pants,
    15,
    n,
  );
  r.sweep(
    [
      [t(0.432), 0.1035, 0.1185],
      [t(0.451), 0.104, 0.119],
    ],
    X,
    tint(pants, 1.36),
    15,
    n,
  );
  const rows = [
    [t(0.39), 0.097, 0.108],
    [t(0.496), 0.093, 0.108],
    [t(0.58), 0.089, 0.106],
    [t(0.674), 0.085, 0.102],
    [t(0.764), 0.079, 0.092],
    [move(t(0.847), -side * 0.003, 0, 0.002), 0.072, 0.077],
    [t(0.927), 0.064, 0.066],
    [knee, 0.063, 0.069],
    [f(0.071), 0.059, 0.064],
    [f(0.167, 0.001, -0.009), 0.063, 0.073],
    [f(0.258, 0.003, -0.017), 0.068, 0.081],
    [f(0.339, 0.003, -0.019), 0.069, 0.083],
    [f(0.431, 0.003, -0.02), 0.066, 0.079],
    [f(0.529, 0.002, -0.018), 0.059, 0.073],
    [f(0.63, 0, -0.015), 0.052, 0.064],
    [f(0.759, 0, -0.017), 0.045, 0.053],
    [f(0.898, 0, -0.009), 0.039, 0.044],
    [f(0.954), 0.038, 0.042],
    [ankle, 0.042, 0.044],
    [f(1.083), 0.039, 0.044],
  ].map(([p, w, d]) => [p, w * bulk, d * bulk]);
  r.sweep(lod === 1 ? rows.filter((_, i) => !(i % 2)) : rows, X, skin, 17, n);
  if (lod > 1) {
    const patella = move(knee, 0, 0.006, 0.046 * bulk);
    r.oval(...patella, 0.042, 0.063, 0.024, skin, 17, n);
    for (const s of [-1, 1]) {
      const malleolus = f(1 - 0.024 * s, 0.036 * s, -0.005);
      r.oval(...malleolus, 0.01, 0.018, 0.014, skin, 17, 9);
    }
  }
}

export function bareFoot(r, lod, ankle, skin, s) {
  const [x, y, z] = ankle;
  const n = level(lod, 22, 14, 8);
  const heel = y - 0.115;
  r.profile(
    x,
    heel,
    z,
    [
      [0, 0.042, 0.084, 0.039],
      [0.009, 0.053, 0.106, 0.045],
      [0.021, 0.061, 0.113, 0.048],
      [0.036, 0.059, 0.113, 0.046],
      [0.049, 0.055, 0.103, 0.036],
      [0.061, 0.051, 0.081, 0.017],
      [0.085, 0.044, 0.061, 0.001],
      [0.102, 0.041, 0.053, -0.003],
      [0.126, 0.037, 0.044, -0.004],
    ],
    skin,
    17,
    n,
    3,
  );
  if (lod === 1) return;
  // The medial toe leads. Keep every pad on or above the support plane.
  for (let i = 0; i < 5; i++) {
    const u = i / 4,
      width = 0.0154 - 0.0054 * u;
    const at = (d, h) => [
      x + s * (-0.043 + 0.095 * u + 0.0045 * d),
      heel + h,
      z + 0.123 + d * (0.068 - 0.033 * u * u),
    ];
    r.sweep(
      [
        [at(0, 0.026), width, 0.021],
        [at(0.43, 0.02), width, 0.018],
        [at(0.76, 0.015), width * 0.91, 0.015],
        [at(0.909, 0.015), width * 0.76, 0.013],
        [at(1, 0.018), 0],
      ],
      X,
      skin,
      17,
      lod === 3 ? 10 : 6,
    );
    if (lod === 3) {
      const p = at(0.644, 0.031),
        q = at(0.913, 0.027);
      const w = width * 0.51;
      r.quad(
        move(p, -w, 0, 0),
        move(p, w, 0, 0),
        move(q, w * 0.74, 0, 0),
        move(q, -w * 0.74, 0, 0),
        tint(skin, 1.111),
        17,
      );
    }
  }
}

export function foldedWings(r, lod, pose, skin, feminine) {
  const bones = tint(skin, 0.799);
  const spread = feminine ? 0.9 : 1;
  const flex = 0.023 * pose.breath + 0.017 * pose.wave + 0.082 * pose.attack;
  const n = level(lod, 14, 9, 6);
  for (const s of [-1, 1]) {
    const anchor = [s * 0.105, 1.313, -0.101];
    const wrist = [s * spread * (0.404 + flex), 1.597 + flex, -0.238];
    const knuckle = [s * 0.233, 1.231, -0.298];
    r.sweep(
      [
        [anchor, 0.055],
        [knuckle, 0.052],
        [move(wrist, -s * 0.071, -0.12, -0.047), 0.041],
        [wrist, 0.036],
        [move(wrist, 0.021 * s, 0.039, -0.013), 0.019],
        [move(wrist, 0.012 * s, 0.082, -0.034), 0],
      ],
      X,
      bones,
      17,
      n,
    );
    const finger = (j, t) => {
      const reach = j / 4;
      const tip = [
        s * spread * (0.113 + 0.475 * reach + 0.82 * flex),
        0.567 + 0.379 * reach * reach,
        -0.292 - 0.13 * (1 - reach),
      ];
      const bend = Math.sin(t * Math.PI);
      return move(
        lerp(wrist, tip, t),
        s * bend * (reach - 0.36) * 0.172,
        bend * 0.061,
        -bend * (0.077 + 0.098 * reach),
      );
    };
    const steps = level(lod, 13, 7, 4);
    for (let j = 0; j <= 4; j++) {
      const rows = Array.from({ length: steps + 1 }, (_, i) => {
        const t = i / steps;
        return [finger(j, t), (0.024 - 0.019 * t) * (j === 4 ? 1.19 : 0.76)];
      });
      r.sweep(rows, X, bones, 17, n);
      const end = rows.at(-1)[0];
      r.sweep(
        [
          [end, 0.008],
          [move(end, s * 0.002, -0.012, -0.003), 0.006],
          [move(end, -0.014 * s, -0.051, 0.002), 0],
        ],
        X,
        tint(skin, 1.32),
        17,
        n,
      );
      if (!j) continue;
      const folds = level(lod, 7, 4, 3);
      const web = rows.map(([outer], i) => {
        const inner = finger(j - 1, i / steps);
        return Array.from({ length: folds + 1 }, (_, k) => {
          const u = k / folds;
          const tension = (Math.sin(u * Math.PI) * i) / steps;
          return move(lerp(inner, outer, u), 0, 0.072 * tension, 0.012 * tension);
        });
      });
      r.surface(s > 0 ? web.slice().reverse() : web, tint(skin, 0.612 + 0.049 * j), 17);
    }
  }
}
