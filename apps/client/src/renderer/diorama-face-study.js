import { headCover } from './diorama-hair-styles.js';
import { tint } from './diorama-craft.js';
import { fittedHead } from './diorama-head-mesh.js';
import { landmarks } from './head-data.js';

const horizontal = [1, 0, 0];
const vertical = [0, 1, 0];
const forward = [0, 0, 1];
const curve = (n, point) => Array.from({ length: n + 1 }, (_, i) => point(i / n));
const shift = (p, x, y, z) => [p[0] + x, p[1] + y, p[2] + z];
const mix = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
const lidTop = [22, 23, 24, 25, 26, 27, 0, 1, 2, 3, 4, 5, 6, 7];
const lidBase = [22, 21, 20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7];

// The rims are the actual mesh edges, including the two tear ducts. The
// coloured iris follows the curved opening even as the wearer blinks.
function eye(r, m, side, ring, shape, hair, demon, feminine) {
  const upper = lidTop.map((i) => ring[i]),
    lower = lidBase.map((i) => ring[i]);
  const ink = tint(hair, 0.42);
  const high = m.avatarLod === 3;
  // Keep the shaded sclera inside the portrait shader's stationary
  // pigment range (red 0.52–0.93), including the darkest corner.
  const white = demon ? 0xa95d38 : 0xd5c8b7;
  const middle = mix(upper[6], lower[7], 0.5);
  middle[2] += 0.001;
  for (let i = 0; i < ring.length; i++) {
    const shadow = Math.min(1, Math.max(0, (ring[i][1] - middle[1]) * 205));
    r.tri(ring[i], ring[(i + 1) % ring.length], middle, tint(white, 1 - 0.19 * shadow), 42);
  }
  // Trace a narrow lash line. It tapers to zero at the corners.
  const eyelash = upper.map((p, i) => {
    const u = i / (upper.length - 1);
    return shift(p, 0, (feminine ? 0.00135 : 0.001) * Math.sin(u * Math.PI), 0.00036);
  });
  r.surface([upper, eyelash], ink, 43);
  if (high)
    for (let i = 4; i < upper.length - 2; i++) {
      const height = (feminine ? 0.0016 : 0.001) * Math.sin(i * 0.22);
      r.tri(upper[i], eyelash[i + 1], shift(eyelash[i], side * 0.0012, height, 0.00025), ink, 43);
    }
  const onLid = (row, x) => {
    for (let i = 1; i < row.length; i++) {
      if (row[i][0] * side >= x) {
        const left = row[i - 1][0] * side;
        return mix(row[i - 1], row[i], (x - left) / Math.max(0.00001, row[i][0] * side - left));
      }
    }
    return row.at(-1);
  };
  // Both irises track the same point in head space. Clip them at the
  // actual lid boundaries instead of squashing the pupil during a blink.
  const radius = 0.0068;
  const cx = side * middle[0] - 0.00035 + Math.max(-0.4, Math.min(0.4, m.eyeShift ?? 0)) * side * radius;
  const cy = middle[1] + 0.00065 + Math.max(-0.25, Math.min(0.25, m.eyeRise ?? 0)) * radius;
  const disk = (u, v) => {
    const x = cx + u * radius;
    const a = onLid(lower, x),
      b = onLid(upper, x);
    const p = mix(a, b, 0.5);
    const y = cy + radius * v;
    const h = Math.min(Math.max(a[1], b[1]), Math.max(Math.min(a[1], b[1]), y));
    return [side * x, h, p[2] + 0.00142 + 0.0006 * (1 - u * u - v * v)];
  };
  const n = high ? 28 : m.avatarLod === 2 ? 18 : 11;
  const iris = demon ? 0xe29233 : shape.iris;
  const core = disk(0, 0);
  const edge = (angle, k) => disk(Math.cos(angle) * k, Math.sin(angle) * k);
  let a = edge(0, 1),
    b = edge(0, 0.86),
    c = edge(0, demon ? 0.28 : 0.46);
  for (let i = 1; i <= n; i++) {
    const t = (i * Math.PI * 2) / n;
    const d = edge(t, 1),
      e = edge(t, 0.86),
      f = disk(Math.cos(t) * (demon ? 0.28 : 0.46), Math.sin(t) * (demon ? 0.74 : 0.46));
    r.quad(a, b, e, d, tint(iris, 0.37), 42);
    r.quad(b, c, f, e, tint(iris, 1 - 0.34 * Math.sin(t) + 0.085 * Math.sin(13 * t)), 42);
    r.tri(c, core, f, 0x0e0b0b, 42);
    a = d;
    b = e;
    c = f;
  }
  // The highlight vanishes under the upper lid. Projecting it onto the
  // rim when the eye closes produces a one-pixel flash during a blink.
  const gleam = (u, v) => {
    const p = disk(u * side, v);
    const covered = cy + radius * v - p[1];
    return shift(p, 0, 0, 0.00063 - Math.min(0.004, Math.max(0, covered) * 2));
  };
  r.quad(gleam(-0.45, 0.21), gleam(-0.17, 0.23), gleam(-0.19, 0.47), gleam(-0.44, 0.45), 0xfff9df, 42);
}

