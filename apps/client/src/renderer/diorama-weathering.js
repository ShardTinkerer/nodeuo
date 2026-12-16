import { noise } from './diorama-ground.js';

// The palette comes from the actual land around each foundation, even
// on a custom facet. Do not select architecture by a shard or town name.
const salt = 0x93806a,
  chalk = 0xd9c69d,
  shale = 0x84959f,
  fen = 0x69785a;
function glaze(a, b, s) {
  const c = (n) => Math.round(((a >>> n) & 255) * (1 - s) + ((b >>> n) & 255) * s) << n;
  return c(16) | c(8) | c(0);
}
export function localStone(model) {
  const ground = new Map();
  const cover = new Map();
  const roof = (t) => {
    if (!(t.flags & 0x10000000) && !/roof|shingles|thatch|floor|paver|plank/.test(t.name)) return;
    const key = t.x * 128 + t.z;
    cover.set(key, Math.max(cover.get(key) ?? -Infinity, t.y));
  };
  for (const t of model.objects) roof(t);
  for (const h of model.houses) for (const t of h.tiles ?? []) roof(t);
  for (const t of model.ground) {
    if (!t.known) continue;
    const colour =
      t.flags & 0x80 || /water|sea|river/.test(t.name)
        ? salt
        : /snow|ice/.test(t.name)
          ? shale
          : /sand|beach/.test(t.name)
            ? chalk
            : /forest|marsh|swamp|jungle|bog/.test(t.name)
              ? fen
              : 0;
    if (colour) ground.set(t.x * 128 + t.z, colour);
  }
  return (t, colour, along) => {
    const x = t.x + (model.ox ?? 0),
      z = t.z + (model.oz ?? 0),
      seed = noise(x, z);
    const hue =
      ground.get(t.x * 128 + t.z) ||
      ground.get((t.x + 3) * 128 + t.z) ||
      ground.get((t.x - 3) * 128 + t.z) ||
      ground.get(t.x * 128 + t.z - 3) ||
      ground.get(t.x * 128 + t.z + 3);
    const key = t.x * 128 + t.z,
      normal = along ? 1 : 128;
    const left = cover.get(key - normal) > t.y + 0.69;
    const right = cover.get(key + normal) > t.y + 0.69;
    const outside = left && right ? 0 : left ? 1 : right ? -1 : seed < 0.12 ? 1 : -1;
    return {
      seed,
      outside,
      coastal: hue === salt,
      growth: hue === fen ? 0.49 : hue === salt ? 0.27 : hue ? 0.03 : 0.125,
      tone: hue ? glaze(colour, hue, 0.21) : colour,
    };
  };
}

// A bevel and a recessed joint between hand-cut stones at the foot of
// an existing wall. Do not extend beyond its span or into a doorway.
export function plinth(g, t, point, skin, material, foundation = false) {
  const { seed, coastal, growth, tone } = skin;
  if (t.x * t.x + t.z * t.z > 196 || g.remaining < 50000) return;
  const h = foundation ? 0.43 : 0.235;
  const seam = 0.22 * (seed - 0.5),
    split = [-0.5, seam, 0.5];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 2; i++) {
      const left = split[i] + 0.007,
        right = split[i + 1] - 0.007;
      const front = side * (0.21 + 0.015 * Math.cos(seed * 13 + i));
      const a = point(left, 0.016, front),
        b = point(right, 0.016, front);
      const c = point(right - 0.012, h - 0.043, front),
        d = point(left + 0.012, h - 0.043, front);
      const rim = side * (foundation ? 0.166 : 0.179);
      const colour = coastal ? glaze(tone, 0x829497, 0.19) : tone;
      g.quad(a, b, c, d, colour, 0.79 + 0.09 * Math.sin(seed * 17 + i), material);
      g.quad(c, d, point(left + 0.024, h, rim), point(right - 0.024, h, rim), colour, 1.08, material);
      g.quad(a, d, point(left, h - 0.04, rim), point(left, 0, rim), colour, 0.64, material);
      g.quad(b, c, point(right, h - 0.04, rim), point(right, 0, rim), colour, 0.64, material);
    }
    const phase = (seed + (side === 1 ? 0.4 : 0)) % 1;
    if (phase >= growth || foundation || skin.outside !== side) continue;
    const depth = (v) => side * (v < h ? 0.239 : 0.157);
    const curve = (v) => 0.14 * Math.sin(v * 6 + phase * 23) + 0.09;
    const total = 0.48 + phase * 1.63;
    // The stems and leaves hug the stone rather than billboarding.
    for (let i = 0; i < 8; i++) {
      const lo = (total * i) / 8,
        hi = (total * (i + 1)) / 8,
        u = curve(lo),
        v = curve(hi);
      const stem = (a, b) => point(a, b, depth(b));
      g.quad(
        stem(u - 0.008, lo),
        stem(u + 0.008, lo),
        stem(v + 0.008, hi),
        stem(v - 0.008, hi),
        0x6d682d,
        0.83,
        20,
      );
      const dx = i % 2 ? 0.09 : -0.095;
      const centre = point(v + dx * 0.53, hi - 0.04, depth(hi) + side * 0.03);
      for (const s of [-1, 1])
        g.face(
          stem(v, hi),
          point(v + dx * 0.56, hi - 0.035 + s * 0.053, depth(hi) + side * 0.014),
          centre,
          s > 0 ? 0x72803c : 0x44572b,
          0.98,
          10,
        );
      g.face(
        stem(v, hi),
        centre,
        point(v + dx * 1.27, hi - 0.064, depth(hi) + side * 0.007),
        0x5b692d,
        0.93,
        10,
      );
    }
  }
}

