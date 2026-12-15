import { tint } from './diorama-craft.js';

const brass = 0xb48d4c,
  trim = 0xceb581,
  hide = 0x553723;
const shift = (p, x, y, z) => [p[0] + x, p[1] + y, p[2] + z];
const archeryIds = new Set([
  0x13b1, 0x13b2, 0xf4f, 0xf50, 0x13fc, 0x13fd, 0x26c2, 0x26cc, 0x26c3, 0x26cd, 0x2d1e, 0x2d2a, 0x2d1f,
  0x2d2b,
]);
export function archeryItem(item) {
  return !!item && (archeryIds.has(item.id ?? item.itemId) || /bow|yumi/.test(item.name ?? ''));
}
export function armament(eq) {
  const a = eq[1],
    b = eq[2];
  if (archeryItem(a) || archeryItem(b)) return 'archery';
  if (/staff|crook|wand/.test((a ?? b)?.name)) return 'staff';
  if (/book|tome/.test((a ?? b)?.name)) return 'book';
  return a || b ? 'armed' : 'unarmed';
}

// Each hem moves by a progressively larger amount, while the top row
// remains pinned to the two shoulder clasps. Movement also lifts the hem
// so it trails the legs instead of cutting through the boots or saddle.
export function mantle(r, m, pose, c, stone) {
  const { tri, quad, link } = r;
  const mat = stone ? 4 : 15;
  const speed = Math.min(1, Math.abs(pose.step) * 3.215);
  const crest = pose.step * 0.33 + pose.wave * 0.037;
  const bands = 4,
    pleats = 8;
  let previous;
  for (let j = 0; j <= bands; j++) {
    const t = j / bands;
    const row = [];
    for (let i = 0; i <= pleats; i++) {
      const u = (i / pleats) * 2 - 1;
      const edge = Math.abs(u),
        fold = i % 2 ? 0.041 : -0.014;
      const lift = speed * t * t * 0.146 + (m.mounted ? 0.172 * t : 0);
      row.push([
        u * (0.214 + t * 0.154) + crest * t * t,
        1.396 - t * 1.145 + t * edge * 0.108 + lift + t * t * 0.037 * Math.sin(u * 6 + pose.wave),
        -0.113 -
          0.231 * t -
          0.128 * (1 - edge) * (1 - t) -
          fold * t -
          0.275 * t * t * speed -
          (m.mounted ? t * 0.572 : 0) +
          t * t * 0.027 * Math.cos(pose.wave + u * 5),
      ]);
      if (!previous || !i) continue;
      quad(previous[i - 1], previous[i], row[i], row[i - 1], tint(c, i % 2 ? 0.804 : 1.04), mat);
      if (j === bands) {
        const a = row[i - 1],
          b = row[i];
        quad(a, b, shift(b, 0, -0.021, -0.006), shift(a, 0, -0.021, -0.006), stone ? c : brass, mat);
      }
    }
    previous = row;
  }
  for (const s of [-1, 1]) {
    const p = [s * 0.147, 1.346, 0.119];
    tri([s * 0.206, 1.371, -0.16], [s * 0.084, 1.424, -0.032], p, c, mat);
    link([s * 0.218, 1.392, -0.096], p, 0.041, 0.039, c, mat, 6);
    if (!stone) link(p, shift(p, 0, 0.009, 0.031), 0.041, 0.02, brass, 16, 6);
  }
}

