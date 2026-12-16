// A handful of optional addon graphics carry an empty TileData label.
// Resolve these only with an explicit local catalogue and the matching
// static record. A foreign shard's blank graphic is never a style hint.
import { anatomy } from './diorama-anatomy.js';
import { rig, tint } from './diorama-craft.js';
import { localCollection } from './diorama-collection-ids.js';
import { localDistrict } from './diorama-district-ids.js';

const addons = new Map([
  [0x2a5d, ['portrait', 0]],
  [0x2a65, ['portrait', 0]],
  [0x2a69, ['portrait', 0]],
  [0x2a58, ['throne', 1]],
  [0x2a7b, ['mirror', 0]],
  [0x2ac0, ['well', 20, 0x1200040]],
  [0x2a71, ['pixie', 0]],
  [0x2a73, ['pixie', 0]],
  [0x2a75, ['pixie', 0]],
  [0x2a77, ['pixie', 0]],
  [0x2a79, ['pixie', 0]],
  [0x2a9b, ['altar', 20, 0x200040]],
  [0x207a, ['gate', 5, 0x200040]],
  [0x3b0f, ['island', 1, 0, 1, 30]],
  [0x3d8e, ['net', 15]],
  [0x3d86, ['silver', 15, 0x40]],
  [0x3daa, ['gold', 15, 0x40]],
  [0x3d98, ['sconce', 10, 0x1804004, 255, 0, 1]],
]);
export function localExhibit(id, meta) {
  const match = addons.get(id);
  if (!match) return localCollection(id, meta) ?? localDistrict(id, meta);
  if (meta?.name !== '' || meta.animId !== 0 || meta.flagsHi !== 0) return null;
  const [type, height, flags = 0, weight = 255, light = 0, layer = 0] = match;
  return meta.height === height &&
    meta.flags === flags &&
    meta.weight === weight &&
    meta.lightIndex === light &&
    meta.layer === layer
    ? type
    : null;
}

const graphicNames = new Map([
  [0xf3f, ['arrow', 'longCase']],
  [0x1bfb, ['crossbow bolt', 'shortCase']],
  [0x14fc, ['lockpick%s%', 'purse']],
  [0x4004, ['itsatrap east', 'kit']],
  [0x125e, ['guillotine', 'relic']],
  [0x9f74, ['serpent_jaw_east', 'jaw']],
  [0x9d2e, ['archer south', 'bronze']],
  [0x9b7, ['cooked bird%s%', 'supper']],
]);
const oak = 0x875337,
  dark = 0x452a24,
  iron = 0x494447,
  brass = 0xb48c50,
  light = 0xf2cf82;
const ivory = 0xd4c59f,
  slate = 0x656467,
  marble = 0x969493,
  water = 0x498693,
  teal = 0x4e7567;
const sides = [-1, 1];
const pixies = [0x629958, 0xe37830, 0x438ed2, 0xaec844, 0xe2dfbd];

function jewel({ tri }, x, y, z, rx, ry, c) {
  for (const s of sides) {
    const p = [x + rx * s, y, z],
      q = [x, y, z + rx * 0.49];
    tri([x, y + ry, z], p, q, s === 1 ? tint(c, 1.4) : c, 31);
    tri([x, y - ry, z], p, q, tint(c, s === 1 ? 0.83 : 0.62), 31);
  }
}

// Inventory bundles keep the packet's quantity while limiting the actual
// mesh to three closed cases. Their end colours remain visible in a pile.
function parcel(r, o, k, near) {
  const { link, block, tri } = r;
  const long = k === 'longCase';
  const w = long ? 0.309 : 0.201;
  const c = o.color ?? (long ? 0x9a543b : 0x39435e);
  const count = near ? (o.amount > 5 ? 3 : o.amount > 1 ? 2 : 1) : 1;
  for (let i = 0; i < count; i++) {
    const z = (i - (count - 1) * 0.5) * 0.103;
    const at = (x) => [x, 0.058, z];
    link(at(-w), at(w), 0.053, 0.049, c, 15, near ? 8 : 5);
    for (const s of sides) {
      link(at(s * w), at(s * (w + 0.013)), 0.054, 0.013, brass, 16, near ? 7 : 4);
      if (near) link(at(s * w * 0.41), at(s * w * 0.41 + 0.027), 0.055, 0.057, ivory, 15, 6);
    }
  }
  if (!near) return;
  block(0, 0.087, 0, 0.059, 0.026, 0.11 * count, dark, 15);
  for (const s of sides) tri([0.038, 0.117, 0], [0, 0.116, 0.035 * s], [-0.037, 0.117, 0], light, 16);
}

