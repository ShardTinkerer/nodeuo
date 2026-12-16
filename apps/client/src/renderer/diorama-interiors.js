import { rig, tint } from './diorama-craft.js';
import { drawFurnishings } from './diorama-furnishings.js';
import { drawOrnament } from './diorama-ornaments.js';

const iron = 0x323535,
  brass = 0xc7964c,
  gild = 0xeec26c,
  oak = 0x704932;
const fabrics = [0x69302c, 0x293d54, 0x204c47, 0x54294c];
const palette = [0x733125, 0x355457, 0x33465a, 0x86552a, 0x67472c];

export function signGraphic(t) {
  return (t.id >= 0xb95 && t.id <= 0xc0e) || /signpost|\bsign$|bulletin board/.test(t.name);
}

// Service signs are usually supplied by the shard. If a graphic is
// placed on a static post, compose one sign, keeping the live service.
export function signs(g, objects) {
  const at = new Map();
  for (const t of objects) {
    const k = t.x + ',' + t.z + ',' + Math.round(7 * t.y);
    const slot = at.get(k) ?? {};
    if (/signpost/.test(t.name)) slot.post = t;
    else slot.board = t;
    at.set(k, slot);
  }
  for (const { post, board } of at.values()) {
    const start = g.count;
    const serial = board?.serial || post?.serial;
    const { x, y, z, id, name = '' } = post ?? board;
    const metal = /metal/.test(name);
    const colour = metal ? iron : oak,
      material = metal ? 16 : 3;
    const yaw = id % 2 ? Math.PI / 2 : 0;
    const { block, taper, link, tri, quad } = rig(g, x, y, z, yaw);
    const c = board?.color ?? post?.color ?? fabrics[id % 4];
    taper(-0.265, 0, 0, 0.146, 0.146, 0.102, 0.102, 0.23, 0x676056, 4, 7);
    block(-0.265, 0.215, 0, 0.103, 2.284, 0.111, colour, material);
    for (const h of [0.236, 2.176, 2.391])
      taper(-0.265, h, 0, 0.092, 0.092, 0.092, 0.092, 0.06, brass, 16, 6);
    taper(-0.265, 2.477, 0, 0.104, 0.104, 0, 0, 0.237, gild, 16, 6);
    block(0.148, 2.278, 0, 1.42, 0.091, 0.102, colour, material);
    link([-0.265, 1.924, 0], [0.09, 2.302, 0], 0.039, 0.028, colour, material, 6);
    const u = 0.312;
    const hung = g.count;
    for (const s of [-1, 1]) {
      block(u + s * 0.271, 2.092, 0, 0.036, 0.202, 0.048, iron, 16);
      block(u + s * 0.414, 1.449, 0, 0.048, 0.723, 0.116, brass, 16);
    }
    block(u, 1.469, 0, 0.834, 0.671, 0.093, c, 15);
    for (const h of [1.435, 2.102]) block(u, h, 0, 0.923, 0.057, 0.118, brass, 16);
    if (x * x + z * z > 361) {
      if (serial) g.mark(start, serial);
      continue;
    }
    const service = board?.name ?? '';
    for (const s of [-1, 1]) {
      const p = (a, b) => [u + a, 1.786 + b, 0.052 * s];
      if (/bank|merchant|barter|trader/.test(service)) {
        tri(p(-0.302, 0.102), p(0.302, 0.102), p(0, 0.248), gild, 16);
        for (const v of [-0.216, -0.074, 0.074, 0.216])
          quad(
            p(v - 0.028, 0.068),
            p(v + 0.028, 0.068),
            p(v + 0.028, -0.136),
            p(v - 0.028, -0.136),
            gild,
            16,
          );
        quad(p(-0.305, -0.18), p(0.305, -0.18), p(0.305, -0.211), p(-0.305, -0.211), gild, 16);
      } else if (/inn|tavern|brew/.test(service)) {
        quad(p(-0.174, -0.196), p(0.109, -0.196), p(0.148, 0.119), p(-0.213, 0.119), gild, 16);
        quad(p(-0.196, 0.148), p(0.135, 0.148), p(0.135, 0.19), p(-0.196, 0.19), 0xffedc4, 15);
        link(p(0.098, -0.11), p(0.236, 0.043), 0.025, 0.023, gild, 16, 4);
        link(p(0.236, 0.043), p(0.143, 0.095), 0.023, 0.022, gild, 16, 4);
      } else if (/healer/.test(service)) {
        quad(p(-0.043, -0.232), p(0.043, -0.232), p(0.043, 0.232), p(-0.043, 0.232), gild, 16);
        quad(p(-0.232, -0.043), p(0.232, -0.043), p(0.232, 0.043), p(-0.232, 0.043), gild, 16);
      } else {
        const ray = (j, r) => p(Math.cos((j * Math.PI) / 4) * r, Math.sin((j * Math.PI) / 4) * r);
        for (let i = 0; i < 8; i++) {
          const v = i % 2 ? 0.186 : 0.272;
          tri(ray(i - 0.5, 0.084), ray(i, v), ray(i + 0.5, 0.084), gild, 16);
          tri(ray(i - 0.5, 0.084), ray(i + 0.5, 0.084), p(0, 0), brass, 16);
        }
      }
    }
    g.hungSign?.(hung, y + 2.278, !!yaw);
    if (serial) g.mark(start, serial);
  }
}

