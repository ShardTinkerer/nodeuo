import { rig, tint } from './diorama-craft.js';
import { drawStatue } from './diorama-figures.js';
export { drawFigures, sampleFigure, swatch } from './diorama-figures.js';

const iron = 0x304350,
  brass = 0xd49d4b,
  bronze = 0x97683c,
  oak = 0x854d2c,
  stone = 0x989287;
const tau = Math.PI * 2;
const mix = (x, z) => ((Math.imul(x + 1147, 1597334677) ^ Math.imul(z + 367, 3812015801)) >>> 0) / 4294967296;
const prism = (g, x, y, z, r, h, c, m = 0, n = 7) => g.cone(x, y, z, r, r, h, c, n, 1, m);

function lantern(g, o) {
  const { x, y, z, id } = o;
  const lit = ![0xb21, 0xb23, 0xb25].includes(id);
  const c = o.color ?? iron;
  const { link } = rig(g, x, y, z);
  g.cone(x, y, z, 0.328, 0.318, 0.24, stone, 8, 1, 4);
  g.cone(x, y + 0.24, z, 0.258, 0.139, 0.29, c, 8, 1, 16);
  g.cone(x, y + 0.5, z, 0.106, 0.066, 1.63, c, 8, 1, 16);
  for (const h of [0.49, 0.59, 1.922, 2.079]) prism(g, x, y + h, z, 0.124, 0.046, brass, 16, 8);
  g.cone(x, y + 2.104, z, 0.11, 0.341, 0.198, c, 6, 1, 16);
  prism(g, x, y + 2.302, z, 0.337, 0.062, brass, 16, 6);
  g.cone(x, y + 2.358, z, 0.226, 0.286, 0.503, lit ? 0xffdb79 : 0x374555, 6, 1, lit ? 1 : 0);
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) * tau) / 6,
      c = Math.sin(a),
      s = Math.cos(a);
    link([0.238 * c, 2.343, 0.238 * s], [0.303 * c, 2.889, 0.303 * s], 0.026, 0.03, iron, 16, 4);
    link([0.238 * c, 2.343, 0.238 * s], [0.296 * c, 2.566, 0.296 * s], 0.011, 0.008, brass, 16, 4);
  }
  prism(g, x, y + 2.85, z, 0.387, 0.058, brass, 16, 6);
  g.cone(x, y + 2.905, z, 0.413, 0.094, 0.291, c, 6, 1, 16);
  g.cone(x, y + 3.19, z, 0.069, 0, 0.203, brass, 6, 1, 16);
}
function portal(g, o) {
  const { x, y, z } = o;
  const { quad, tri, oval } = rig(g, x, y, z);
  g.cone(x, y, z, 1.292, 1.21, 0.201, 0x535b6b, 12, 1, 4);
  prism(g, x, y + 0.201, z, 1.194, 0.058, brass, 16, 12);
  g.cone(x, y + 0.259, z, 1.185, 1.106, 0.094, 0x677076, 12, 1, 4);
  const p = (a, r, depth) => [Math.cos(a) * r * 0.77, 1.637 + Math.sin(a) * r * 1.14, depth];
  // Tapered bands form a deep translucent-looking well inside a cut-stone ring.
  const rings = [0, 0.18, 0.39, 0.61, 0.76, 0.93, 1.02];
  const colours = [0x132d6f, 0x124b8f, 0x107ca4, 0x1699b3, 0x54d9d4, 0xc3faf1];
  for (let i = 0; i < 24; i++) {
    const a = (i * tau) / 24,
      b = a + tau / 24;
    for (let j = 1; j < rings.length; j++) {
      const h = rings[j],
        l = rings[j - 1],
        s = 0.224 * j;
      const c = tint(colours[j - 1], 0.84 + 0.16 * Math.sin(i * 0.68 + j));
      const u = p(a + s, l, l * 0.076),
        v = p(a + s + 0.224, h, h * 0.076);
      if (j === 1) tri(u, v, p(b + s + 0.224, h, h * 0.076), c, 18);
      else quad(u, v, p(b + s + 0.224, h, h * 0.076), p(b + s, l, l * 0.076), c, 18);
    }
    for (const sign of [-1, 1]) {
      const h = sign * 0.157;
      const wide = i % 6 === 0 ? 1.38 : 1.274;
      quad(p(a, 1, h), p(a, 1.063, h), p(b, 1.063, h), p(b, 1, h), brass, 16);
      quad(p(a, 1.063, h), p(a, wide, h), p(b, wide, h), p(b, 1.063, h), i % 2 ? 0x385263 : 0x577782, 4);
      quad(p(a, 1, h), p(b, 1, h), p(b, 1, 0), p(a, 1, 0), 0x6bb8ad, 18);
      quad(p(a, wide, h), p(b, wide, h), p(b, wide, 0), p(a, wide, 0), 0x2a455b, 4);
      if (i % 3 === 0) oval(...p((a + b) / 2, 1.166, h), 0.043, 0.069, 0.056, 0xa0f6dd, 18, 4);
    }
  }
  for (const i of [-1, 1]) {
    g.cone(x + i * 0.93, y + 0.31, z, 0.246, 0.163, 0.709, 0x456473, 6, 1, 4);
    prism(g, x + i * 0.93, y + 1, z, 0.23, 0.087, brass, 16, 6);
    oval(i * 0.93, 1.267, 0.012, 0.142, 0.261, 0.142, 0x5bddf3, 18, 5);
  }
  for (let i = 0; i < 9; i++) {
    const a = i * 2.7;
    oval(0.57 * Math.cos(a), 1.668 + Math.sin(a) * 0.887, 0.147, 0.019, 0.042, 0.019, 0xcafef9, 1, 4);
  }
}
function banner(g, o) {
  const { x, y, z, id } = o;
  const { block, link, quad, tri } = rig(g, x, y, z, id % 2 ? 0.31 : -0.31);
  const c = o.color ?? [0xad3f3c, 0x136e6c, 0x415e88, 0x8e3551][id % 4];
  block(0, 0, 0, 0.111, 2.085, 0.111, oak, 3);
  link([-0.601, 1.874, 0], [0.601, 1.874, 0], 0.047, 0.047, brass, 16, 6);
  g.cone(x, y + 2.01, z, 0.089, 0, 0.289, brass, 6, 1, 16);
  for (const i of [-1, 1]) {
    quad([0, 1.818, 0.104], [i * 0.486, 1.818, 0], [i * 0.486, 0.621, 0.031], [0, 0.268, 0.158], c, 15);
    for (const sign of [-1, 1]) {
      const f = 0.012 * sign;
      quad(
        [i * 0.425, 1.818, 0.014 + f],
        [i * 0.463, 1.818, 0.006 + f],
        [i * 0.463, 0.625, 0.041 + f],
        [i * 0.425, 0.599, 0.055 + f],
        brass,
        16,
      );
      quad(
        [0, 1.526, 0.14 + f],
        [i * 0.204, 1.17, 0.102 + f],
        [0, 0.737, 0.167 + f],
        [i * 0.091, 1.17, 0.127 + f],
        0xffcf6e,
        16,
      );
      tri([i * 0.029, 0.622, 0.177 + f], [0, 0.569, 0.183 + f], [-i * 0.029, 0.622, 0.177 + f], brass, 16);
    }
  }
}
export function drawLife(g, model, handled = new Set()) {
  const trees = new Set();
  for (const o of model.objects) {
    if (g.full) break;
    if (handled.has(o)) continue;
    const { x, y, z, id, name = '' } = o;
    const n = mix(x + (model.ox ?? 0), z + (model.oz ?? 0));
    if ((id >= 0xb20 && id <= 0xb25) || name === 'lamp post') lantern(g, o);
    else if (id === 0xf6c || /moongate/.test(name)) portal(g, o);
    else if (/statue/.test(name)) drawStatue(g, o);
    else if (/banner|flag$/.test(name)) banner(g, o);
    else if (
      /tree|palm|cypress/.test(name) &&
      !/leaf|leaves|needles|potted|stump|blossom|sapling|small palm/.test(name)
    ) {
      const k = x * 256 + z;
      if (!trees.has(k)) {
        trees.add(k);
        tree(g, o, n);
      }
    } else if (/hedge|bush|fern|reed|flower|cactus|mushroom|potted|plant|small palm/.test(name))
      garden(g, o, n);
    else if (/pillar/.test(name)) g.box(x, y, z, 0.41, 1.29, 0.41, stone, 1, 4);
    else furniture(g, o);
  }
}

