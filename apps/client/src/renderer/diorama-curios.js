import { rig, tint } from './diorama-craft.js';
import { potionGlass, turned } from './diorama-glass.js';
import { gardenProp } from './diorama-gardens.js';

// Individual props commonly used by the local shard. Keep the mapping on
// the client side and below any explicit 3D Studio override.
const styles = new Map([
  [0x1f14, 'rune'],
  [0x1bd0, 'scale'],
  [0xf78, 'wing'],
  [0xf7d, 'draught'],
  [0x4077, 'draught'],
  [0xf8a, 'ingot'],
  [0xf81, 'soil'],
  [0x1bdd, 'logs'],
  [0x1bd4, 'sticks'],
  [0x1bd1, 'feather'],
  [0x2aa1, 'fragment'],
  [0x3afd, 'coral'],
  [0x3b12, 'shell'],
  [0x41bd, 'egg'],
  [0x42c6, 'brush'],
  [0x3b0c, 'fish'],
  [0x4ba1, 'roll'],
  [0x14f4, 'ship'],
  [0x973, 'stew'],
  [0x232c, 'wreath'],
  [0x2233, 'mound'],
  [0x9a97, 'grinder'],
  [0x2af9, 'music'],
  [0x1e34, 'scarecrow'],
  [0xec6, 'dress'],
]);
const trim = 0xc49b54,
  dark = 0x4f3121,
  ash = 0xd2ab76,
  metal = 0x5c6268,
  leaf = 0x4b6941;
const sides = [-1, 1];
const tau = Math.PI * 2;
const stones = [0x667570, 0x765588, 0x5c6686, 0x886437];

function relic(r, kind, o) {
  const { taper, link, oval, tri } = r;
  const c = o.color ?? stones[o.id % stones.length];
  if (kind === 'scale') {
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * 0.121;
      const root = [x, 0.053, -0.146],
        tip = [x, 0.043, 0.19];
      for (const s of sides) {
        const edge = [x + s * 0.095, 0.035, -0.037];
        tri(root, edge, tip, s > 0 ? 0x477568 : 0x315341, 16);
        link(edge, tip, 0.009, 0.003, trim, 16);
      }
    }
  } else if (kind === 'rune') {
    taper(0, 0.007, 0, 0.186, 0.224, 0.205, 0.239, 0.089, tint(c, 0.7), 4, 10);
    taper(0, 0.096, 0, 0.205, 0.239, 0.142, 0.189, 0.06, c, 4, 10);
    link([0, 0.157, -0.114], [0, 0.157, 0.127], 0.014, 0.014, trim, 16);
    for (const s of sides) {
      link([0, 0.157, -0.114], [s * 0.082, 0.157, -0.022], 0.011, 0.012, 0x99deed, 31);
      link([s * 0.082, 0.157, -0.022], [0, 0.157, 0.04], 0.012, 0.01, 0x99deed, 31);
    }
    oval(0, 0.162, -0.024, 0.031, 0.018, 0.033, 0x52aad4, 31, 6);
  } else {
    for (const s of [-1, 0, 1]) {
      const h = s === 0 ? 0.293 : 0.19;
      taper(s * 0.072, 0.006, 0, 0.071, 0.087, 0.066, 0.072, h, c, 31, 5, s * 0.073, 0, 0);
      taper(s * 0.145, h + 0.006, 0, 0.066, 0.072, 0, 0, 0.075, tint(c, 1.34), 31, 5, s * 0.03);
    }
  }
}

