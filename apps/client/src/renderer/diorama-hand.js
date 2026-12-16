import { tint } from './diorama-craft.js';

const X = [1, 0, 0],
  Y = [0, 1, 0],
  Z = [0, 0, 1];
const brass = 0xc49956;
const lengths = [0.085, 0.095, 0.089, 0.068];
const radii = [0.012, 0.0126, 0.0118, 0.01];
const widths = [-0.033, -0.01, 0.013, 0.034];
const shift = (p, x, y, z) => [p[0] + x, p[1] + y, p[2] + z];

export function wristAt(p, side, pose) {
  if (pose === 'rest') return shift(p, side * 0.003, 0.066, -0.015);
  if (pose === 'cast') return shift(p, side * 0.019, -0.029, -0.063);
  return shift(p, side * 0.028, -0.011, -0.076);
}

// Anchor all held objects at the centre of the grip. The four fingers
// follow the knuckle arc around the grip and the thumb opposes them.
// The same joints can fan out in a cast or relax alongside the thigh.
export function hand(r, p, side, pose, skin, mat, detail, reach = 0, refine = false) {
  const fist = pose === 'fist',
    grip = pose === 'grip' || fist,
    cast = pose === 'cast';
  const wrist = wristAt(p, side, pose);
  const local = (x, y, z) => shift(p, side * x, y, z);
  const width = grip ? Y : cast ? X : Z;
  const point = grip
    ? local
    : cast
      ? (u, v, w) => local(u - w * 0.16, v + w * (0.36 + reach * 0.19), w)
      : (u, v, w) => local(v, -w, -u + 0.19 * w);
  const close = detail === 2;
  // Nearby full figures also feed the offline rig compiler. Keep their
  // knuckle, pad and nail topology identical in every hand pose.
  const sculpt = detail === 3;
  const n = refine ? 8 : close || sculpt ? 6 : 4;
  if (!detail) {
    const end = grip ? local(0.002, 0, 0.044) : point(0, -0.006, 0.105);
    r.sweep(
      [
        [wrist, 0.041, 0.025],
        [grip ? local(0.019, 0, 0) : p, 0.058, grip ? 0.046 : 0.031],
        [end, 0],
      ],
      width,
      skin,
      mat,
      5,
    );
    r.link(
      wrist,
      grip ? local(-0.027, 0.042, 0.008) : point(-0.053, -0.009, 0.048),
      0.025,
      0.013,
      skin,
      mat,
      4,
    );
    return;
  }
  const palm = grip
    ? [
        [wrist, 0.04, 0.029],
        [local(0.032, 0, -0.039), 0.05, 0.027],
        [local(0.034, 0, 0.008), 0.053, 0.024],
        [local(0.027, 0.001, 0.035), 0.045, 0.017],
        [local(0.019, 0, 0.044), 0],
      ]
    : [
        [wrist, 0.039, 0.027],
        [point(0, -0.002, -0.027), 0.044, 0.024],
        [point(0, 0, 0.013), 0.053, 0.021],
        [point(0, 0, 0.038), 0.046, 0.015],
        [point(-0.004, 0, 0.048), 0],
      ];
  r.sweep(palm, width, skin, mat, refine ? 12 : close || sculpt ? 9 : 6);
  const armour = mat === 16;
  const nail = mat === 17 ? tint(skin, 1.14) : tint(skin, 0.87);
  for (let i = 0; i < 4; i++) {
    const radius = radii[i],
      span = lengths[i],
      u = widths[i];
    let a, b, c, end;
    if (grip) {
      const y = -u;
      const h = 0.002 * (i - 1);
      a = local(0.032, y, 0.019 - h);
      b = local(0.002, y - 0.002, 0.038 - h);
      c = local(fist ? -0.012 : -0.029, y - 0.004, 0.022 - h);
      end = local(fist ? 0.014 : -0.029, y - 0.006, 0.019 - (span - 0.051));
    } else {
      // The index finger extends first, followed by the smaller ones.
      // Blend joint angles smoothly as the spell passes the raised palm.
      const release = cast ? Math.max(0, Math.min(1, (reach - i * 0.055) * (1 + i * 0.063))) : 0;
      const fan = cast ? 0.29 + 0.67 * release : 0.087;
      const curl = cast ? 0.054 * (1 - release) + 0.006 * (i - 1) ** 2 + 0.009 : 0.036 + i * 0.006;
      const root = 0.041 - (i - 1) ** 2 * 0.0022;
      if (refine || close) {
        // Flex three bones in sequence, retaining the segment lengths
        // through a held gesture. The little finger closes more tightly.
        let h = 0,
          z = root - 0.017;
        const segment = (fraction, theta, spread) => {
          h += fraction * span * Math.sin(theta);
          z += fraction * span * Math.cos(theta);
          return point(u * (1 + fan * spread), h, z);
        };
        const arch = cast ? 0.226 * release : 0.044;
        const flexion = Math.min(1.43, curl * 17.2);
        a = segment(0, 0, 0);
        b = segment(0.521, arch - 0.17 * flexion, 0.42);
        c = segment(0.316, arch - 0.729 * flexion, 0.834);
        end = segment(0.284, arch - 1.144 * flexion, 1);
      } else {
        const f = (t) =>
          point(
            u * (1 + t * fan),
            -curl * t * t + (cast ? 0.038 * t * release + Math.sin(t * Math.PI) * 0.008 : 0),
            root + t * (span - 0.54 * curl),
          );
        a = f(-0.22);
        b = f(0.39);
        c = f(0.74);
        end = f(1);
      }
    }
    const pad = [end[0] * 0.79 + c[0] * 0.21, end[1] * 0.79 + c[1] * 0.21, end[2] * 0.79 + c[2] * 0.21];
    const rows = [
      [a, radius * 1.14],
      [b, radius],
      [c, radius * 0.88],
    ];
    if (close || sculpt) rows.push([pad, radius * 0.72]);
    rows.push([end, 0]);
    r.sweep(rows, width, skin, mat, n);
    if (refine && !armour) {
      const crease = b.map((val, k) => val * 0.906 + c[k] * 0.094);
      r.link(b, crease, radius * 1.012, radius * 0.997, tint(skin, 0.841), mat, 6);
    }
    if (sculpt) {
      // The tapered nail sits on the distal phalanx. Derive the dorsal
      // direction from the local bend to keep it flush as the finger curls.
      const direction = grip ? [-side, 0, 0] : cast ? [0, 1, -0.37] : [side, 0, 0];
      const v = pad.map((x, j) => x - c[j]);
      const projection =
        direction.reduce((d, x, j) => d + x * v[j], 0) / (v[0] ** 2 + v[1] ** 2 + v[2] ** 2 || 1);
      const normal = direction.map((x, j) => x - v[j] * projection);
      const k = radius / (Math.hypot(...normal) || 1);
      const nailPoint = (p, edge, d) =>
        p.map((x, j) => x + d * (k * normal[j] + radius * 0.46 * edge * width[j]));
      r.quad(
        nailPoint(c, -1, 0.91),
        nailPoint(c, 1, 0.91),
        nailPoint(pad, 1, 0.754),
        nailPoint(pad, -1, 0.754),
        nail,
        mat,
      );
    }
    if (armour && grip && close) {
      // A dark flexure under each finger plate, with a bright lip on
      // its leading edge. The pads stay aligned when the fist closes.
      const bend = c.map((v, k) => v * 0.68 + pad[k] * 0.32);
      r.link(c, bend, radius * 1.04, radius * 0.98, tint(skin, 0.44), 16, 5);
      r.link(bend, pad, radius * 0.98, radius * 0.84, tint(skin, 1.34), 16, 5);
    }
    if (!close) continue;
    if (cast) {
      const at = (p, x, h) => shift(p, side * x, h, -h * 0.49);
      r.quad(
        at(c, -0.005, radius * 0.91),
        at(c, 0.005, radius * 0.91),
        at(pad, 0.004, radius * 0.78),
        at(pad, -0.004, radius * 0.78),
        nail,
        mat,
      );
      const root = point(u * 0.44, 0.022, -0.026);
      const high = at(a, 0, 0.018);
      for (const edge of [-1, 1]) {
        const mid = at(a, edge * 0.008, 0.013);
        r.tri(root, mid, high, tint(skin, edge > 0 ? 1.07 : 0.93), mat);
        r.tri(high, mid, at(b, 0, radius), tint(skin, edge > 0 ? 1.04 : 0.9), mat);
      }
      if (armour) {
        const bend = b.map((v, k) => v * 0.86 + a[k] * 0.14);
        r.link(bend, b, radius * 1.17, radius * 1.13, tint(skin, 0.53), 16, 5);
      }
    }
  }
  const thumb = grip
    ? [
        [local(0.024, 0.013, -0.054), 0.022],
        [local(-0.009, 0.033, -0.041), 0.021],
        [local(-0.032, 0.041, -0.016), 0.017],
        [local(-0.039, 0.032, 0.009), 0.013],
        [local(-0.036, 0.022, 0.022), 0],
      ]
    : [
        [point(-0.013, -0.003, -0.044), 0.022],
        [point(-0.036, -0.008, -0.025), 0.021],
        [point(-0.055, -0.014, -0.001), 0.016],
        [point(cast ? -0.055 - reach * 0.021 : -0.056, -0.019, 0.024), 0.012],
        [point(cast ? -0.052 - reach * 0.03 : -0.056, cast ? -0.032 + reach * 0.02 : -0.019, 0.036), 0],
      ];
  if ((close || refine) && !grip) {
    // The thumb tip rolls over a pad instead of ending in a spike.
    const root = thumb[3][0],
      tip = thumb[4][0];
    const pad = tip.map((v, i) => root[i] * 0.22 + v * 0.78);
    thumb.splice(4, 0, [pad, 0.008]);
    if (!armour && cast) {
      const joint = thumb[2][0];
      const start = root.map((v, i) => v * 0.73 + joint[i] * 0.27);
      const at = (p, offset, radius) => shift(p, side * offset, radius, (offset + 0.002) * 0.47);
      r.quad(
        at(start, -0.0055, 0.013),
        at(start, 0.0055, 0.013),
        at(pad, 0.0035, 0.008),
        at(pad, -0.0035, 0.008),
        nail,
        mat,
      );
    }
  }
  r.sweep(thumb, grip ? Y : cast ? Y : X, skin, mat, n);
  if (armour && grip) {
    for (let i = 1; i <= 2; i++) {
      const a = thumb[i - 1][0],
        b = thumb[i][0];
      const band = b.map((v, k) => v * 0.79 + a[k] * 0.21);
      const width = i === 1 ? 0.022 : 0.018;
      r.link(band, b, width * 1.16, width * 1.12, i === 1 ? tint(skin, 0.52) : brass, 16, 6);
    }
  }
  if (close && grip) {
    const p = thumb[3][0];
    r.quad(
      shift(p, -side * 0.01, -0.006, 0.004),
      shift(p, -side * 0.011, 0.006, 0.004),
      shift(p, -side * 0.011, 0.008, -0.008),
      shift(p, -side * 0.012, -0.005, -0.008),
      nail,
      mat,
    );
  }
}

