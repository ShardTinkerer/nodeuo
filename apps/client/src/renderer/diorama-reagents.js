import { rig, tint } from './diorama-craft.js';
import { turned } from './diorama-glass.js';

// A loose reagent should still be distinguishable from its shape after a
// shard applies a custom hue. Keep counts bounded independently of amount.
const kinds = [
  [0xf7a, 'black pearl', 0x342f50],
  [0xf7b, 'blood moss', 0xa63431],
  [0xf84, 'garlic', 0xeee0c2],
  [0xf85, 'ginseng', 0xd1ae70],
  [0xf86, 'mandrake root', 0xa57044],
  [0xf88, 'nightshade', 0x652883],
  [0xf8c, 'sulfurous ash', 0xe8c13b],
  [0xf8d, "spider's silk", 0xebece5],
];
const entries = new Map(kinds.map((row) => [row[0], row]));
const signs = [-1, 1];
const green = 0x527547;

function roots({ link, quad }, c, fingers) {
  const end = fingers ? 0.053 : 0.102;
  link([0, 0.12, -0.069], [0, 0.074, end], 0.098, 0.073, c, 15, 8);
  link([0, 0.12, -0.069], [0, 0.153, -0.14], 0.098, 0.032, tint(c, 1.3), 15, 8);
  for (const s of signs) {
    link([0, 0.071, end], [0.076 * s, 0.071, 0.195], 0.046, 0.028, c, 15, 6);
    link([0.076 * s, 0.071, 0.195], [0.138 * s, 0.031, 0.244], 0.028, 0, tint(c, 1.32), 15, 5);
    if (fingers) {
      link([0, 0.101, -0.059], [0.148 * s, 0.067, -0.035], 0.039, 0.031, tint(c, 1.16), 15, 5);
      link([0.148 * s, 0.067, -0.035], [0.21 * s, 0.022, -0.102], 0.031, 0, c, 15, 5);
    }
    quad(
      [0, 0.154, -0.135],
      [s * 0.022, 0.241, -0.184],
      [s * 0.205, 0.23, -0.23],
      [s * 0.089, 0.167, -0.202],
      green,
      15,
    );
  }
}

function silk({ link }, c) {
  // Overlapping coils on a small wooden spindle.
  link([-0.221, 0.103, 0], [0.221, 0.103, 0], 0.04, 0.04, 0x966b40, 3, 7);
  for (let i = -3; i <= 3; i++) {
    const x = i * 0.037,
      r = 0.109 - 0.003 * i * i;
    link([x - 0.027, 0.103, 0], [x + 0.026, 0.103, 0], r, r - 0.004, tint(c, i % 2 ? 0.83 : 1), 15, 10);
  }
  for (const s of signs) {
    link([s * 0.135, 0.103, 0], [s * 0.176, 0.103, 0], 0.081, 0.04, c, 15, 8);
    link([s * 0.221, 0.103, 0], [s * 0.224, 0.103, 0], 0.041, 0, 0xc79962, 3, 7);
  }
  link([0.087, 0.08, 0.047], [0.128, 0.008, 0.179], 0.011, 0.009, c, 15, 4);
  link([0.128, 0.008, 0.179], [-0.091, 0.011, 0.219], 0.009, 0.006, c, 15, 4);
}