function talisman(r, kind) {
  const { link, tri, oval, quad } = r;
  if (kind === 'wing') {
    const root = [-0.18, 0.02, 0.181],
      upper = [-0.083, 0.139, -0.119],
      tip = [0.229, 0.046, -0.23];
    link(root, upper, 0.027, 0.02, 0x532c24);
    link(upper, tip, 0.02, 0.005, 0x5d3537);
    let last = root;
    for (let i = 0; i < 4; i++) {
      const end = i === 3 ? tip : [-0.063 + i * 0.124, 0.022, 0.153 - i * 0.104];
      const mid = [(last[0] + end[0]) * 0.5 - 0.022, 0.025, (last[2] + end[2]) * 0.5 - 0.037];
      tri(upper, last, mid, 0x764d4b, 15);
      tri(upper, mid, end, 0x633f44, 15);
      link(upper, end, 0.012, 0.003, 0x3e2420);
      last = end;
    }
  } else if (kind === 'feather') {
    const p = (u, v) => [u + v * v * 0.74, 0.012 + 0.079 * Math.abs(v) + Math.abs(u) * 0.212, v];
    for (let i = 0; i < 10; i++) {
      const t = i / 10,
        v = -0.289 + 0.484 * t;
      for (const s of sides) {
        const w = s * (0.016 + 0.096 * Math.sin(Math.PI * t));
        quad(
          p(0, v),
          p(w, v - 0.077),
          p(w * 0.95, v - 0.036),
          p(0, v + 0.046),
          s > 0 ? 0xe4cc97 : 0xc19668,
          15,
        );
      }
      link(p(0, v), p(0, v + 0.049), 0.008, 0.007, 0xffedcb);
    }
    link(p(0, 0.195), p(0, 0.296), 0.009, 0.003, 0xf2e5bc);
  } else if (kind === 'fish') {
    link([-0.221, 0.046, 0], [0.173, 0.034, 0], 0.017, 0.012, ash);
    for (let i = -2; i < 3; i++)
      for (const s of sides)
        link([i * 0.051, 0.039, 0], [i * 0.051 + 0.024, 0.01, s * (0.109 - i * 0.016)], 0.011, 0.005, ash);
    oval(-0.177, 0.053, 0, 0.092, 0.054, 0.086, ash, 15);
    tri([0.164, 0.034, 0], [0.245, 0.008, -0.096], [0.245, 0.008, 0.096], ash, 15);
  } else if (kind === 'shell') {
    for (let i = 0; i < 9; i++) {
      const a = i / 4 - 1;
      link(
        [0, 0.027, 0.103],
        [Math.sin(a) * 0.229, 0.053, -0.198 * Math.cos(a)],
        0.008,
        0.036,
        i % 2 ? 0xe0b28a : 0xf5dbc1,
        15,
        7,
      );
    }
  } else {
    for (let i = 0; i < 5; i++) {
      const angle = i * 2.39,
        x = 0.119 * Math.cos(angle),
        z = 0.119 * Math.sin(angle);
      const h = 0.193 + 0.076 * (i % 3);
      link([0, 0.015, 0], [x, 0.123, z], 0.063, 0.041, 0xbe4f36, 15, 6);
      link([x, 0.123, z], [x * 1.14, h, z], 0.041, 0.017, 0xed7654, 15, 6);
      link([x, 0.139, z], [x * 1.7, h * 0.93, z * 1.63], 0.027, 0.009, 0xd36550, 15, 6);
    }
  }
}