export function eave(g, a, b) {
  if (g.remaining < 56000 || a[0] * a[0] + a[2] * a[2] > 166) return;
  const dx = b[0] - a[0],
    dz = b[2] - a[2],
    dy = b[1] - a[1];
  const distance = Math.hypot(dx, dz);
  if (distance < 0.45) return;
  const p = (u, v, w) => [
    a[0] + dx * u - (dz * w) / distance,
    a[1] + dy * u + v,
    a[2] + dz * u + (dx * w) / distance,
  ];
  // Visible end grain and triangular knee braces beneath the bargeboard.
  const base = 0x69452c;
  for (const offset of [0.21, 0.79]) {
    const left = offset - 0.042 / distance,
      right = offset + 0.042 / distance;
    g.quad(
      p(left, -0.169, 0.017),
      p(right, -0.169, 0.017),
      p(right, -0.285, -0.091),
      p(left, -0.285, -0.091),
      base,
      1.12,
      3,
    );
    for (const x of [left, right])
      g.face(p(x, -0.169, 0.017), p(x, -0.285, -0.091), p(x, -0.135, -0.408), base, 0.71, 3);
    g.quad(
      p(left, -0.285, -0.091),
      p(right, -0.285, -0.091),
      p(right, -0.135, -0.408),
      p(left, -0.135, -0.408),
      base,
      0.87,
      3,
    );
  }
}

export function ridgeCaps(g, a, b, col) {
  if (g.remaining < 56000 || a[0] * a[0] + a[2] * a[2] > 169) return;
  const dx = b[0] - a[0],
    dz = b[2] - a[2],
    len = Math.hypot(dx, dz);
  if (len < 0.2) return;
  const units = Math.ceil(len * 3);
  for (let i = 0; i < units; i++) {
    const cap = (u, v) => {
      const phi = (v * Math.PI) / 6,
        radius = 0.123 + 0.008 * u;
      const along = (i + u) / units;
      const side = Math.cos(phi) * radius;
      return [
        a[0] + dx * along - (dz * side) / len,
        a[1] + 0.045 + Math.sin(phi) * radius,
        a[2] + dz * along + (dx * side) / len,
      ];
    };
    for (let k = 0; k < 6; k++) {
      const p = cap(1, k),
        q = cap(1, k + 1);
      // The cylindrical clay cap uses a single smooth fired surface.
      // Repeating the shingle pattern across a half pipe looks tiled.
      g.quad(cap(0, k), p, q, cap(0, k + 1), col, 0.89 + 0.12 * Math.sin(k * 0.7), 5);
      if (i === units - 1) g.face(p, q, [b[0], b[1] + 0.03, b[2]], col, 0.78, 5);
    }
  }
}