function casework(r, o, k, near) {
  const { block, link, taper, oval } = r;
  if (k === 'purse') {
    oval(0, 0.058, 0, 0.186, 0.053, 0.112, o.color ?? oak, 15, near ? 9 : 5);
    block(0, 0.092, 0, 0.071, 0.021, 0.192, dark, 15);
    if (near) {
      taper(0, 0.112, 0.045, 0.029, 0.029, 0.025, 0.025, 0.009, brass, 16, 7);
      for (const s of sides)
        link([s * 0.082, 0.05, 0.09], [s * 0.149, 0.042, 0.129], 0.014, 0.008, brass, 16);
    }
  } else if (k === 'kit') {
    taper(0, 0.005, 0, 0.216, 0.175, 0.204, 0.164, 0.125, o.color ?? 0x535e35, 15, 4);
    taper(0, 0.13, 0, 0.21, 0.175, 0.189, 0.155, 0.039, oak, 3, 4);
    for (const s of sides) block(s * 0.136, 0.019, 0, 0.051, 0.161, 0.353, dark, 15);
    if (near) {
      block(0, 0.106, 0.179, 0.091, 0.063, 0.027, brass, 16);
      for (const s of sides) link([s * 0.061, 0.171, 0], [0, 0.218, 0], 0.014, 0.014, brass, 16);
    }
  } else if (k === 'supper') {
    taper(0, 0.006, 0, 0.238, 0.163, 0.291, 0.21, 0.046, ivory, 13, 7);
    oval(0, 0.111, 0, 0.147, 0.087, 0.097, 0x99512f, 15, 5);
  } else {
    // Fossil on a small verdigris plinth.
    taper(0, 0.006, 0, 0.214, 0.197, 0.203, 0.187, 0.034, teal, 16, near ? 10 : 5);
    for (const s of sides) {
      link([0, 0.084, 0.088], [s * 0.141, 0.081, 0.024], 0.042, 0.036, ivory, 0, 6);
      link([s * 0.141, 0.081, 0.024], [s * 0.112, 0.104, -0.112], 0.036, 0.017, ivory, 0, 6);
      if (near)
        for (let i = 0; i < 5; i++) {
          const x = s * (0.039 + 0.021 * i),
            z = 0.077 - 0.014 * i;
          link([x, 0.113, z], [x, 0.163 - (i % 3) * 0.018, z - 0.021], 0.012, 0, light, 0, 5);
        }
    }
  }
}