function tree(g, o, n) {
  const { x, y, z, id, name = '' } = o;
  const pine = /pine|cedar|fir tree/.test(name);
  const palm = /palm/.test(name);
  const bloom = id === 0x2476 || name.includes('cherry');
  const fruit = /apple|pear|peach/.test(name);
  const near = x * x + z * z < 144;
  const c =
    o.color ??
    (bloom ? 0xe591a3 : pine ? 0x317056 : [0x638d3b, 0x538449, 0x346d43, 0x436d3c][Math.floor(n * 4)]);
  const bark = 0x6a462e;
  const height = (fruit ? 1.82 : 2.9) + n * (fruit ? 1 : 1.55);
  const { taper, link, oval, tri } = rig(g, x, y, z, n * tau);
  const bend = Math.sin(n * 17) * 0.21;
  taper(0, 0, 0, 0.323, 0.29, 0.211, 0.207, 0.506, bark, 3, 7);
  taper(0, 0.503, 0, 0.211, 0.207, 0.093, 0.092, height - 0.481, bark, 3, 7, bend, 0.02);
  if (near)
    for (let i = 0; i < 5; i++) {
      const a = i * 1.257;
      link([0, 0.398, 0], [0.52 * Math.cos(a), 0.04, 0.52 * Math.sin(a)], 0.108, 0.039, bark, 3, 4);
    }
  if (pine) {
    for (let i = 0; i < 4; i++) {
      const h = i * 0.774 + height * 0.336,
        r = 1.455 - i * 0.235,
        snow = o.hue === 0x481;
      taper(bend, h, 0, r * 0.3, r * 0.3, r, r, 0.26, tint(c, 0.73), 10, 8);
      taper(bend, h + 0.26, 0, r, r, 0, 0, 1.71, tint(c, 0.89 + i * 0.092), 10, 8);
      if (snow) taper(bend, h + 0.57, 0, r * 0.85, r * 0.85, 0, 0, 1.48, 0xe3f0fc, 13, 8);
      if (near)
        for (let j = 0; j < 8; j++) {
          const a = (j * tau) / 8,
            d = r * (0.94 + 0.156 * Math.sin(j + 3 * i));
          const dx = Math.cos(a),
            dz = Math.sin(a);
          const top = [bend + dx * d * 0.43, h + 1.312, dz * d * 0.43],
            tip = [bend + dx * d, h + 0.122, dz * d];
          const left = [tip[0] - 0.285 * dz, tip[1] + 0.22, tip[2] + 0.285 * dx];
          const right = [tip[0] + 0.285 * dz, tip[1] + 0.22, tip[2] - 0.285 * dx];
          tri(top, left, tip, tint(c, 0.96 + i * 0.118), 10);
          tri(top, tip, right, c, 10);
        }
    }
    return;
  }
  if (palm) {
    for (let i = 0; i < 11; i++) {
      const a = (tau * i) / 11,
        dx = Math.sin(a),
        dz = Math.cos(a),
        w = 0.26;
      const tip = [bend + dx * 2, height + 0.42 * Math.sin(2 * i), dz * 2];
      const p = [bend + dx, height + 0.663, dz],
        u = [bend, height, 0];
      for (const s of [-1, 1]) {
        const q = [p[0] + s * w * dz, p[1] - 0.12, p[2] - s * w * dx];
        tri(u, p, q, c, 10);
        tri(q, p, tip, tint(c, 1.11), 10);
      }
    }
    return;
  }
  const r = fruit ? 0.88 : 1 + n * 0.41,
    size = near ? 8 : 6;
  const count = near ? 6 : 4;
  for (let i = 0; i < count; i++) {
    const a = (i * tau) / count,
      l = r * (0.78 + 0.271 * Math.sin(i + 3 * n)),
      h = height + (0.628 * Math.cos(2 * i) - 0.2) * r;
    const dx = bend + l * Math.cos(a),
      dz = l * Math.sin(a),
      p = [dx, h, dz];
    link([bend * 0.51, height * 0.448, 0], [dx * 0.6, h - 0.668, dz * 0.65], 0.139, 0.091, bark, 3, 6);
    link([dx * 0.6, h - 0.668, dz * 0.65], p, 0.095, 0.044, bark, 3, 5);
    oval(...p, r * 0.885, r * 0.98, r * 0.838, tint(c, 0.84 + i * 0.051), 10, size);
    if (near) {
      const b = [dx * 1.372, h - 0.461, dz * 1.362];
      oval(...b, r * 0.542, r * 0.497, r * 0.517, tint(c, 1.17), 10, 5);
      if (fruit) oval(b[0], b[1] - 0.38, b[2], 0.109, 0.117, 0.11, 0xd95636, 0, 5);
      if (bloom)
        for (let j = 0; j < 4; j++) {
          const z0 = (j - 0.5) * 0.21,
            u = b[0] + 0.447 * Math.cos(i),
            v = b[2] + 0.467 * Math.sin(i);
          tri(
            [u, b[1] + z0, v],
            [u + 0.18, b[1] + z0 + 0.11, v - 0.145],
            [u + 0.026, b[1] + z0 + 0.19, v + 0.129],
            0xffcac7,
            10,
          );
        }
    }
  }
  oval(bend, height + r * 0.96, 0, 1.13 * r, r * 1.221, r * 1.18, tint(c, 1.12), 10, size);
  if (near) oval(0.45, height + r * 1.68, -0.26, 0.786 * r, r * 0.661, r * 0.874, tint(c, 1.27), 10, 7);
}

