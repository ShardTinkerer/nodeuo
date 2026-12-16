import { tint } from './diorama-craft.js';

const meridians = [0, 0.18, 0.37, 0.565, 0.77, 0.933, 1];
const back = [0.924, 0.707, 0.383, 0, -0.383, -0.707, -0.924].map((x) => [x, Math.sqrt(1 - x * x)]);

// Interpolate the curved surface of the skull, never the sharp borders of
// a helmet or the lash line. The closed ring uses the opposite edge for
// its tangent, preserving the profile from the back of the head, too.
function roundRing(row) {
  const out = [];
  for (let i = 0; i < row.length; i++) {
    const a = row[(i + row.length - 1) % row.length],
      b = row[i],
      c = row[(i + 1) % row.length],
      d = row[(i + 2) % row.length];
    out.push(
      b,
      b.map((v, k) => (v + c[k]) * 0.5625 - (a[k] + d[k]) * 0.0625),
    );
  }
  return out;
}

// Small variations belong to a stable portrait, not a random frame.
// Place pigment directly on the same cheek contour used for the face.
function complexion(r, skin, shape, rings) {
  const tone = shape.pigment;
  const along = (row, t) => {
    const i = Math.floor(t);
    const a = row[i],
      b = row[i + 1];
    return a.map((v, k) => v + (b[k] - v) * (t - i));
  };
  const onCheek = (s, u, v) => {
    const i = Math.floor(v);
    const a = along(rings[i], 12 + s * u),
      b = along(rings[i + 1], 12 + s * u);
    return a.map((x, k) => x + (b[k] - x) * (v - i) + (k === 2 ? 0.0007 : 0));
  };
  // Two short, tapered creases follow the skin instead of floating above
  // the nasolabial fold on a jaw opening or when the head turns.
  for (const s of [-1, 1]) {
    const aged = ((tone >>> 10) & 7) > 4;
    const line = aged ? 0.839 : 0.922;
    const ridge = onCheek(s, 3.8, 4.41);
    const lower = onCheek(s, 4.24, 3.71);
    const inner = onCheek(s, 3.68, 4.38);
    const top = onCheek(s, 2.52, 5.46);
    r.tri(top, ridge, inner, tint(skin, line), 17);
    r.tri(lower, inner, ridge, tint(skin, line + 0.026), 17);
    if (aged) {
      const crease = onCheek(s, 6.42, 7.44);
      r.tri(crease, onCheek(s, 8.52, 7.69), onCheek(s, 6.94, 7.592), tint(skin, 0.87), 17);
    }
  }
  if ((tone & 7) < 3) {
    for (const s of [-1, 1])
      for (let j = 0; j < 5; j++) {
        const noise = Math.imul(tone + 13 * j + s, 0x9e3779b1) >>> 0;
        const u = 3.2 + (noise & 255) * 0.016,
          v = 6.43 + ((noise >>> 8) & 255) * 0.0048;
        const q = 0.084 + ((noise >>> 16) & 63) * 0.0015;
        r.tri(
          onCheek(s, u - q, v),
          onCheek(s, u + q, v + 0.03),
          onCheek(s, u, v + 0.164),
          tint(skin, 0.758),
          17,
        );
      }
  } else if ((tone & 7) === 3) {
    const s = tone & 32 ? -1 : 1;
    for (let j = 0; j < 3; j++) {
      const u = 6.8 - j * 0.56,
        v = 7.79 - j * 0.689;
      r.quad(
        onCheek(s, u - 0.09, v),
        onCheek(s, u + 0.085, v),
        onCheek(s, u - 0.475, v - 0.689),
        onCheek(s, u - 0.65, v - 0.689),
        tint(skin, j === 1 ? 0.755 : 0.846),
        17,
      );
    }
  }
}

