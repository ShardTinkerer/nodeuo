import { rig, tint } from './diorama-craft.js';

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
function bag(r, o) {
  const { taper, block, link } = r,
    hide = o.color ?? 0x895032;
  if (o.name === 'backpack') {
    block(0, 0, 0, 0.49, 0.48, 0.28, hide, 15);
    block(0, 0.29, 0.118, 0.512, 0.225, 0.124, tint(hide, 1.26), 15);
    block(0, 0.03, 0.172, 0.39, 0.188, 0.09, tint(hide, 0.78), 15);
    link([-0.102, 0.473, 0], [0, 0.57, 0], 0.021, 0.021, dark);
    link([0.102, 0.473, 0], [0, 0.57, 0], 0.021, 0.021, dark);
    for (const s of [-1, 1]) {
      block(s * 0.125, 0.158, 0.22, 0.059, 0.207, 0.023, dark, 15);
      block(s * 0.125, 0.232, 0.235, 0.073, 0.056, 0.02, brass, 16);
      link([s * 0.129, 0.07, -0.139], [s * 0.158, 0.374, -0.239], 0.031, 0.037, dark);
    }
    return;
  }
  taper(0, 0, 0, 0.19, 0.175, 0.237, 0.217, 0.132, hide, 15, 8);
  taper(0, 0.131, 0, 0.237, 0.217, 0.08, 0.07, 0.159, hide, 15, 8);
  taper(0, 0.29, 0, 0.072, 0.062, 0.141, 0.129, 0.093, tint(hide, 1.15), 15, 7);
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
  if (!gem && !scroll && !supplies.test(name)) return false;
  if (!near && !o.serial && !/campfire|embers|hay|corpse/.test(name)) return true;
  const r = rig(
    g,
    x,
    y + 0.012,
    z,
    id % 2 ? 0.42 : -0.74,
    name === 'pouch' ? 0.67 : name === 'pitcher' ? 1.65 : 1,
  );
  const { oval, taper, link, block } = r;
  if (gem) {
    const c = color ?? stones[Object.keys(stones).find((k) => name.includes(k))] ?? 0x92d6d6;
    taper(0, 0, 0, 0.028, 0.028, 0.135, 0.119, 0.099, c, 31, 7);
    taper(0, 0.099, 0, 0.135, 0.119, 0.071, 0.072, 0.065, tint(c, 1.23), 31, 7);
  } else if (scroll) {
    block(0, 0.025, 0, 0.415, 0.018, 0.222, 0xe5cf93, 15);
    for (const s of [-1, 1])
      link([-0.236, 0.065, s * 0.132], [0.236, 0.065, s * 0.132], 0.061, 0.061, 0xf5dfaa, 15, 8);
    block(0, 0.042, 0, 0.043, 0.01, 0.231, color ?? 0x9b2f27);
    taper(0, 0.053, 0, 0.048, 0.048, 0.046, 0.046, 0.013, brass, 16);
  } else if (/^(?:bag|pouch|sack|backpack)$/.test(name)) bag(r, o);
  else if (/mug|pitcher|goblet/.test(name)) cup(r, name, color ?? (name === 'goblet' ? brass : 0xaba39a));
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
  } else {
    const c =
      color ??
      (/pearl/.test(name)
        ? 0x26263b
        : /moss/.test(name)
          ? 0xa43225
          : /garlic|silk/.test(name)
            ? 0xe3dbc6
            : /nightshade/.test(name)
              ? 0x67377e
              : /ash/.test(name)
                ? 0xedbf33
                : 0xb48353);
    for (let i = 0; i < 4; i++)
      oval(
        0.094 * Math.sin(i * 2),
        i === 3 ? 0.123 : 0.061,
        0.083 * Math.cos(i * 2),
        0.069,
        0.062,
        0.061,
        c,
        /pearl/.test(name) ? 31 : 15,
        5,
      );
  }
  return true;
}