function garden(g, o, n) {
  const { x, y, z, name, id } = o;
  const { link, oval, taper, tri } = rig(g, x, y, z, n * tau);
  const potted = /pot|plant/.test(name),
    bloom = /flower/.test(name);
  if (/cactus/.test(name)) {
    const hi = 1 + n;
    taper(0, 0, 0, 0.171, 0.171, 0.121, 0.121, hi, 0x6d8b49, 10, 7);
    for (const s of [-1, 1]) {
      link([0, hi * 0.52, 0], [s * 0.308, hi * 0.56, 0], 0.082, 0.071, 0x768d43, 10);
      taper(s * 0.308, hi * 0.56, 0, 0.09, 0.09, 0.062, 0.062, 0.37, 0x719649, 10, 5);
      oval(s * 0.308, hi * 0.56 + 0.37, 0, 0.07, 0.092, 0.057, 0xf3786f, 10, 5);
    }
    return;
  }
  if (/hedge|bush/.test(name)) {
    const foliage = o.color ?? (id === 0xc90 ? 0x48804a : 0x617f30);
    oval(0, 0.416, 0, 0.561, 0.491, 0.579, foliage, 10, 8);
    for (let j = 0; j < 3; j++)
      oval(
        0.301 * Math.cos(2 * j),
        0.645 + 0.096 * Math.cos(j),
        0.277 * Math.sin(j * 2),
        0.281,
        0.264,
        0.316,
        tint(foliage, 1.12 + j * 0.077),
        10,
        6,
      );
    return;
  }
  if (/mushroom/.test(name)) {
    taper(0, 0.03, 0, 0.065, 0.067, 0.039, 0.037, 0.27, 0xd8bd97, 0, 5);
    taper(0, 0.285, 0, 0.196, 0.183, 0.076, 0.069, 0.17, 0xc5653f, 0, 7, 0, 0, 3);
    return;
  }
  if (potted) {
    taper(0, 0, 0, 0.21, 0.21, 0.337, 0.337, 0.461, 0xb96c47, 0, 8);
    taper(0, 0.383, 0, 0.363, 0.363, 0.373, 0.373, 0.091, 0xd89457, 0, 8);
    if (name.includes('tree')) {
      link([0, 0.441, 0], [0, 1.112, 0], 0.069, 0.043, oak, 3, 6);
      oval(0, 1.258, 0, 0.392, 0.495, 0.39, 0x5d873b, 10, 8);
      return;
    }
  }
  const h = potted ? 0.477 : 0.112;
  const length = potted ? 0.24 : 0.367;
  for (let i = 0; i < 8; i++) {
    const a = (tau * i) / 8,
      dx = Math.sin(a) * length,
      dz = Math.cos(a) * length;
    const leaf = h + 0.231 + 0.1 * Math.sin(i * 3.13 + n * 9);
    tri(
      [0, h, 0],
      [dx * 0.57 - dz * 0.26, leaf, dz * 0.57 + dx * 0.26],
      [dx, leaf + 0.047, dz],
      0x508044,
      10,
    );
    tri(
      [0, h, 0],
      [dx * 0.57 + dz * 0.26, leaf, dz * 0.57 - dx * 0.26],
      [dx, leaf + 0.047, dz],
      0x74974d,
      10,
    );
    if (bloom && i % 2 === 0) {
      const cy = leaf + 0.13;
      link([0, h, 0], [dx, cy, dz], 0.018, 0.012, 0x597329, 10, 3);
      const c = o.color ?? [0xffdc70, 0xea7751, 0xc996d8, 0xffb5c3, 0xfff7ce][(id + i) % 5];
      taper(dx, cy - 0.047, dz, 0.027, 0.027, 0.083, 0.086, 0.092, c, 10, 5);
      taper(dx, cy + 0.045, dz, 0.03, 0.03, 0.027, 0.026, 0.027, 0xffc241, 10, 5);
    }
  }
}