function frame(r, o, k, near) {
  const { block, quad, tri, oval, link } = r;
  const mirror = k === 'mirror',
    fairy = k === 'pixie';
  const c =
    o.color ??
    (fairy
      ? pixies[(o.id - 0x2a71) / 2]
      : mirror
        ? 0x73999c
        : o.id === 0x2a5d
          ? 0x874141
          : o.id === 0x2a65
            ? teal
            : 0x484062);
  const w = fairy ? 0.278 : mirror ? 0.315 : 0.365;
  const h = fairy ? 0.369 : mirror ? 0.591 : 0.468;
  const panel = mirror ? c : tint(c, 0.423);
  block(0, 0.008, -0.297, w * 2, h * 2, 0.061, dark, 3);
  quad(
    [-w, 0.013, -0.263],
    [w, 0.013, -0.263],
    [w, 2 * h, -0.263],
    [-w, 2 * h, -0.263],
    panel,
    mirror ? 31 : 15,
  );
  for (const s of sides) {
    block(s * w, 0, -0.271, 0.044, 2 * h, 0.087, brass, 16);
    block(0, h + s * (h - 0.023), -0.27, w * 2, 0.044, 0.086, brass, 16);
    if (near) {
      link(
        [s * (w - 0.032), 0.042, -0.24],
        [s * (w - 0.032), 2 * h - 0.043, -0.24],
        0.009,
        0.009,
        light,
        16,
        4,
      );
      jewel(r, s * (w - 0.023), 2 * h - 0.03, -0.208, 0.026, 0.032, c);
    }
  }
  if (fairy) {
    const angle = (o.id - 0x2a75) * 0.014;
    for (const s of sides) {
      const root = [0, h + 0.031, -0.166],
        tip = [s * 0.204, h + 0.257 + angle, -0.177],
        edge = [s * 0.191, h + 0.011, -0.122];
      tri(root, tip, edge, c, 31);
      tri(root, edge, [s * 0.135, h - 0.137 - angle, -0.151], tint(c, 0.77), 31);
      if (!near) continue;
      link(root, tip, 0.009, 0.003, light, 16, 4);
      link(root, [s * 0.146, h - 0.023, -0.087], 0.013, 0.006, ivory, 0, 4);
      link([0, h - 0.099, -0.136], [s * 0.031, h - 0.22 + angle * s, -0.169], 0.016, 0.007, ivory, 0, 5);
    }
    jewel(r, 0, h, -0.14, 0.052, 0.119, c);
    if (near) oval(0, h + 0.137, -0.139, 0.041, 0.049, 0.036, ivory, 13, 6);
    return;
  }
  if (mirror) {
    for (const s of sides) {
      tri([s * 0.23, 0.064, -0.26], [s * 0.23, 1.12, -0.26], [0, h, -0.231], tint(c, 1.11 + s * 0.219), 31);
      if (near) link([s * w, 2 * h, -0.269], [0, 2 * h + 0.137, -0.26], 0.027, 0.033, brass, 16);
    }
    if (near) jewel(r, 0, 2 * h + 0.116, -0.214, 0.041, 0.073, 0x74beb0);
    return;
  }
  // Three painted silhouettes: moonlit keep, masked patron, hooded shade.
  if (o.id === 0x2a65) {
    jewel(r, -0.144, 0.721, -0.25, 0.067, 0.076, light);
    for (let i = -1; i <= 1; i++) {
      const x = i * 0.157,
        y = i ? 0.389 : 0.588;
      quad(
        [x - 0.066, 0.106, -0.25],
        [x + 0.066, 0.106, -0.25],
        [x + 0.066, y, -0.25],
        [x - 0.066, y, -0.25],
        0x293535,
        15,
      );
      tri([x - 0.081, y, -0.247], [x + 0.081, y, -0.247], [x, y + 0.137, -0.247], dark, 15);
      if (near) jewel(r, x, y - 0.094, -0.246, 0.027, 0.039, light);
    }
  } else {
    const shade = o.id === 0x2a69;
    for (const s of sides) {
      tri([0, 0.687, -0.249], [s * 0.247, 0.076, -0.249], [0, 0.078, -0.249], c, 15);
      tri([0, 0.819, -0.246], [s * 0.133, 0.591, -0.246], [0, 0.449, -0.233], shade ? 0x292031 : ivory, 15);
      if (near) jewel(r, s * 0.053, 0.614, -0.228, 0.023, 0.012, shade ? light : iron);
    }
    if (near) jewel(r, 0, 0.403, -0.219, 0.043, 0.051, brass);
  }
}

