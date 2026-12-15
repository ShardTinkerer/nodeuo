import { rig, tint } from './diorama-craft.js';

const east = Math.PI / 2,
  oak = 0x77462e,
  brass = 0xcb9b4f,
  gold = 0xf3cb77,
  wood = 0x502e20,
  ink = 0x2b2827;
const westWall = new Set([
  0xea1, 0xea4, 0xea8, 0xeaa, 0xeab, 0xeae, 0xeaf, 0xec8, 0xec9, 0x2418, 0xfd7, 0xfd8, 0xfdb, 0xfdc, 0xfdf,
  0xfe0, 0xfe3, 0xfe4, 0x435, 0x12e1, 0x160d,
]);

function trophy({ taper, oval, link, block, tri }, type, near) {
  const fur = [0x72412c, 0x925c37, 0x738a83, 0x493a36, 0x6a7645, 0xe2d6b7, 0x88816a][type];
  taper(0, 0, -0.339, 0.111, 0.041, 0.37, 0.041, 0.231, oak, 3, 4);
  block(0, 0.222, -0.339, 0.742, 0.425, 0.082, oak, 3);
  taper(0, 0.643, -0.339, 0.37, 0.041, 0.169, 0.041, 0.177, oak, 3, 4);
  block(0, 0.088, -0.292, 0.253, 0.061, 0.012, brass, 16);
  if (type === 2) {
    oval(-0.059, 0.436, -0.185, 0.238, 0.115, 0.104, fur, 26, 8);
    tri([0.124, 0.435, -0.173], [0.283, 0.54, -0.174], [0.283, 0.326, -0.174], 0x835335, 15);
    block(-0.201, 0.449, -0.092, 0.029, 0.03, 0.021, ink);
    return;
  }
  const deer = type === 1;
  oval(0, 0.502, -0.173, 0.185, 0.21, 0.206, fur, 27, near ? 8 : 5);
  oval(0, 0.445, 0.012, 0.124, 0.088, deer ? 0.209 : 0.132, tint(fur, 1.31), 27, 6);
  if (!near) return;
  oval(0, 0.455, deer ? 0.182 : 0.111, 0.064, 0.043, 0.039, ink, 17, 6);
  for (const s of [-1, 1]) {
    oval(s * 0.094, 0.546, -0.004, 0.026, 0.022, 0.021, ink, 16, 5);
    taper(s * 0.124, 0.639, -0.151, 0.072, 0.054, 0, 0, 0.132, fur, 27, 6, s * 0.092);
    if (type === 4 || type === 6)
      taper(s * 0.116, 0.394, 0.071, 0.036, 0.034, 0, 0, 0.14, 0xdac497, 16, 6, 0.035 * s);
    if (deer) {
      link([s * 0.061, 0.626, -0.187], [s * 0.279, 0.814, -0.139], 0.031, 0.026, 0xd5b17b, 16);
      link([s * 0.279, 0.813, -0.139], [s * 0.328, 1.045, -0.098], 0.026, 0, 0xd5b17b, 16);
      link([s * 0.278, 0.815, -0.139], [s * 0.203, 0.997, -0.106], 0.021, 0, 0xd5b17b, 16);
    }
  }
}

function picture({ block, quad, tri }, o, near) {
  const portrait = /portrait/.test(o.name);
  const c = o.color ?? (portrait ? 0x733e35 : 0x355369);
  block(0, 0, -0.346, 0.982, 0.896, 0.116, oak, 3);
  block(0, 0.034, -0.289, 0.917, 0.823, 0.029, brass, 16);
  block(0, 0.066, -0.268, 0.842, 0.754, 0.019, c, 15);
  if (!near) return;
  // Flat artwork mounted just inside the moulding. All coordinates remain
  // local to one wall tile, including the low-relief gilded inlay.
  const panel = (x, y, w, h, col, z) =>
    quad([x - w, y - h, z], [x + w, y - h, z], [x + w, y + h, z], [x - w, y + h, z], col, 15);
  const disc = (x, y, r, col, z) => {
    const p = (a) => [x + Math.cos(a) * r, y + Math.sin(a) * r, z];
    for (let i = 0; i < 12; i++) tri([x, y, z], p((i * Math.PI) / 6), p(((i + 1) * Math.PI) / 6), col, 15);
  };
  if (portrait) {
    disc(0.001, 0.543, 0.224, brass, -0.254);
    disc(0.001, 0.543, 0.201, 0x442f30, -0.249);
    panel(0, 0.349, 0.068, 0.075, 0xb78056, -0.247);
    disc(0.013, 0.492, 0.114, 0xd2a276, -0.241);
    disc(-0.025, 0.604, 0.102, 0x33262b, -0.237);
    quad(
      [-0.294, 0.079, -0.235],
      [-0.194, 0.308, -0.235],
      [0.166, 0.308, -0.235],
      [0.311, 0.079, -0.235],
      0x203547,
      15,
    );
    tri([-0.161, 0.331, -0.23], [0.144, 0.331, -0.23], [0.006, 0.169, -0.23], 0xe9dcc1, 15);
    panel(0.081, 0.524, 0.014, 0.009, ink, -0.224);
  } else {
    disc(0.184, 0.622, 0.092, gold, -0.256);
    panel(0, 0.179, 0.418, 0.109, 0x477785, -0.254);
    for (let i = 0; i < 3; i++) {
      const x = -0.411 + i * 0.262;
      tri(
        [x, 0.239, -0.246],
        [x + 0.132, 0.602 - 0.088 * i, -0.246],
        [x + 0.297, 0.239, -0.246],
        0x263e47,
        15,
      );
    }
    panel(-0.071, 0.366, 0.154, 0.08, 0xb49571, -0.235);
    for (const s of [-1, 1]) {
      const x = -0.071 + 0.121 * s;
      panel(x, 0.467, 0.043, 0.119, 0xd6b384, -0.229);
      tri([x - 0.071, 0.577, -0.224], [x, 0.722, -0.224], [x + 0.071, 0.577, -0.224], 0x9f4331, 15);
    }
    panel(-0.071, 0.339, 0.038, 0.053, ink, -0.214);
    for (let i = 0; i < 3; i++)
      panel(0.139 + 0.053 * Math.sin(i), 0.127 + i * 0.046, 0.103 - 0.014 * i, 0.005, gold, -0.22);
  }
  block(0, 0.016, -0.271, 0.192, 0.038, 0.026, gold, 16);
}