export function drawReagent(g, o, near) {
  const row =
    entries.get(o.id) ??
    kinds.find(([, label]) => o.name?.startsWith(label)) ??
    (o.name?.startsWith('spiders silk') ? entries.get(0xf8d) : undefined);
  if (!row) return false;
  const [id, , base] = row;
  const c = o.color ?? base;
  const { x, y, z } = o;
  if (!near) {
    if (o.serial || g.remaining > 1600)
      g.cone(x, y + 0.01, z, 0.174, 0.096, 0.138, c, 6, 1, id === 0xf7a ? 31 : 15);
    return true;
  }
  const r = rig(g, x, y + 0.008, z, id % 2 ? -0.5 : 0.322);
  const { oval, taper, link, tri } = r;
  if (id === 0xf7a) {
    const n = o.amount > 10 ? 3 : o.amount > 1 ? 2 : 1,
      rad = n === 1 ? 0.135 : 0.096;
    for (let i = 0; i < n; i++) {
      const px = x + (n === 1 ? 0 : Math.sin(i * 2.094) * 0.111);
      const pz = z + (n === 1 ? 0 : Math.cos(i * 2.094) * 0.111);
      turned(
        g,
        px,
        y + 0.005,
        pz,
        [
          [0, rad * 0.36, tint(c, 0.69)],
          [rad * 0.5, rad * 0.89, c],
          [rad, rad, c],
          [rad * 1.6, rad * 0.8, tint(c, 1.5)],
          [rad * 1.91, rad * 0.31, tint(c, 2.1)],
        ],
        31,
        10,
      );
      g.cone(px + 0.32 * rad, y + rad * 1.83, pz + rad * 0.13, 0.017, 0.011, 0.013, 0xc0e2e7, 5, 1, 31);
    }
  } else if (id === 0xf7b) {
    for (let i = 0; i < 6; i++) {
      const a = i * 2.399,
        px = Math.sin(a) * 0.116,
        pz = Math.cos(a) * 0.094;
      oval(px, 0.056 + (i % 3) * 0.031, pz, 0.101, 0.066, 0.073, tint(c, 0.7 + i * 0.092), 15, 5);
      tri([px - 0.045, 0.122, pz], [px, 0.192, pz + 0.038], [px + 0.036, 0.12, pz], tint(c, 1.5), 15);
    }
  } else if (id === 0xf84) {
    for (let i = 0; i < 6; i++) {
      const v = Math.sin((i * Math.PI) / 3) * 0.077,
        w = Math.cos((i * Math.PI) / 3) * 0.077;
      oval(v, 0.092, w, 0.077, 0.09, 0.076, tint(c, i % 2 ? 0.88 : 1), 15, 6);
      taper(v, 0.118, w, 0.061, 0.06, 0.018, 0.017, 0.093, c, 15, 5, -v, -w, 0);
    }
    link([0, 0.179, 0], [0.056, 0.314, 0], 0.037, 0.011, 0x90a954, 15, 6);
  } else if (id === 0xf85 || id === 0xf86) roots(r, c, id === 0xf86);
  else if (id === 0xf88) {
    link([0, 0.041, 0.125], [0, 0.253, -0.057], 0.022, 0.013, green, 15);
    for (const s of signs) {
      tri([0, 0.195, -0.044], [s * 0.208, 0.152, 0.045], [s * 0.083, 0.076, 0.092], green, 15);
      tri([0, 0.195, -0.044], [s * 0.208, 0.152, 0.045], [s * 0.131, 0.234, 0.026], 0x81944f, 15);
      oval(s * 0.069, 0.074, -0.082, 0.068, 0.068, 0.068, tint(c, 0.69), 31, 7);
    }
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 0.4;
      oval(0.071 * Math.sin(a), 0.249, 0.07 * Math.cos(a) - 0.055, 0.064, 0.037, 0.054, tint(c, 1.4), 15, 5);
    }
    taper(0, 0.231, -0.055, 0.056, 0.056, 0.039, 0.037, 0.071, 0xedc063, 15, 8);
  } else if (id === 0xf8c) {
    taper(0, 0, 0, 0.177, 0.175, 0.211, 0.209, 0.105, 0xb36a40, 15, 10);
    taper(0, 0.104, 0, 0.211, 0.209, 0.175, 0.174, 0.009, 0xe7a674, 15, 10);
    taper(0, 0.113, 0, 0.174, 0.174, 0.037, 0.035, 0.099, c, 15, 10, 0.039);
    for (let i = 0; i < 4; i++)
      oval(
        Math.sin(i * 2) * 0.089,
        0.146,
        Math.cos(i * 2) * 0.087,
        0.038,
        0.035,
        0.036,
        tint(c, 1.19),
        15,
        4,
      );
  } else silk(r, c);
  return true;
}