function court(r, o, k, near) {
  const { block, taper, oval, link } = r;
  const n = near ? 12 : 5;
  if (k === 'well') {
    const c = o.color ?? marble;
    taper(0, 0, 0, 0.447, 0.447, 0.478, 0.478, 0.347, c, 4, n);
    taper(0, 0.346, 0, 0.416, 0.416, 0.42, 0.42, 0.018, water, 2, n);
    taper(0, 0.362, 0, 0.191, 0.191, 0.081, 0.081, 1.076, slate, 4, n);
    taper(0, 1.407, 0, 0.085, 0.085, 0.321, 0.321, 0.18, c, 4, n);
    if (!near) return;
    taper(0, 1.584, 0, 0.31, 0.31, 0.31, 0.31, 0.022, water, 2, n);
    taper(0, 1.58, 0, 0.056, 0.056, 0.021, 0.021, 0.691, water, 2, 7);
    oval(0, 2.29, 0, 0.073, 0.159, 0.073, 0x68caab, 31, 9);
    for (let i = 0; i < 6; i++) {
      const t = (i * Math.PI) / 3,
        u = Math.sin(t),
        v = Math.cos(t);
      const q = [0.386 * u, 1.314, 0.386 * v];
      link([0.278 * u, 1.599, 0.278 * v], q, 0.019, 0.016, water, 2);
      link(q, [0.391 * u, 0.36, 0.391 * v], 0.017, 0.009, water, 2);
      link([0.036 * u, 1.608, 0.036 * v], [0.173 * u, 1.963, 0.173 * v], 0.048, 0.002, brass, 16, 6);
    }
    return;
  }
  if (k === 'altar') {
    const c = o.color ?? 0x423e47;
    taper(0, 0, 0, 0.463, 0.331, 0.351, 0.253, 0.194, slate, 4, 4);
    block(0, 0.193, 0, 0.687, 0.568, 0.477, c, 4);
    taper(0, 0.756, 0, 0.348, 0.254, 0.456, 0.325, 0.134, marble, 4, 4);
    if (!near) return;
    block(0, 0.888, 0, 0.347, 0.017, 0.686, 0x862830, 15);
    block(0, 0.385, 0.339, 0.347, 0.515, 0.011, 0x862830, 15);
    jewel(r, 0, 0.674, 0.356, 0.093, 0.164, brass);
    for (const s of sides) {
      taper(s * 0.326, 0.89, 0, 0.066, 0.066, 0.043, 0.043, 0.142, brass, 16, 7);
      taper(s * 0.326, 1.031, 0, 0.036, 0.036, 0.034, 0.034, 0.174, ivory, 15, 7);
    }
    return;
  }
  const c = o.color ?? 0x782d39;
  block(0, 0, 0, 0.725, 0.39, 0.627, dark, 3);
  block(0, 0.384, 0, 0.711, 0.116, 0.641, c, 15);
  taper(0, 0.461, -0.241, 0.368, 0.077, 0.305, 0.076, 0.926, c, 15, 4);
  for (const s of sides) {
    link([s * 0.322, 0.473, -0.223], [s * 0.315, 1.492, -0.256], 0.043, 0.048, ivory, 0, 5);
    block(s * 0.318, 0.473, 0, 0.082, 0.199, 0.539, ivory, 0);
    if (!near) continue;
    oval(s * 0.32, 0.681, 0.221, 0.061, 0.075, 0.083, ivory, 0);
    for (let i = 0; i < 3; i++) {
      const x = s * (0.059 + 0.101 * i);
      link([x, 1.146, -0.197], [x * 1.134, 1.724 - i * 0.127, -0.293], 0.032, 0.002, ivory, 0);
    }
  }
  if (near) jewel(r, 0, 1.296, -0.152, 0.087, 0.112, brass);
}