// Each ring passes from the centre of the face over the cheekbone to the
// temple and around the cranium. Eye sockets, brow and jaw share vertices.
export function skull(r, skin, shape, feminine, refine = false, speech = 0) {
  const { jaw, chin } = shape;
  const cheek = feminine ? 0.003 : 0;
  // Elevation, half width, nape, then frontal depths along the meridians.
  const contours = [
    [1.47, chin * 0.49, 0.017, 0.096, 0.095, 0.093, 0.09, 0.085, 0.076, 0.059],
    [1.479, chin * 0.87, -0.011, 0.115, 0.114, 0.111, 0.106, 0.097, 0.081, 0.057],
    [1.491, chin * 1.14, -0.038, 0.119, 0.118, 0.115, 0.108, 0.094, 0.071, 0.039],
    [1.506, jaw * 0.97, -0.055, 0.114, 0.113, 0.109, 0.102, 0.087, 0.064, 0.026],
    [1.522, jaw, -0.071, 0.117, 0.116, 0.111, 0.102, 0.086, 0.055, 0.012],
    [1.541, jaw * 0.48 + 0.046, -0.082, 0.119, 0.117, 0.111, 0.102, 0.086, 0.051, 0.005],
    [1.557, 0.09, -0.092, 0.12, 0.118, 0.114, 0.106, 0.09, 0.056, 0.002],
    [1.573, 0.094, -0.099, 0.122, 0.12, 0.116, 0.11 + cheek, 0.091 + cheek, 0.054, 0],
    [1.584, 0.095, -0.105, 0.121, 0.118, 0.112, 0.104, 0.088, 0.05, 0],
    [1.598, 0.093, -0.109, 0.12, 0.114, 0.105, 0.098, 0.082, 0.045, -0.002],
    [1.611, 0.094, -0.112, 0.123, 0.121, 0.116, 0.105, 0.086, 0.047, -0.002],
    [1.623, 0.095, -0.115, 0.123, 0.121, 0.116, 0.105, 0.086, 0.048, -0.003],
    [1.65, 0.094, -0.117, 0.119, 0.117, 0.111, 0.099, 0.078, 0.043, -0.004],
    [1.676, 0.087, -0.113, 0.108, 0.106, 0.099, 0.088, 0.067, 0.036, -0.006],
    [1.704, 0.069, -0.098, 0.081, 0.079, 0.073, 0.063, 0.047, 0.025, -0.009],
    [1.727, 0.041, -0.064, 0.039, 0.038, 0.034, 0.029, 0.02, 0.005, -0.012],
    [1.736, 0.011, -0.027, 0.001, 0, -0.001, -0.003, -0.006, -0.01, -0.014],
  ];
  const breadth = refine ? (((shape.pigment >>> 14) & 15) - 7.5) * 0.00052 : 0;
  const depth = refine ? (((shape.pigment >>> 22) & 7) - 3.5) * 0.0014 : 0;
  const rings = contours.map(([y, w, nape, ...z]) => {
    if (refine && y > 1.514 && y < 1.589) {
      const swell = Math.max(0, 1 - Math.abs(y - 1.566) / 0.044);
      w += breadth * swell;
      z[3] += depth * swell * 0.57;
      z[4] += depth * swell;
      z[5] += depth * swell * 0.69;
    }
    const row = [];
    for (let i = -6; i <= 6; i++) row.push([Math.sign(i) * meridians[Math.abs(i)] * w, y, z[Math.abs(i)]]);
    for (const [x, v] of back) row.push([x * w, y, z[6] + v * (nape - z[6])]);
    if (speech && y < 1.53) {
      const drop = Math.min(1, (1.53 - y) / 0.022) * speech;
      for (const p of row) p[1] -= drop * Math.max(0, 0.57 + p[2] * 3);
    }
    return refine ? roundRing(row) : row;
  });
  r.surface(rings, skin, 17, true);
  if (refine) complexion(r, skin, shape, rings);
  for (const ring of [rings[0], rings.at(-1)]) {
    const top = ring === rings.at(-1);
    const centre = [0, top ? 1.737 : 1.468 - speech * 0.738, top ? -0.014 : 0.056];
    for (let i = 0; i < ring.length; i++) r.tri(centre, ring[i], ring[(i + 1) % ring.length], skin, 17);
  }
}