function carpet(g, t) {
  const { x, y, z, id } = t;
  const { quad } = rig(g, x, y + 0.019, z);
  const woven = t.name === 'woven mat';
  const c = t.color ?? (woven ? 0xac8950 : fabrics[Math.floor((id - 0xabd) / 11) & 3]);
  quad([-0.5, 0, -0.5], [-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 0, -0.5], c, 15);
  if (x * x + z * z > 225) return;
  if (woven) {
    for (let i = 0; i < 6; i++) {
      const d = i / 6 - 0.466;
      quad(
        [-0.5, 0.002, d],
        [-0.5, 0.002, d + 0.027],
        [0.5, 0.002, d + 0.027],
        [0.5, 0.002, d],
        tint(c, 0.73),
        15,
      );
    }
    return;
  }
  const thread = 0xbd905b;
  const diamond = (cx, cz, r, h, color) =>
    quad([cx - r, h, cz], [cx, h, cz + r], [cx + r, h, cz], [cx, h, cz - r], color, 15);
  diamond(0, 0, 0.414, 0.003, thread);
  diamond(0, 0, 0.377, 0.004, tint(c, 0.73));
  diamond(0, 0, 0.183, 0.005, thread);
  diamond(0, 0, 0.116, 0.006, tint(c, 1.31));
  for (const a of [-1, 1]) for (const b of [-1, 1]) diamond(a * 0.247, b * 0.247, 0.061, 0.003, thread);
  if (x * x + z * z < 49)
    for (let i = 0; i < 8; i++) {
      const p = (a, r) => [Math.cos((a * Math.PI) / 4) * r, 0.007, Math.sin((a * Math.PI) / 4) * r];
      quad(p(i, 0.131), p(i + 0.431, 0.181), p(i, i % 2 ? 0.263 : 0.33), p(i - 0.431, 0.181), thread, 15);
    }
}

