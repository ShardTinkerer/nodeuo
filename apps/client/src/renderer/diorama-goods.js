import { rig, tint } from './diorama-craft.js';
import { turned, gemstone } from './diorama-glass.js';
import { drawReagent } from './diorama-reagents.js';

const brass = 0xd6ac61,
  metal = 0x5c605f,
  dark = 0x43281c;
const stones = {
  sapphire: 0x418ee5,
  emerald: 0x43c986,
  rub: 0xed3a55,
  citrine: 0xe8c13a,
  amethyst: 0x9656df,
  tourmaline: 0x55beac,
  amber: 0xe08923,
  diamond: 0xb8e6f4,
};
const supplies =
  /^(bag|pouch|backpack|sack|goblet|mug|pitcher|apple|pear|lemon|peach|orange|bread loa|scroll|campfire|embers|corpse|black pearl|blood moss|garlic|ginseng|mandrake root|nightshade|spider'?s silk|sulfurous ash|hay$|sheaf of hay)/;
function bag(g, r, o, angle, scale) {
  const { taper, block, link, oval } = r,
    hide = o.color ?? 0x895032;
  if (o.name === 'backpack') {
    turned(
      g,
      o.x,
      o.y + 0.006,
      o.z,
      [
        [0, 0.215, tint(hide, 0.67)],
        [0.061, 0.262, hide],
        [0.35, 0.249, tint(hide, 1.12)],
        [0.425, 0.237, tint(hide, 1.18)],
        [0.475, 0.187, tint(hide, 1.25)],
        [0.49, 0.075, tint(hide, 1.31)],
      ],
      15,
      12,
      0.65,
      angle,
    );
    oval(0, 0.369, 0.114, 0.248, 0.123, 0.093, tint(hide, 1.26), 15, 10);
    oval(0, 0.125, 0.141, 0.204, 0.112, 0.086, tint(hide, 0.78), 15, 10);
    link([-0.102, 0.473, 0], [0, 0.57, 0], 0.021, 0.021, dark);
    link([0.102, 0.473, 0], [0, 0.57, 0], 0.021, 0.021, dark);
    for (const s of [-1, 1]) {
      block(s * 0.125, 0.136, 0.182, 0.052, 0.269, 0.029, dark, 15);
      block(s * 0.125, 0.232, 0.196, 0.073, 0.056, 0.02, brass, 16);
      block(s * 0.125, 0.243, 0.207, 0.045, 0.033, 0.008, dark, 15);
      link([s * 0.125, 0.232, 0.211], [s * 0.125, 0.266, 0.211], 0.007, 0.007, brass, 16, 5);
      link([s * 0.129, 0.07, -0.139], [s * 0.158, 0.374, -0.239], 0.031, 0.037, dark);
    }
    return;
  }
  turned(
    g,
    o.x,
    o.y + 0.012,
    o.z,
    [
      [0, 0.149, tint(hide, 0.63)],
      [0.051, 0.216, tint(hide, 0.85)],
      [0.126, 0.24, hide],
      [0.218, 0.196, tint(hide, 1.11)],
      [0.292, 0.082, tint(hide, 0.77)],
    ].map(([h, r, c]) => [h * scale, r * scale, c]),
    15,
    12,
    0.92,
    angle,
  );
  taper(0, 0.29, 0, 0.072, 0.062, 0.141, 0.129, 0.093, tint(hide, 1.15), 15, 10);
  taper(0, 0.383, 0, 0.113, 0.104, 0.107, 0.098, 0.002, tint(hide, 0.36), 15, 10);
  taper(0, 0.275, 0, 0.104, 0.091, 0.092, 0.08, 0.038, brass, 15, 8);
  for (const s of [-1, 1]) link([0, 0.31, 0.072], [s * 0.087, 0.179, 0.182], 0.017, 0.009, brass, 15);
}
function cup({ taper, link }, name, c) {
  const mug = name !== 'goblet';
  if (!mug) {
    taper(0, 0, 0, 0.085, 0.085, 0.018, 0.018, 0.047, c, 16, 8);
    taper(0, 0.039, 0, 0.018, 0.018, 0.025, 0.025, 0.11, c, 16);
  }
  const h = mug ? 0.017 : 0.143;
  taper(0, h, 0, 0.075, 0.075, 0.107, 0.107, 0.155, c, 16, 9);
  taper(0, h + 0.155, 0, 0.108, 0.108, 0.11, 0.11, 0.015, brass, 16, 9);
  taper(0, h + 0.17, 0, 0.095, 0.095, 0.094, 0.094, 0.002, 0x552221, 0, 9);
  if (mug) for (const y of [0.044, 0.146]) link([0.08, y, 0], [0.178, 0.099, 0], 0.021, 0.017, c, 16);
}
function fallen({ oval, link, block }, o) {
  // A corpse is a container with body id in Amount, never a stack.
  const cloak = o.color ?? 0x736351;
  oval(0, 0.149, 0, 0.318, 0.16, 0.51, cloak, 15);
  oval(0, 0.164, -0.567, 0.166, 0.154, 0.193, 0xb49b7b, 15);
  block(0, 0.265, -0.602, 0.199, 0.037, 0.048, dark);
  for (const s of [-1, 1]) {
    link([s * 0.202, 0.167, -0.271], [s * 0.352, 0.074, 0.221], 0.095, 0.071, cloak, 15);
    link([s * 0.118, 0.124, 0.236], [s * 0.163, 0.079, 0.704], 0.139, 0.083, 0x473b30, 15);
    block(s * 0.163, 0.029, 0.706, 0.16, 0.171, 0.19, dark, 15);
  }
  block(0, 0.28, -0.04, 0.444, 0.045, 0.112, dark, 15);
  block(0, 0.322, -0.04, 0.095, 0.017, 0.089, brass, 16);
}
function campfire({ oval, link, taper }, lit, near) {
  for (let i = 0; i < 9; i++) {
    const u = Math.sin(i * 0.698),
      v = Math.cos(i * 0.698);
    if (near) oval(u * 0.397, 0.063, v * 0.397, 0.124, 0.086, 0.129, metal, 4, 5);
    if (i % 2 === 0) link([u * 0.323, 0.059, v * 0.323], [0, 0.232, 0], 0.069, 0.052, 0x563321, 20);
    const h = 0.208 + 0.169 * (i % 3);
    if (lit)
      taper(
        u * 0.15,
        0.124,
        v * 0.15,
        0.14,
        0.12,
        0,
        0,
        h,
        i % 2 ? 0xff8423 : 0xffc054,
        30,
        5,
        -u * 0.13,
        -v * 0.14,
      );
  }
  taper(0, 0.01, 0, 0.34, 0.34, 0.29, 0.29, 0.097, 0xc04316, 30, 10);
}
export function smallGoods(g, o, near) {
  const { x, y, z, id, name = '', color } = o;
  const gem = id >= 0xf0f && id <= 0xf30,
    scroll = (id >= 0x1f2d && id <= 0x1f72) || name.startsWith('scroll');
  if (!gem && !scroll && !(id >= 0xf7a && id <= 0xf8d) && !supplies.test(name)) return false;
  if (gem) {
    if (near || o.serial || g.remaining > 1600)
      gemstone(g, o, color ?? stones[Object.keys(stones).find((k) => name.includes(k))] ?? 0x92d6d6, near);
    return true;
  }
  if (drawReagent(g, o, near)) return true;
  if (!scroll && !supplies.test(name)) return false;
  // Keep the outline of market goods without spending the live item reserve.
  if (!near && !o.serial && !/campfire|embers|hay|corpse/.test(name)) {
    if (g.remaining <= 1600) return true;
    if (scroll) g.box(x, y + 0.014, z, 0.419, 0.074, 0.242, 0xe5cf93, 1, 15);
    else if (/^(bag|pouch|backpack|sack)/.test(name))
      g.cone(x, y, z, 0.222, 0.146, name.startsWith('sack') ? 0.435 : 0.342, color ?? 0x895032, 6, 1, 15);
    else if (/mug|pitcher|goblet/.test(name)) g.cone(x, y, z, 0.083, 0.131, 0.29, color ?? brass, 5, 1, 16);
    else if (name.startsWith('bread')) g.box(x, y, z, 0.534, 0.185, 0.296, 0xc88537, 1, 15);
    else if (/apple|pear|lemon|peach|orange/.test(name))
      g.cone(
        x,
        y,
        z,
        0.112,
        0.085,
        0.192,
        /apple/.test(name) ? 0xc83522 : /pear/.test(name) ? 0x9bba44 : 0xe4aa37,
        5,
        1,
        15,
      );
    else return false;
    return true;
  }
  const angle = id % 2 ? 0.42 : -0.74;
  const scale = name === 'pouch' ? 0.67 : name === 'pitcher' ? 1.65 : 1;
  const r = rig(g, x, y + 0.012, z, angle, scale);
  const { oval, taper, link, block } = r;
  if (scroll) {
    block(0, 0.025, 0, 0.415, 0.018, 0.222, 0xe5cf93, 15);
    for (const s of [-1, 1])
      link([-0.236, 0.065, s * 0.132], [0.236, 0.065, s * 0.132], 0.061, 0.061, 0xf5dfaa, 15, 8);
    block(0, 0.042, 0, 0.043, 0.01, 0.231, color ?? 0x9b2f27);
    taper(0, 0.053, 0, 0.048, 0.048, 0.046, 0.046, 0.013, brass, 16);
  } else if (/^(?:bag|pouch|sack|backpack)$/.test(name)) {
    if (near) bag(g, r, o, angle, scale);
    else
      taper(
        0,
        0,
        0,
        0.206,
        0.159,
        0.134,
        0.132,
        name === 'backpack' ? 0.452 : 0.299,
        color ?? 0x895032,
        15,
        7,
      );
  } else if (/mug|pitcher|goblet/.test(name)) cup(r, name, color ?? (name === 'goblet' ? brass : 0xaba39a));
  else if (name === 'corpse') fallen(r, o);
  else if (name === 'campfire' || name === 'embers') campfire(r, name === 'campfire', near);
  else if (/hay/.test(name)) {
    block(0, 0.01, 0, 0.694, 0.5, 0.5, 0xb99545, 15);
    for (const s of [-1, 1]) block(s * 0.2, 0, 0, 0.037, 0.522, 0.509, 0x64482a, 15);
  } else if (name.startsWith('bread')) {
    oval(0, 0.118, 0, 0.31, 0.116, 0.148, 0xc88537, 15, 8);
    for (let i = -1; i <= 1; i++)
      link([i * 0.137 - 0.032, 0.215, -0.07], [i * 0.137 + 0.031, 0.221, 0.07], 0.016, 0.01, 0xffd385, 15);
  } else if (/apple|pear|lemon|peach|orange/.test(name)) {
    oval(
      0,
      0.104,
      0,
      0.113,
      0.108,
      0.113,
      /apple/.test(name) ? 0xc83522 : /pear/.test(name) ? 0x9bba44 : 0xe4aa37,
      15,
    );
    link([0, 0.179, 0], [0.043, 0.252, 0], 0.013, 0.009, dark);
    oval(-0.043, 0.217, 0, 0.071, 0.015, 0.04, 0x527436, 15, 5);
  } else return false;
  return true;
}