function furniture(g, o) {
  const { id, x, y, z, name = '' } = o;
  const { block, taper, oval, link, quad } = rig(g, x, y, z, id % 2 && id !== 0x821 ? Math.PI * 0.5 : 0);
  if (/snowman/.test(name)) {
    oval(0, 0.51, 0, 0.51, 0.51, 0.51, 0xe4f6ff, 13, 8);
    oval(0, 1.055, 0, 0.367, 0.391, 0.367, 0xffffff, 13, 7);
    oval(0, 1.571, 0, 0.278, 0.308, 0.278, 0xffffff, 13, 7);
    taper(0, 1.778, 0, 0.421, 0.421, 0.41, 0.41, 0.081, iron, 0, 9);
    taper(0, 1.829, 0, 0.231, 0.231, 0.252, 0.252, 0.273, iron, 0, 9);
    taper(0, 1.291, 0, 0.31, 0.31, 0.321, 0.321, 0.122, 0xae3836, 15, 8);
    for (const s of [-1, 1]) {
      link([s * 0.221, 1.03, 0], [s * 0.825, 1.258, 0.11], 0.042, 0.016, oak, 3);
      oval(s * 0.094, 1.588, 0.253, 0.03, 0.046, 0.023, iron, 0, 4);
    }
    link([0, 1.55, 0.238], [0, 1.542, 0.51], 0.058, 0, 0xff7722);
  } else if (/fence|hitching post|iron gate/.test(name)) {
    const metal = name.includes('iron'),
      c = metal ? iron : oak;
    for (const i of [0, 1]) block(0, 0.287 + i * 0.56, 0, 1, 0.094, 0.1, c, metal ? 16 : 3);
    block(-0.448, 0, 0, 0.126, 1.136, 0.126, c, metal ? 16 : 3);
    if (metal)
      for (let i = -1; i < 3; i++) {
        block(i * 0.211 - 0.103, 0.08, 0, 0.037, 0.97, 0.037, c, 16);
        taper(i * 0.211 - 0.103, 1.038, 0, 0.049, 0.049, 0, 0, 0.129, c, 16, 5);
      }
  } else if (/sign|board$/.test(name)) {
    block(0, 0, 0, 0.134, 2.139, 0.134, oak, 3);
    block(0.246, 1.934, 0, 1.112, 0.084, 0.144, oak, 3);
    for (const s of [-1, 1]) {
      block(0.361 + s * 0.249, 1.682, 0, 0.039, 0.266, 0.043, iron, 16);
      block(0.361 + s * 0.355, 1.17, 0, 0.053, 0.545, 0.109, bronze, 16);
    }
    block(0.365, 1.212, 0, 0.73, 0.477, 0.094, oak, 3);
    for (const d of [1.18, 1.662]) block(0.362, d, 0, 0.78, 0.067, 0.117, brass, 16);
    for (const s of [-1, 1])
      quad(
        [0.191, 1.45, 0.056 * s],
        [0.365, 1.623, 0.056 * s],
        [0.537, 1.45, 0.056 * s],
        [0.365, 1.269, 0.056 * s],
        brass,
        16,
      );
  } else if (/barrel|keg|basket/.test(name)) {
    const fruit = name.includes('basket'),
      h = fruit ? 0.347 : 0.86;
    taper(0, 0, 0, 0.315, 0.315, 0.393, 0.393, h * 0.5, oak, 3, 9);
    taper(0, h * 0.5, 0, 0.393, 0.393, 0.335, 0.335, h * 0.5, oak, 3, 9);
    for (const k of [0.1, 0.81])
      taper(0, k * h, 0, 0.368, 0.368, 0.365, 0.365, 0.061, fruit ? bronze : iron, 16, 9);
    if (fruit)
      for (let j = 0; j < 7; j++)
        oval(
          0.195 * Math.cos(j),
          0.346,
          0.195 * Math.sin(j),
          0.103,
          0.122,
          0.103,
          j % 2 ? 0xa9bf51 : 0xc55334,
          0,
          5,
        );
  } else if (/crate|chest|box|coffer/.test(name)) {
    block(0, 0.01, 0, 0.852, 0.655, 0.718, oak, 3);
    for (const s of [-1, 1]) block(s * 0.294, 0, 0, 0.087, 0.691, 0.733, iron, 16);
    block(0, 0.448, 0, 0.883, 0.051, 0.747, brass, 16);
    block(0, 0.356, 0.388, 0.135, 0.174, 0.059, bronze, 16);
  } else if (/bench|chair|table|stool|throne/.test(name)) {
    const table = name.includes('table'),
      seat = table ? 0.856 : 0.522;
    for (const i of [-1, 1])
      for (const j of [-1, 1]) block(i * 0.341, 0, j * 0.238, 0.106, seat, 0.111, oak, 3);
    block(0, seat, 0, 0.995, 0.117, table ? 0.989 : 0.731, oak, 3);
    if (/chair|throne/.test(name)) {
      for (const i of [-1, 1]) block(i * 0.321, seat, -0.337, 0.098, 0.886, 0.098, oak, 3);
      block(0, seat + 0.491, -0.334, 0.774, 0.317, 0.103, oak, 3);
    }
  } else if (/trough/.test(name)) {
    block(0, 0.03, 0, 0.981, 0.621, 0.846, oak, 3);
    block(0, 0.653, 0, 0.85, 0.042, 0.75, 0x4e8397, 2);
    for (const k of [-1, 1]) block(0, 0.613, k * 0.411, 0.98, 0.14, 0.08, oak, 3);
  } else if (/gravestone|tombstone/.test(name)) {
    block(0, 0, 0, 0.82, 0.238, 0.55, stone, 4);
    block(0, 0.223, 0, 0.652, 0.881, 0.284, stone, 4);
    taper(0, 1.1, 0, 0.33, 0.15, 0.233, 0.15, 0.187, stone, 4, 4);
    for (const s of [-1, 1]) {
      block(0, 0.485, 0.148 * s, 0.058, 0.523, 0.023, iron);
      block(0, 0.813, 0.148 * s, 0.315, 0.065, 0.023, iron);
    }
  } else if (/anvil|training dummy|archery butte/.test(name)) {
    taper(0, 0, 0, 0.39, 0.39, 0.318, 0.316, 0.6, oak, 3, 8);
    if (name.includes('anvil')) {
      block(0, 0.578, 0, 0.396, 0.394, 0.447, iron, 16);
      block(0, 0.873, 0, 0.807, 0.132, 0.477, iron, 16);
    } else if (name.includes('archery')) {
      block(0, 0.6, 0, 0.141, 0.752, 0.112, oak, 3);
      for (let j = 0; j < 4; j++)
        oval(
          0,
          1.263,
          0.08 * j,
          0.608 - j * 0.138,
          0.608 - j * 0.138,
          0.1,
          j % 2 ? 0xc04535 : 0xefcd89,
          15,
          12,
        );
    } else {
      block(0, 0.55, 0, 0.134, 1.223, 0.134, oak, 3);
      block(0, 1.4, 0, 1.423, 0.15, 0.15, oak, 3);
      oval(0, 1.224, 0, 0.294, 0.437, 0.252, bronze, 15, 7);
      oval(0, 1.822, 0, 0.235, 0.234, 0.219, 0xddb368, 15, 7);
    }
  } else if (/forge|brazier|torch|campfire|candle|lantern/.test(name)) {
    const big = /forge|brazier/.test(name);
    if (big) taper(0, 0.01, 0, 0.449, 0.449, 0.45, 0.45, 0.701, stone, 4, 8);
    else block(0, 0, 0, 0.105, 0.48, 0.105, oak, 3);
    taper(
      0,
      big ? 0.69 : 0.48,
      0,
      big ? 0.318 : 0.055,
      big ? 0.318 : 0.055,
      big ? 0.448 : 0.103,
      big ? 0.448 : 0.103,
      0.171,
      iron,
      16,
      7,
    );
    for (let i = 0; i < 4; i++) {
      const d = big ? 0.149 : 0.036,
        r = big ? 0.161 : 0.061;
      taper(
        d * Math.sin(i * 2),
        big ? 0.857 : 0.651,
        d * Math.cos(i * 2),
        r,
        r,
        0,
        0,
        r * (2.08 + i * 0.402),
        i % 2 ? 0xffba39 : 0xffe4a6,
        1,
        6,
        0.067,
        0.038,
      );
    }
  } else if (/rock|stone$|boulder/.test(name) && o.height > 0) {
    oval(0, 0.157, 0, 0.377, 0.257, 0.334, stone, 4, 6);
  }
}