function stock(r, o, kind) {
  const { block, link, taper, oval } = r;
  if (kind === 'logs' || kind === 'sticks') {
    const w = kind === 'logs' ? 0.093 : 0.031;
    const count = o.amount > 1 ? 3 : 1;
    for (let i = 0; i < count; i++) {
      const y = w * (i === 2 ? 2.77 : 1),
        z = count === 1 || i === 2 ? 0 : (i * 2 - 1) * w;
      link([-0.341, y, z], [0.339, y, z], w, w, 0x744729, 3, 9);
      for (const s of sides) {
        link([s * 0.34, y, z], [s * 0.342, y, z], w, 0, ash, 15, 9);
        link([s * 0.342, y, z], [s * 0.344, y, z], w * 0.58, 0, 0xb28449, 15, 8);
      }
    }
  } else if (kind === 'ingot') {
    for (let i = 0; i < (o.amount > 1 ? 3 : 1); i++) {
      taper(
        0,
        i === 2 ? 0.106 : 0,
        i === 2 || o.amount <= 1 ? 0 : (i * 2 - 1) * 0.099,
        0.183,
        0.09,
        0.151,
        0.073,
        0.106,
        o.color ?? 0x92979b,
        16,
        4,
      );
    }
  } else if (kind === 'roll' || kind === 'brush') {
    link([-0.244, 0.05, 0], [0.242, 0.05, 0], 0.032, 0.029, 0x764024, 3, 8);
    if (kind === 'roll') {
      link([-0.164, 0.051, 0], [0.164, 0.051, 0], 0.052, 0.052, 0xcbbb8f, 15, 9);
      for (let i = -2; i < 3; i++) block(i * 0.056, 0.101, 0, 0.011, 0.005, 0.031, dark);
    } else {
      link([0.081, 0.051, 0], [0.126, 0.051, 0], 0.053, 0.057, trim, 16, 10);
      link([0.126, 0.051, 0], [0.247, 0.044, 0], 0.056, 0.024, 0x3d2c22, 15, 9);
    }
  } else if (kind === 'egg') {
    oval(0, 0.137, 0, 0.107, 0.137, 0.116, 0xddd4bb, 15, 10);
  } else {
    const wide = kind === 'mound';
    const radius = wide ? 0.342 : 0.188;
    if (kind === 'stew') {
      taper(0, 0.007, 0, 0.132, 0.132, 0.22, 0.22, 0.112, 0xa88b63, 3, 12);
      taper(0, 0.118, 0, 0.19, 0.19, 0.19, 0.19, 0.006, 0x85432e, 15, 12);
    }
    const base = kind === 'stew' ? 0.13 : 0.036;
    for (let i = 0; i < 6; i++)
      oval(
        Math.sin(i * 2.4) * radius * 0.59,
        base + (i % 3) * 0.025,
        Math.cos(i * 2.4) * radius * 0.59,
        radius * 0.45,
        0.052,
        radius * 0.53,
        kind === 'stew' ? (i % 2 ? 0xcb8134 : 0x839548) : i % 2 ? 0x714935 : 0x56352a,
        15,
        5,
      );
  }
}

function display(r, kind, o) {
  const { taper, block, link, oval, tri } = r;
  if (kind === 'ship') {
    taper(0, 0.011, 0, 0.224, 0.074, 0.346, 0.121, 0.116, 0x81573a, 3, 8);
    link([0, 0.11, 0], [0, 0.465, 0], 0.018, 0.011, dark);
    tri([0, 0.449, 0], [0.235, 0.177, 0], [0, 0.152, 0], 0xf7e5c4, 15);
    tri([0, 0.401, 0], [-0.277, 0.173, 0], [-0.05, 0.163, 0], 0xe8cda5, 15);
  } else if (kind === 'wreath') {
    for (let i = 0; i < 12; i++) {
      const angle = (tau * i) / 12;
      oval(
        0.26 * Math.sin(angle),
        0.071,
        0.26 * Math.cos(angle),
        0.095,
        0.082,
        0.095,
        i % 3 ? leaf : 0xb64834,
        15,
        5,
      );
    }
  } else if (kind === 'music' || kind === 'grinder') {
    block(0, 0, 0, 0.398, 0.278, 0.351, 0x7d4827, 3);
    block(0, 0.218, 0, 0.422, 0.026, 0.368, trim, 16);
    if (kind === 'grinder') {
      taper(0, 0.278, 0, 0.093, 0.093, 0.161, 0.161, 0.143, metal, 16, 10);
      link([0, 0.397, 0], [0, 0.485, 0], 0.015, 0.012, trim, 16);
      link([0, 0.485, 0], [0.154, 0.485, 0], 0.015, 0.012, trim, 16);
      oval(0.154, 0.513, 0, 0.034, 0.042, 0.034, dark, 15, 6);
    } else {
      for (let i = -2; i <= 2; i++)
        block(i * 0.065, 0.272, 0.062, 0.057, 0.024, 0.156, i % 2 ? ash : 0xfcebd2, 15);
      block(0, 0.269, -0.139, 0.383, 0.232, 0.041, 0xab704d, 3);
    }
  } else {
    const scarecrow = kind === 'scarecrow',
      c = o.color ?? (scarecrow ? 0x805034 : 0x9d8165);
    block(0, 0, 0, 0.059, 1.347, 0.057, dark, 3);
    taper(0, 0, 0, 0.321, 0.271, 0.212, 0.183, 0.075, 0x563323, 3, 9);
    taper(0, 0.561, 0, 0.239, 0.166, 0.156, 0.139, 0.271, c, 15, 10);
    taper(0, 0.832, 0, 0.156, 0.139, 0.234, 0.171, 0.344, c, 15, 10);
    taper(0, 1.176, 0, 0.234, 0.171, 0.076, 0.061, 0.194, c, 15, 10);
    if (scarecrow) {
      block(0, 1.229, 0, 1.28, 0.068, 0.072, 0x904725, 3);
      oval(0, 1.474, 0, 0.161, 0.192, 0.159, ash, 15, 9);
      for (const s of sides) oval(s * 0.057, 1.526, 0.145, 0.013, 0.017, 0.011, dark);
      taper(0, 1.607, 0, 0.28, 0.28, 0, 0, 0.237, 0xb88847, 15, 9);
    }
  }
}