// A shaped cuff surrounds the wrist. Its two seams share the same centre
// line as the sleeve, including when a camera-space gesture crosses the view.
export function sleeve(
  r,
  elbow,
  wrist,
  base,
  leather,
  material,
  detail,
  metal = false,
  cast = false,
  cuffMaterial = metal ? 16 : 3,
) {
  const f = (t) => [
    elbow[0] + (wrist[0] - elbow[0]) * t,
    elbow[1] + (wrist[1] - elbow[1]) * t,
    elbow[2] + (wrist[2] - elbow[2]) * t,
  ];
  const n = detail === 2 ? 10 : 6;
  r.sweep(
    [
      [f(-0.1), 0.058],
      [f(0.17), 0.075],
      [f(0.53), 0.061],
      [f(0.62), 0.051],
    ],
    X,
    base,
    material,
    n,
  );
  r.sweep(
    [
      [f(0.45), 0.07],
      [f(0.51), 0.073],
      [f(0.94), 0.049],
      [wrist, 0.046],
      [f(1.04), 0.034],
    ],
    X,
    leather,
    cuffMaterial,
    n,
  );
  for (const k of [0.49, 0.92]) {
    const a = k < 0.5 ? 0.074 : 0.052;
    r.sweep(
      [
        [f(k), a + 0.001],
        [f(k + 0.046), a - 0.002],
      ],
      X,
      brass,
      16,
      n,
    );
  }
  if (detail !== 2) return;
  // Resolve the dorsal surface in the same frame and at the same taper
  // as the cuff. A raised spine and two rows of brass inlay catch the
  // light even when the arm is not viewed straight down its length.
  const dx = wrist[0] - elbow[0],
    dy = wrist[1] - elbow[1],
    dz = wrist[2] - elbow[2];
  const span = Math.hypot(dy, dz);
  if (span < 1e-5) return;
  const length = Math.hypot(dx, span);
  const a = dz / span,
    b = -dy / span,
    c = dx / length;
  const onCuff = (t, angle, lift = 0.001) => {
    const q = f(t);
    const radius = 0.073 - (0.024 * (t - 0.51)) / 0.43 + lift;
    const u = Math.sin(angle) * radius,
      v = Math.cos(angle) * radius;
    return [q[0] + (u * span) / length, q[1] + u * b * c + v * a, q[2] - u * a * c + v * b];
  };
  const border = metal ? brass : tint(leather, 1.67);
  const top = onCuff(0.907, 0),
    bottom = onCuff(0.565, 0);
  const crest = onCuff(0.744, 0, 0.012);
  for (const s of [-1, 1]) {
    const corner = onCuff(0.746, 0.43 * s, 0.005);
    r.tri(bottom, corner, crest, border, 16);
    r.tri(crest, corner, top, tint(border, 0.87), 16);
    const inset = onCuff(0.746, 0.294 * s, 0.009);
    const apex = onCuff(0.745, 0, 0.016);
    r.tri(onCuff(0.616, 0, 0.007), inset, apex, tint(leather, 1.42), cuffMaterial);
    r.tri(apex, inset, onCuff(0.859, 0, 0.008), tint(leather, 0.83), cuffMaterial);
    const edge = (t, w) => onCuff(t, (0.73 + w) * s, 0.002);
    r.quad(edge(0.54, 0), edge(0.91, 0), edge(0.91, 0.072), edge(0.54, 0.072), border, 16);
    for (let j = 0; j < 3; j++) {
      const t = 0.605 + j * 0.129;
      const tip = onCuff(t, s * 0.54, 0.007);
      const l = onCuff(t, s * 0.47),
        h = onCuff(t, s * 0.61);
      for (const d of [-0.014, 0.014]) {
        const mid = onCuff(t + d, s * 0.54);
        r.tri(l, tip, mid, border, 16);
        r.tri(mid, tip, h, tint(border, 0.8), 16);
      }
    }
  }
  if (metal && !cast) {
    for (const t of [0.566, 0.87]) {
      const radius = 0.073 - (0.024 * (t - 0.51)) / 0.43;
      r.sweep(
        [
          [f(t), radius + 0.001],
          [f(t + 0.018), radius + 0.001],
        ],
        X,
        tint(leather, 0.53),
        16,
        n,
      );
    }
  }
}