function eyebrow(r, side, row, hair, feminine, high) {
  const weights = [0.07, 0.64, 1, 0.93, 0.75, 0.52, 0.39, 0];
  const arch = [0.0018, -0.003, -0.002, 0, 0.0027, 0.004, 0.004, 0.0018];
  // Use the same strand coordinates as the hair. The comb runs outwards
  // from the bridge and narrows to a point at the temple.
  const band = (k) =>
    row.map((p, i) => {
      const offset = k * weights[i] * (feminine ? 0.00215 : 0.00305);
      return [...shift(p, 0, arch[i] + offset, k ? 0.00074 : 0.00095), offset, p[0] * side];
    });
  const bottom = band(-1),
    centre = band(0),
    top = band(1);
  r.surface([bottom, centre, top], tint(hair, 0.68), 41);
  if (!high) return;
  for (let i = 1; i < centre.length - 1; i++) {
    for (let j = 0; j < 5; j++) {
      const t = j / 5;
      const a = mix(bottom[i - 1], bottom[i], t);
      const b = mix(bottom[i - 1], bottom[i], t + 0.24);
      const c = mix(top[i - 1], top[i], t);
      r.tri(
        a,
        b,
        shift(c, side * 0.0025, 0.0011 * Math.sin(13 * i + 2 * j), 0.00045),
        tint(hair, 0.69 + 0.16 * Math.cos(63 * i + 5 * j)),
        41,
      );
    }
  }
}

function crown(r, s, color, skin, level, feminine, covered, jaw) {
  const n = level === 3 ? 15 : level === 2 ? 10 : 6;
  const length = feminine ? 0.8 : 1;
  const point = (t) => [
    s * (0.057 + 0.086 * Math.sin(Math.PI * t * 0.83)),
    1.647 + length * t * (0.136 + 0.069 * t),
    0.015 - 0.18 * t * t - 0.057 * Math.sin(t * Math.PI),
  ];
  if (covered === 'none') {
    const count = level === 3 ? 40 : level === 2 ? 20 : 9;
    const rows = curve(count, (t) => {
      const w = 0.042 * (1 - t) ** 0.81 * (1 + 0.072 * Math.sin(t * 54));
      return [point(t), w, w * 1.28];
    });
    r.sweep(rows, forward, color, 17, n);
  }
  r.sweep(
    [
      [[0.005 * s, 1.608, 0.123], 0],
      [[0.027 * s, 1.621, 0.116], 0.009, 0.008],
      [[0.071 * s, 1.642, 0.065], 0.015, 0.009],
      [[0.095 * s, 1.658, 0.02], 0],
    ],
    vertical,
    skin,
    17,
    n,
  );
  r.sweep(
    [
      [[0.03 * s, 1.556, 0.11], 0],
      [[0.075 * s, 1.568, 0.083], 0.011, 0.008],
      [[0.099 * s, 1.585, 0.049], 0.006],
      [[0.119 * s, 1.598, 0.006], 0],
    ],
    vertical,
    tint(skin, 0.945),
    17,
    n,
  );
  if (covered === 'closed') return;
  r.sweep(
    [
      [[0.061 * s, 1.539, 0.079], 0.009],
      [[0.056 * s, 1.528, 0.096], 0.007],
      [[0.046 * s, 1.51, 0.114], 0],
    ],
    horizontal,
    tint(jaw, 0.95),
    17,
    n,
  );
}

export function faceStudy(r, m, shape, skin, hair, elf, demon, feminine, speech) {
  const mesh = fittedHead(m, shape, skin, elf, demon, feminine, speech);
  for (const s of [-1, 1]) {
    const points = s < 0 ? mesh.opposite : mesh.points;
    r.skinPatch(points, mesh.indices, mesh.materials, s);
    const edge = (row) =>
      row.map((id) => {
        const p = points[id];
        return [p[0] * s, p[1], p[2]];
      });
    const mouth = edge(landmarks.mouth);
    const inside = shift(mix(mouth[0], mouth.at(-1), 0.5), 0, 0, -0.006);
    for (let i = 1; i < mouth.length; i++) r.tri(mouth[i - 1], mouth[i], inside, tint(skin, 0.42), 17);
    const neck = edge(landmarks.neck);
    for (let i = 1; i < neck.length; i++) r.tri(neck[i - 1], neck[i], [0, 1.473, 0], skin, 17);
    eye(r, m, s, edge(landmarks.lid), shape, hair, demon, feminine);
    eyebrow(r, s, edge(landmarks.brow), hair, feminine, m.avatarLod === 3);
    if (demon)
      crown(
        r,
        s,
        m.gear?.[11]?.color ?? 0x9e886e,
        skin,
        m.avatarLod,
        feminine,
        headCover(m.gear?.[6]),
        m.gear?.[16]?.color ?? 0x9e886e,
      );
  }
}