export function drawCurio(g, o, near) {
  if (o.id >= 0x20ee && gardenProp(g, o, near)) return true;
  if (o.name === 'serpent pillar') {
    const { x, y, z } = o;
    const h = Math.max(1.35, (o.height || 40) / 7);
    const c = o.color ?? 0x6a8e83;
    const rings = near ? 16 : 8;
    turned(
      g,
      x,
      y,
      z,
      [
        [0, 0.426, dark],
        [0.12, 0.42, trim],
        [0.21, 0.37, c],
        [0.35, 0.271, tint(c, 0.77)],
        [h - 0.44, 0.221, c],
        [h - 0.31, 0.371, trim],
        [h - 0.233, 0.381, c],
        [h, 0.272, c],
      ],
      4,
      rings,
    );
    if (near) {
      const { link, oval } = rig(g, x, y, z);
      let prev;
      for (let i = 0; i <= 36; i++) {
        const t = i / 36,
          a = t * tau * 2.5;
        const current = [
          Math.sin(a) * (0.29 - t * 0.044),
          0.38 + (h - 0.88) * t,
          Math.cos(a) * (0.29 - t * 0.044),
        ];
        if (prev) link(prev, current, 0.036 + 0.034 * t, 0.039 + 0.034 * t, 0xcca15a, 16, 6);
        prev = current;
      }
      oval(...prev, 0.116, 0.157, 0.125, trim, 16, 9);
    }
    return true;
  }
  if (o.name?.startsWith('wall_safe_')) {
    const { block, taper, link } = rig(g, o.x, o.y, o.z, o.name.endsWith('south') ? 0 : Math.PI / 2);
    block(0, 0, 0, 0.557, 0.463, 0.235, o.color ?? metal, 16);
    block(0, 0.043, 0.116, 0.451, 0.367, 0.034, 0x343a3e, 16);
    link([0, 0.23, 0.127], [0, 0.23, 0.179], 0.089, 0.071, trim, 16, 10);
    link([0, 0.23, 0.179], [0, 0.23, 0.18], 0.071, 0, ash, 16, 10);
    taper(0.151, 0.127, 0.144, 0.022, 0.023, 0.022, 0.023, 0.183, trim, 16, 7);
    return true;
  }
  const kind = styles.get(o.id);
  if (!kind || (!o.serial && !o.name)) return false;
  const { x, y, z } = o;
  if (!near) {
    if (o.serial || o.height > 3 || g.remaining > 1600) {
      const tall = kind === 'scarecrow' || kind === 'dress';
      g.cone(x, y, z, 0.174, 0.121, tall ? 1.32 : 0.151, o.color ?? 0x957958, 6, 1, 15);
    }
    return true;
  }
  const r = rig(g, x, y + 0.009, z, 0.31);
  if (kind === 'draught') potionGlass(g, o, o.color ?? (o.id === 0xf7d ? 0x883137 : 0xb03d24));
  else if (['rune', 'scale', 'fragment'].includes(kind)) relic(r, kind, o);
  else if (['wing', 'feather', 'coral', 'fish', 'shell'].includes(kind)) talisman(r, kind);
  else if (['logs', 'sticks', 'ingot', 'egg', 'roll', 'soil', 'mound', 'brush', 'stew'].includes(kind))
    stock(r, o, kind);
  else display(r, kind, o);
  return true;
}