// The lids wrap the cornea. Scale the iris and its reflection into the lash
// line on a blink so the vertex stream remains stable for skinned poses.
export function orbit(r, m, s, skin, hair, iris, glint, arch, feminine) {
  const engaged = m.refine && (m.warMode || m.action === 'attack' || m.action === 'cast');
  const amount = m.blink ? 0.035 : (1 - (m.eyelid ?? 0) * 0.96) * (engaged ? 0.771 : 1);
  const upper = [],
    lower = [],
    rim = [],
    fold = [],
    bag = [],
    lash = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8,
      swell = Math.sin(Math.PI * t),
      x = s * (0.016 + t * 0.038);
    const y = 1.5958 + 0.003 * t;
    const z = 0.115 - 0.017 * t + 0.009 * swell;
    const lid = y + 0.0064 * swell * amount;
    upper.push([x, lid, z]);
    lower.push([x, y - 0.0056 * swell * amount, z]);
    lash.push([x, lid + 0.0014 + 0.0007 * swell, z + 0.0004]);
    rim.push([x, lid + 0.0027 + 0.002 * swell, z + 0.001]);
    fold.push([x, 1.602 + 0.002 * t + 0.008 * swell, 0.116 - 0.018 * t + 0.01 * swell]);
    bag.push([x, 1.594 + 0.002 * t - 0.012 * swell, 0.114 - 0.016 * t + 0.002 * swell]);
  }
  const sheet = (rows, c, mat = 17) =>
    r.surface(s === 1 ? rows : rows.map((row) => row.slice().reverse()), c, mat);
  sheet([bag, lower], tint(skin, 0.976));
  sheet([lower, upper], 0xc8bcac, 0);
  sheet([upper, lash], tint(hair, 0.54), 0);
  sheet([lash, rim], tint(skin, 0.85));
  sheet([rim, fold], tint(skin, 0.96));
  const shift = (m.eyeShift ?? 0) * s;
  const irisPoint = (u, v) => [
    s * (0.034 + 0.0062 * (u + shift)),
    1.5973 + v * 0.00545 * amount,
    0.1171 - 0.00267 * (u + shift),
  ];
  const pupil = irisPoint(0, 0);
  pupil[2] += 0.0008;
  let a = irisPoint(1, 0),
    b = irisPoint(0.45, 0);
  for (let i = 1; i <= 10; i++) {
    const angle = (i * Math.PI) / 5,
      u = Math.cos(angle),
      v = Math.sin(angle);
    const outer = irisPoint(u, v),
      inner = irisPoint(u * 0.45, v * 0.52);
    r.quad(a, outer, inner, b, v < 0 ? tint(iris, 1.29) : iris, glint ? 1 : 0);
    r.tri(b, inner, pupil, 0x151111);
    a = outer;
    b = inner;
  }
  const highlight = (u, v) => {
    const p = irisPoint(u * s, v);
    p[2] += 0.001;
    return p;
  };
  r.tri(highlight(-0.49, 0.41), highlight(-0.04, 0.53), highlight(-0.28, 0.12), 0xfdf6e3, 1);
  const brow = [
    [s * 0.013, 1.612 + arch, 0.124],
    [s * 0.023, 1.614 + arch * 0.86, 0.122],
    [s * 0.037, 1.617 + arch * 0.57, 0.118],
    [s * 0.052, 1.618 + arch * 0.25, 0.109],
    [s * 0.068, 1.613, 0.095],
  ];
  const crest = brow.map(([x, y, z], i) => [
    x,
    y + (feminine ? 0.004 : 0.0058) * [0.47, 1, 1, 0.75, 0.09][i],
    z + 0.0006,
  ]);
  sheet([brow, crest], tint(hair, 0.77), 0);
  if (m.refine) {
    for (let i = 0; i < 4; i++) {
      const tip = crest[i + 1].slice();
      tip[1] += 0.0018;
      tip[2] += 0.0004;
      r.tri(brow[i], crest[i], tip, tint(hair, 0.94), 0);
    }
  }
}

export function auricle(r, s, skin, elven) {
  const tip = elven ? [s * 0.154, 1.66, -0.018] : [s * 0.109, 1.609, -0.014];
  r.sweep(
    [
      [[s * 0.09, 1.548, 0.007], 0],
      [[s * 0.096, 1.555, 0.004], 0.01, 0.011],
      [[s * 0.098, 1.574, 0], 0.017, 0.012],
      [[s * 0.102, 1.595, -0.005], 0.018, 0.012],
      [tip, 0],
    ],
    [0, 0, 1],
    skin,
    17,
    6,
  );
  r.sweep(
    [
      [[s * 0.096, 1.562, 0.017], 0],
      [[s * 0.102, 1.572, 0.017], 0.004],
      [[s * 0.105, 1.587, 0.015], 0.005],
      [[s * 0.098, 1.596, 0.009], 0],
    ],
    [1, 0, 0],
    tint(skin, 0.73),
    17,
    5,
  );
}