function tapestry({ block, link, quad }, o, near) {
  const plain = o.name.includes('curtain');
  const c = o.color ?? (plain ? 0x7d3139 : 0x213f5b);
  link([-0.503, 1.64, -0.301], [0.503, 1.64, -0.301], 0.028, 0.028, brass, 16, 6);
  const folds = near ? 12 : 2;
  for (let i = 0; i < folds; i++) {
    const a = i / folds - 0.5,
      b = (i + 1) / folds - 0.5;
    const z1 = i % 2 ? -0.289 : -0.318,
      z2 = i % 2 ? -0.318 : -0.289;
    quad([a, 0.025, z1], [a, 1.661, z1], [b, 1.661, z2], [b, 0.025, z2], i % 2 ? tint(c, 0.83) : c, 15);
  }
  if (!near) return;
  for (const y of [0.071, 0.113, 1.545]) block(0, y, -0.286, 0.999, 0.014, 0.008, brass, 15);
  if (plain) return;
  for (let i = 0; i < 8; i++) {
    const p = (u, r) => [Math.cos((u * Math.PI) / 4) * r, 0.836 + Math.sin((u * Math.PI) / 4) * r, -0.279];
    quad(p(i, 0.078), p(i + 0.52, 0.161), p(i, i % 2 ? 0.279 : 0.379), p(i - 0.52, 0.161), gold, 15);
  }
}

function harp({ link, block, oval }, near) {
  block(0, 0, 0, 0.714, 0.114, 0.279, oak, 3);
  link([-0.29, 0.069, 0], [-0.29, 1.42, 0], 0.065, 0.047, oak, 3, 7);
  link([-0.29, 0.101, 0], [0.331, 1.306, 0], 0.137, 0.061, oak, 3, 7);
  link([-0.299, 1.368, 0], [0.012, 1.239, 0], 0.061, 0.059, oak, 3, 7);
  link([0.012, 1.239, 0], [0.346, 1.319, 0], 0.06, 0.044, oak, 3, 7);
  if (!near) return;
  for (let i = 0; i < 13; i++) {
    const x = -0.207 + i * 0.038;
    const top = x < 0.012 ? 1.234 - (x - 0.012) * 0.411 : 1.234 + (x - 0.012) * 0.24;
    link([x, 0.1 + 1.94 * (x + 0.29), 0], [x, top, 0], 0.005, 0.004, i % 3 ? gold : brass, 16, 3);
    block(x, top, 0.048, 0.013, 0.024, 0.021, brass, 16);
  }
  for (const h of [0.159, 1.244, 1.449]) oval(-0.29, h, 0, 0.072, 0.053, 0.072, brass, 16, 6);
  block(0, 0.036, 0.14, 0.552, 0.029, 0.019, brass, 16);
}