// A faceted front panel over the chest, with overlapping lames around
// the waist. Extend adjoining facets slightly to mask seams during turns.
export function cuirass(r, base, metal, m) {
  const { quad, tri, taper, link } = r;
  if (metal) {
    for (const s of [-1, 1]) {
      const a = [0, 1.374, 0.129],
        b = [s * 0.172, 1.34, 0.116],
        c = [s * 0.19, 1.212, 0.096],
        d = [0, 1.218, 0.211],
        e = [0, 1.092, 0.172],
        f = [s * 0.137, 1.121, 0.126];
      quad(a, b, c, d, tint(base, 1.148), 16);
      quad(d, c, f, e, tint(base, 0.928), 16);
      tri(a, [s * 0.033, 1.267, 0.201], d, brass, 16);
      link(a, b, 0.011, 0.008, brass, 16, 4);
      link(d, f, 0.009, 0.008, brass, 16, 4);
    }
    for (let j = 0; j < 3; j++) {
      const w = 0.199 - j * 0.006;
      taper(
        0,
        0.962 + j * 0.054,
        0,
        w,
        0.167,
        w - 0.006,
        0.161,
        0.06,
        tint(base, 0.859 + j * 0.071),
        16,
        8,
        0,
        0,
        0,
      );
    }
    if (!m.mounted)
      for (const s of [-1, 1]) {
        const p = [s * 0.066, 0.891, 0.162],
          q = [s * 0.181, 0.891, 0.094];
        quad(p, q, [s * 0.223, 0.687, 0.164], [s * 0.092, 0.719, 0.174], base, 16);
        link(p, q, 0.012, 0.014, trim, 16, 4);
      }
  } else {
    for (let i = 0; i < 5; i++) {
      const y = 1.316 - i * 0.048;
      link([-0.031, y, 0.147], [0.031, y - 0.031, 0.147], 0.006, 0.005, trim, 0, 3);
      link([0.031, y, 0.152], [-0.031, y - 0.031, 0.152], 0.006, 0.005, hide, 0, 3);
    }
  }
}
export function coiffure(r, hair, color, pose) {
  const { link, oval, tri } = r;
  const id = hair.id;
  const tie = /pony|braid|tail/.test(hair.name) || [0x203d, 0x2049].includes(id);
  const knot = /bun|topknot/.test(hair.name) || id === 0x204a;
  const crest = /mohawk/.test(hair.name) || id === 0x2044;
  if (crest) {
    for (let j = 0; j < 9; j++) {
      const a = j * 0.313;
      const p = [0, 1.614 + Math.sin(a) * 0.1, 0.107 * Math.cos(a)];
      link(
        p,
        [0, 1.62 + Math.sin(a) * 0.203, 0.179 * Math.cos(a) - 0.031],
        0.031,
        0,
        tint(color, 0.844 + 0.147 * (j % 3)),
        0,
        5,
      );
    }
    return true;
  }
  if (!tie && !knot) return false;
  oval(0, 1.675, -0.029, 0.11, 0.08, 0.134, color, 0, 7);
  for (const s of [-1, 1]) {
    tri([0, 1.713, 0.093], [s * 0.111, 1.643, 0.017], [s * 0.093, 1.53, 0.014], color);
    tri([s * 0.105, 1.657, 0.043], [s * 0.093, 1.542, -0.033], [0, 1.635, -0.162], tint(color, 0.814));
  }
  const p = [0, 1.697, -0.142];
  if (knot) {
    oval(0, 1.752, -0.111, 0.072, 0.077, 0.064, color, 0, 6);
    link([-0.097, 1.698, -0.119], [0.089, 1.774, -0.12], 0.009, 0.006, brass, 16, 4);
    return true;
  }
  const q = [0, 1.597, -0.179];
  link(p, q, 0.049, 0.043, tint(color, 1.145), 0, 6);
  link([0, 1.659, -0.161], [0, 1.639, -0.169], 0.051, 0.051, brass, 16, 5);
  for (let i = -1; i <= 1; i++) {
    const a = [0.027 * i + 0.047 * pose.step, 1.435, -0.211];
    link(q, a, 0.026, 0.021, tint(color, 1 + i * 0.154), 0, 5);
    link(
      a,
      [0.039 * i + pose.step * 0.211, 1.267, -0.23 - Math.abs(pose.step) * 0.31],
      0.021,
      0.001,
      color,
      0,
      5,
    );
  }
  return true;
}
// Shared silhouette on the world actor and first-person gesture.
// A luminous crescent marks the release frame, purely a visual cue.
export function moonArc(r, grip, scale, tension, c, hand = null) {
  const { link, tri } = r;
  const n = 6;
  const at = (x, y, z) => shift(grip, x * scale, y * scale, z * scale);
  const glint = 0xf2da9b,
    wood = c ?? 0x693e23;
  for (const s of [-1, 1]) {
    let q = grip;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const v = at(s * 0.076 * t, s * t * (0.583 - 0.039 * tension), 0.11 * Math.sin(t * 3.89) - 0.109 * t);
      link(
        q,
        v,
        0.022,
        0.021 - i * 0.0021,
        i === 1 || i === 5 ? brass : wood,
        i === 1 || i === 5 ? 16 : 3,
        5,
      );
      if (i === 2 || i === 5)
        tri(q, v, shift(v, s * 0.036 * scale, -s * 0.048 * scale, 0.04 * scale), trim, 16);
      q = v;
    }
    const knot = hand ?? at(0.029, -0.021, -0.205 - 0.256 * tension);
    link(q, knot, 0.004, 0.004, glint, 0, 3);
  }
  if (tension > 0.35) link(hand ?? at(0.015, 0, -0.246), at(0.026, 0.01, 0.29), 0.006, 0.007, glint, 18, 4);
}
export function roundel(r, p, c) {
  const { tri, link } = r;
  const center = shift(p, -0.04, 0.04, 0.098);
  const at = (i, t) =>
    shift(
      center,
      Math.sin((i * Math.PI) / 6) * 0.256 * t,
      Math.cos((i * Math.PI) / 6) * 0.282 * t,
      0.041 * (1 - t),
    );
  for (let i = 0; i < 12; i++) {
    const a = at(i, 1),
      b = at(i + 1, 1);
    tri(at(0, 0), a, b, i % 2 ? c : tint(c, 0.87), 16);
    link(a, b, 0.012, 0.012, brass, 16, 3);
    if (i % 3 === 0) tri(at(i, 0.214), at(i + 0.389, 0.934), at(i + 0.682, 0.203), brass, 16);
  }
  link(at(0, 0), shift(at(0, 0), 0, 0, 0.041), 0.069, 0.046, trim, 16, 7);
}
export function tome(r, p, c) {
  const { block, link } = r;
  const [x, y, z] = p;
  block(x, y, z, 0.158, 0.205, 0.059, ivoryColor, 15);
  for (const s of [-1, 1]) block(x, y, z + s * 0.034, 0.169, 0.217, 0.015, c ?? 0x5e3131, 15);
  link([x, y + 0.05, z + 0.042], [x, y + 0.148, z + 0.042], 0.017, 0.017, brass, 16, 4);
  link([x - 0.043, y + 0.09, z + 0.042], [x + 0.043, y + 0.09, z + 0.042], 0.012, 0.012, brass, 16, 4);
}
const ivoryColor = 0xd7c391;