function facade(r, o, k, near) {
  const { block, link, tri, taper } = r;
  const hue = o.color ?? iron;
  if (k === 'sconce') {
    block(0, 0.286, -0.366, 0.183, 0.323, 0.057, hue, 16);
    link([0, 0.371, -0.336], [0, 0.536, -0.139], 0.034, 0.03, brass, 16);
    taper(0, 0.522, -0.136, 0.081, 0.081, 0.129, 0.129, 0.209, hue, 16, near ? 9 : 5);
    taper(0, 0.729, -0.136, 0.082, 0.082, 0, 0, 0.241, 0xf6a24f, 18, 6, 0.046);
    if (near)
      for (const s of sides) {
        taper(0.047 * s, 0.729, -0.11, 0.047, 0.049, 0, 0, 0.164, 0xffdb7d, 18, 6, s * 0.022);
        jewel(r, 0.043 * s, 0.49, -0.334, 0.024, 0.043, light);
      }
    return;
  }
  if (k === 'net') {
    link([-0.465, 1.522, -0.279], [0.465, 1.522, -0.279], 0.037, 0.037, oak, 3);
    const n = near ? 8 : 4;
    const at = (i, t) => [
      (i / n - 0.5) * (0.838 - t * 0.201),
      1.498 - 1.211 * t - 0.193 * Math.sin((i * Math.PI) / n),
      -0.275 + t * 0.18,
    ];
    for (let i = 0; i <= n; i++) {
      const p = at(i, 0),
        q = at(i, 1);
      link(p, q, 0.011, 0.014, ivory, 15, 3);
      if (near && i % 2 === 0) taper(...q, 0.034, 0.038, 0.036, 0.035, 0.077, brass, 16, 5);
      if (i < n)
        for (let j = 0; j <= n; j++) {
          const a = at(i, j / n),
            b = at(i + 1, j / n);
          r.quad(a, b, [b[0], b[1] + 0.019, b[2]], [a[0], a[1] + 0.019, a[2]], ivory, 15);
        }
    }
    return;
  }
  const old = k === 'relic',
    tone = old ? dark : hue;
  // A sealed exhibit: a heraldic plaque inside a weathered timber frame.
  block(0, 0, -0.074, 0.887, 0.111, old ? 0.511 : 0.146, tone, old ? 3 : 16);
  block(0, 1.625, -0.074, 0.911, 0.092, 0.147, tone, old ? 3 : 16);
  for (const s of sides) {
    block(s * 0.382, 0.088, -0.074, 0.087, 1.559, 0.111, tone, old ? 3 : 16);
    if (near) link([s * 0.373, 1.714, -0.081], [0, 1.903, -0.063], 0.036, 0.033, brass, 16);
  }
  if (old) {
    block(0, 0.271, -0.096, 0.631, 1.219, 0.036, o.color ?? 0x693639, 15);
    if (near)
      for (const s of sides)
        tri([0, 1.312, -0.057], [s * 0.243, 0.831, -0.02], [0, 0.564, -0.052], brass, 16);
    jewel(r, 0, 0.861, -0.011, 0.119, 0.206, iron);
  } else {
    for (let i = -2; i <= 2; i++)
      link([i * 0.121, 0.101, -0.081], [i * 0.121, 1.627, -0.081], 0.017, 0.018, tone, 16, 4);
    if (near)
      for (const s of sides) {
        link([s * 0.379, 0.188, -0.035], [-s * 0.345, 1.508, -0.035], 0.021, 0.021, brass, 16, 5);
        jewel(r, 0.217 * s, 0.856, -0.014, 0.044, 0.106, brass);
      }
  }
}