function instrument({ taper, oval, block, link }, o, near) {
  const { name } = o;
  if (name === 'lute') {
    oval(-0.183, 0.104, 0, 0.215, 0.1, 0.152, oak, 3, 9);
    taper(-0.181, 0.175, 0, 0.183, 0.135, 0.18, 0.132, 0.011, 0xce934c, 3, 10);
    taper(-0.123, 0.186, 0, 0.046, 0.046, 0.046, 0.046, 0.005, ink, 3, 7);
    block(0.174, 0.121, 0, 0.469, 0.056, 0.069, wood, 3);
    block(0.412, 0.087, 0, 0.064, 0.093, 0.111, wood, 3);
    if (near)
      for (const d of [-0.021, -0.007, 0.007, 0.021])
        link([-0.24, 0.192, d], [0.396, 0.181, d], 0.003, 0.003, gold, 16, 3);
  } else {
    const drum = name === 'drum';
    const h = drum ? 0.365 : 0.082;
    taper(0, 0, 0, 0.179, 0.179, 0.239, 0.239, h, oak, 3, 10);
    taper(0, h, 0, 0.244, 0.244, 0.244, 0.244, 0.032, 0xdabb91, 15, 10);
    if (near)
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5;
        if (drum)
          link(
            [0.186 * Math.cos(a), 0, 0.186 * Math.sin(a)],
            [0.239 * Math.cos(a + 0.27), h, 0.239 * Math.sin(a + 0.27)],
            0.012,
            0.011,
            gold,
            15,
            4,
          );
        else block(0.215 * Math.cos(a), 0.044, 0.215 * Math.sin(a), 0.047, 0.031, 0.047, brass, 16);
      }
  }
}

function stand({ block, taper, quad, link }, o, near) {
  if (o.name !== 'sheet music') {
    taper(0, 0, 0, 0.312, 0.312, 0.081, 0.081, 0.091, oak, 3, 7);
    block(0, 0.062, 0, 0.079, 0.891, 0.081, oak, 3);
    block(0, 0.901, 0, 0.647, 0.072, 0.391, oak, 3);
    block(0, 0.969, 0.154, 0.611, 0.041, 0.054, brass, 16);
  }
  quad(
    [-0.271, 0.981, 0.118],
    [0.266, 0.981, 0.118],
    [0.266, 1.29, -0.109],
    [-0.271, 1.29, -0.109],
    0xe8d8ae,
    15,
  );
  if (near)
    for (let i = 0; i < 5; i++) {
      const y = 1.069 + i * 0.026,
        z = 0.063 - i * 0.019;
      link([-0.23, y, z], [0.226, y, z], 0.005, 0.005, ink, 0, 3);
    }
}

function spinet({ block }, id, near) {
  const keys = id === 0x63be || id === 0x63bf;
  block(0, 0.741, 0, 1, 0.331, 1, oak, 3);
  block(0, 1.062, 0, 1, 0.04, 1, brass, 16);
  block(0, 1.097, 0, 1, 0.051, 1, 0x543328, 3);
  const dx = id === 0x63be || id === 0x63c0 ? -0.366 : 0.366;
  block(dx, 0, keys ? 0.314 : -0.306, 0.143, 0.766, 0.143, oak, 3);
  if (!keys) return;
  block(0, 0.683, 0.366, 1, 0.082, 0.632, ink, 3);
  if (!near) return;
  block(dx, 0.109, 0.314, 0.165, 0.058, 0.164, brass, 16);
  block(0, 0.847, 0.502, 0.899, 0.15, 0.014, wood, 3);
  block(0, 0.892, 0.516, 0.166, 0.054, 0.019, brass, 16);
  for (const s of [-1, 1]) block(s * 0.341, 0.913, 0.515, 0.169, 0.018, 0.012, brass, 16);
  for (let i = 0; i < 10; i++) {
    const x = i * 0.1 - 0.45;
    block(x, 0.763, 0.584, 0.091, 0.032, 0.162, 0xe8dabc, 16);
    if (i % 7 !== 2 && i % 7 !== 6) block(x + 0.048, 0.788, 0.553, 0.036, 0.029, 0.096, ink, 16);
  }
}

export function drawOrnament(g, o, near) {
  const { id, x, y, z, name = '' } = o;
  if (id >= 0x1e60 && id <= 0x1e6d) {
    trophy(rig(g, x, y + 1.1, z, id >= 0x1e67 ? east : 0, 1, true), (id - 0x1e60) % 7, near);
  } else if (/painting|portrait/.test(name)) {
    picture(rig(g, x, y + (o.height <= 1 ? 1.12 : 0.022), z, westWall.has(id) ? east : 0), o, near);
  } else if (/tapestry|^curtains?$/.test(name)) {
    tapestry(rig(g, x, y, z, westWall.has(id) ? east : 0), o, near);
  } else if (name === 'standing harp' || name === 'lap harp') {
    harp(rig(g, x, y, z, -0.19, name === 'lap harp' ? 0.54 : 1), near);
  } else if (name === 'lute' || name === 'drum' || name === 'tambourine') {
    instrument(rig(g, x, y, z, id % 2 ? -0.662 : 0.832), o, near);
  } else if (name === 'music stand' || name === 'sheet music' || name.includes('bookstand')) {
    stand(rig(g, x, y, z, id === 0xebb || id === 0xebf ? east : 0), o, near);
  } else if (id >= 0x63be && id <= 0x63c2) {
    spinet(rig(g, x, y, z), id, near);
  } else return false;
  return true;
}