// Keep detail local to the camera. Shelf contents and inlay do not
// affect the silhouette at distance.
export function detail(g, t, n) {
  const { x, y, z, id, name = '' } = t;
  const close = x * x + z * z < 144;
  if (/carpet|rug$|woven mat/.test(name) || (id >= 0xad2 && id <= 0xaf9 && !name)) {
    carpet(g, t);
    return true;
  }
  if ((id >= 0xf0f && id <= 0xf30) || (id >= 0x1085 && id <= 0x108b)) {
    if (!close) {
      g.cone(x, y + 0.009, z, 0.143, 0.113, 0.034, t.color ?? gild, 6, 1, 16);
      return true;
    }
    const { link, taper } = rig(g, x, y, z, id * 2.39);
    if (id >= 0x1085) {
      const r = name === 'bracelet' ? 0.113 : 0.228;
      const chain = (i) => [
        r * Math.sin((i * Math.PI) / 6) + 0.071,
        0.026,
        r * Math.cos((i * Math.PI) / 6) - 0.043,
      ];
      for (let i = 0; i < 12; i++) link(chain(i), chain(i + 1), 0.012, 0.012, gild, 16, 4);
    } else {
      const color =
        t.color ??
        (/emerald/.test(name)
          ? 0x21a379
          : /rub/.test(name)
            ? 0xd32a44
            : /sapphire/.test(name)
              ? 0x4c79d0
              : /amethyst/.test(name)
                ? 0x9259ae
                : 0xc2ece4);
      taper(0.218, 0.012, 0, 0.035, 0.035, 0.103, 0.096, 0.088, color, 16, 6);
      taper(0.218, 0.1, 0, 0.103, 0.096, 0.051, 0.041, 0.045, tint(color, 1.42), 16, 6);
    }
    return true;
  }
  if (drawFurnishings(g, t, close) || drawOrnament(g, t, close)) return true;
  if (
    !/book|counter|display case|armoire|wardrobe|chest of drawers|dresser|decorative shield|winch|fallen log/.test(
      name,
    )
  )
    return false;
  const { block, taper, link } = rig(g, x, y, z, id % 2 ? Math.PI / 2 : 0);
  if (/fallen log/.test(name)) {
    link([-0.53, 0.107, 0], [0.53, 0.152, 0], 0.167, 0.182, 0x543a27, 20, 7);
    link([0, 0.148, 0], [0.156, 0.335, 0.16], 0.06, 0.023, oak, 20, 5);
    return true;
  }
  if (/counter|display case/.test(name)) {
    const shop = name === 'display case';
    const h = (t.height || 3) / 7;
    // The glass lid and case occupy separate layers.
    if (shop && !t.height) {
      for (const s of [-1, 1]) {
        block(0, 0.248, 0.367 * s, 0.998, 0.041, 0.046, brass, 16);
        block(s * 0.46, 0, 0.367 * s, 0.044, 0.249, 0.044, brass, 16);
      }
    } else {
      block(0, 0.012, 0, 0.999, h - 0.076, shop ? 0.998 : 0.835, oak, 3);
      block(0, h - 0.065, 0, 1, 0.065, shop ? 1 : 0.933, shop ? 0x572a23 : 0x98603f, shop ? 15 : 3);
      if (close && h > 0.32)
        for (const d of [-1, 1]) {
          // The rim and recessed panel follow the true depth of the case.
          const face = (shop ? 0.5 : 0.418) * d;
          block(0, h * 0.27, face, 0.78, h * 0.41, 0.032, 0x4c3227, 3);
          if (g.remaining <= 56000) continue;
          block(0, h * 0.285, face + 0.015 * d, 0.683, h * 0.334, 0.024, 0x7d4a2e, 3);
          block(0, h - 0.08, face + d * 0.026, 0.927, 0.022, 0.03, brass, 16);
          block(0, 0.026, face, 0.985, 0.049, 0.079, 0x39211b, 3);
          taper(0, h * 0.358, face + 0.033 * d, 0.051, 0.021, 0.051, 0.021, 0.068, brass, 16, 6);
        }
    }
    return true;
  }
  if (/bookcase|bookshel|armoire|wardrobe|dresser|drawers/.test(name)) {
    const book = /book/.test(name);
    const h = Math.min(2.42, (t.height || 15) / 7);
    block(0, 0, -0.155, 0.985, h, 0.423, oak, 3);
    for (const u of [-0.442, 0.442]) block(u, 0, 0.077, 0.089, h, 0.282, 0x553320, 3);
    for (let i = 0; i <= 4; i++) {
      const v = (i * h) / 4;
      block(0, v, 0.116, 1, 0.062, 0.243, i % 2 ? oak : 0x744d2e, 3);
      if (i === 4) break;
      if (book && close)
        for (let j = 0; j < 7; j++)
          block(
            (j - 3) * 0.112,
            v + 0.062,
            0.118,
            0.098,
            h * (0.12 + 0.043 * Math.sin(5 * i + 2 * j + n)),
            0.156,
            palette[(j + 3 * i) % 5],
            15,
          );
      else if (!book) {
        block(0, v + 0.061, 0.118, 0.793, h / 4 - 0.067, 0.107, 0x845236, 3);
        block(0, v + h * 0.128, 0.181, 0.102, 0.057, 0.049, brass, 16);
      }
    }
    return true;
  }
  if (/book/.test(name)) {
    const cover = t.color ?? palette[id % 5];
    if (!close) {
      block(0, 0.008, 0, 0.341, 0.118, 0.426, cover, 15);
      return true;
    }
    block(0, 0.008, 0, 0.341, 0.018, 0.426, cover, 15);
    block(0, 0.026, 0, 0.318, 0.082, 0.408, 0xe3c99e, 15);
    block(0, 0.108, 0, 0.341, 0.018, 0.426, cover, 15);
    link([-0.157, 0.067, -0.212], [-0.157, 0.067, 0.212], 0.06, 0.06, cover, 15, 9);
    for (const sign of [-1, 1]) {
      link([-0.157, 0.067, 0.125 * sign], [-0.157, 0.067, 0.146 * sign], 0.063, 0.063, brass, 16, 9);
      block(0.133, 0.126, 0.175 * sign, 0.07, 0.006, 0.072, brass, 16);
    }
    taper(0.023, 0.126, 0, 0.081, 0.092, 0.081, 0.092, 0.006, brass, 16, 7);
    taper(0.023, 0.132, 0, 0.068, 0.08, 0.068, 0.08, 0.007, cover, 15, 7);
    block(0.076, 0.06, 0.24, 0.052, 0.023, 0.082, 0xb63d34, 15);
    return true;
  }
  if (/decorative shield/.test(name)) {
    const c = t.color ?? fabrics[id % 4],
      h = t.height <= 1 ? 1.12 : 0.022;
    taper(0, h, -0.265, 0.046, 0.039, 0.368, 0.06, 0.36, brass, 16, 4);
    block(0, h + 0.34, -0.265, 0.734, 0.483, 0.121, c, 15);
    block(0, h + 0.231, -0.184, 0.062, 0.533, 0.036, brass, 16);
    block(0, h + 0.487, -0.184, 0.472, 0.062, 0.034, brass, 16);
    return true;
  }
  if (name === 'winch') {
    for (const u of [-0.332, 0.332]) block(u, 0, 0, 0.084, 0.701, 0.286, oak, 3);
    link([-0.424, 0.504, 0], [0.423, 0.504, 0], 0.151, 0.151, iron, 16, 9);
    for (let j = -2; j <= 2; j++)
      link([0.101 * j - 0.045, 0.504, 0], [0.101 * j + 0.045, 0.504, 0], 0.187, 0.187, 0x9f7b50, 0, 8);
    return true;
  }
  return false;
}