function sculpture(r, o, k, near) {
  const { taper, link, oval, block, tri } = r;
  const n = near ? 8 : 4;
  if (k === 'island') {
    const c = o.color ?? 0x726952;
    taper(0, 0, 0, 0.213, 0.143, 0.183, 0.129, 0.066, slate, 4, n);
    taper(0, 0.065, 0, 0.107, 0.093, 0.138, 0.099, 0.319, c, 4, 6);
    taper(0, 0.383, 0, 0.139, 0.104, 0.101, 0.083, 0.054, marble, 4, 6);
    if (near) {
      for (const s of sides) {
        link([0, 0.281, 0.101], [s * 0.099, 0.318, 0.072], 0.017, 0.027, ivory, 0);
        jewel(r, s * 0.062, 0.244, 0.099, 0.021, 0.014, iron);
      }
      block(0, 0.155, 0.113, 0.046, 0.137, 0.047, c, 4);
      block(0, 0.109, 0.099, 0.082, 0.014, 0.017, iron, 4);
    }
    return;
  }
  const effigy = k === 'bronze';
  const c = o.color ?? (effigy ? teal : k === 'gold' ? 0xd1a34b : 0x9ca9ad);
  const border = tint(c, 0.661);
  taper(0, 0, 0, 0.361, 0.273, 0.319, 0.235, 0.121, slate, 4, n);
  taper(0, 0.121, 0, 0.334, 0.249, 0.325, 0.244, 0.056, brass, 16, n);
  for (const s of sides) {
    link([s * 0.143, 0.16, s * 0.076], [s * 0.099, 0.964, 0], 0.081, 0.12, c, 16, near ? 7 : 4);
    if (near) {
      oval(s * 0.143, 0.223, s * 0.076 + 0.053, 0.093, 0.089, 0.146, border, 16, 6);
      oval(s * 0.118, 0.544, s * 0.047 + 0.04, 0.102, 0.107, 0.082, tint(c, 1.138), 16, 6);
    }
  }
  taper(0, 0.914, 0, 0.184, 0.157, 0.264, 0.191, 0.467, c, 16, n);
  taper(0, 1.38, 0, 0.251, 0.187, 0.089, 0.107, 0.11, border, 16, n);
  oval(0, 1.598, 0, 0.131, 0.154, 0.151, c, 16, n);
  for (const s of sides) {
    const p = [s * 0.223, 1.359, 0];
    const end = effigy ? [s * 0.394, 1.195 + s * 0.231, s * 0.137] : [s * 0.216, 0.881, 0.136];
    link(p, end, 0.087, 0.065, border, 16, near ? 7 : 4);
    if (!near) continue;
    oval(...p, 0.119, 0.104, 0.127, tint(c, 1.132), 16, 7);
    tri([0, 1.201, 0.213], [s * 0.162, 1.338, 0.154], [s * 0.064, 1.068, 0.175], border, 16);
    link([0, 1.617, 0.148], [s * 0.083, 1.65, 0.112], 0.011, 0.013, border, 16);
    if (effigy) tri([0, 1.361, -0.165], [s * 0.314, 0.372, -0.206], [0, 0.217, -0.287], border, 16);
  }
  if (near) {
    taper(0, 0.943, 0, 0.212, 0.172, 0.209, 0.181, 0.066, border, 16, n);
    jewel(r, 0, 1.269, 0.203, 0.042, 0.089, light);
    link([0, 1.645, 0.143], [0, 1.541, 0.151], 0.021, 0.011, c, 16, 5);
    if (effigy) link([0, 1.728, 0], [0, 1.867, -0.161], 0.041, 0.014, brass, 16, 6);
  }
}

export function drawExhibit(g, o, near) {
  let k = o.exhibit;
  if (!k) {
    const record = graphicNames.get(o.id);
    if (!record || o.name !== record[0]) return false;
    k = record[1];
  }
  near = near && g.count < 175000;
  const yaw =
    k === 'purse' || k === 'shortCase' || k === 'longCase'
      ? -0.417
      : k === 'kit' || k === 'jaw'
        ? Math.PI / 2
        : 0;
  const r = near ? anatomy(g, o.x, o.y + 0.004, o.z, yaw) : rig(g, o.x, o.y + 0.004, o.z, yaw);
  switch (k) {
    case 'longCase':
    case 'shortCase':
      parcel(r, o, k, near);
      break;
    case 'kit':
    case 'jaw':
    case 'purse':
    case 'supper':
      casework(r, o, k, near);
      break;
    case 'portrait':
    case 'mirror':
    case 'pixie':
      frame(r, o, k, near);
      break;
    case 'altar':
    case 'well':
    case 'throne':
      court(r, o, k, near);
      break;
    case 'gate':
    case 'relic':
    case 'net':
    case 'sconce':
      facade(r, o, k, near);
      break;
    case 'island':
    case 'bronze':
    case 'silver':
    case 'gold':
      sculpture(r, o, k, near);
      break;
    default:
      return false;
  }
  return true;
}
