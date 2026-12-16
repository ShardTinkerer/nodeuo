import { FLAG_LIGHT_SRC } from '../shared/tiledata-flags.js';
import { rig, tint } from './diorama-craft.js';
import { gardenLampHeight } from './diorama-gardens.js';

const east = Math.PI / 2;
const iron = 0x3e3736,
  brass = 0xcda253,
  wood = 0x69402c,
  oak = 0x97633e,
  stone = 0x887f73;
const velvet = 0x732f37;
const brazierHeight = (id) => (id === 0x19aa ? 1.91 : id === 0x19bb || id === 0x1f2b ? 0.36 : 0.893);
const chandelier = /candelabra|candlabra/; // Unlit 0xa27 and 0xa29 use the short tiledata spelling.
const handLantern = /^(?:(?:red|blue|green|purple) )?lantern(?:_on|_off)?$/;
const handTorch = /^(?:torch|torch%es%)$/;
const enamel = {
  'red lantern': 0x9f4338,
  'blue lantern': 0x426e98,
  'green lantern': 0x477358,
  'purple lantern': 0x885380,
};
const holderHeight = (id, height) => (id === 0xa29 ? 15 / 7 : Math.max(0.69, (height || 5) / 7));

// The lit frames of a UO sconce are separate graphics. Unlit holders
// must stay dark. Static geometry never decides which lights are on.
export function furnishingLight({ x, y, z, id, name, flags, height, exhibit }) {
  if (!(flags & FLAG_LIGHT_SRC)) return null;
  if (exhibit === 'sconce') return { x, y: y + 0.851, z: z - 0.136, magic: false };
  const garden = gardenLampHeight(id);
  if (id === 0x1647 && name === 'light source') return { x, y: y + 0.19, z, magic: false };
  if (garden && name?.startsWith('lamp ')) return { x, y: y + garden, z, magic: false };
  let lift;
  if ((id >= 0x9fb && id <= 0xa0e) || name === 'wall torch' || name === 'wall sconce') lift = 0.55;
  else if (name === 'brazier' || (id >= 0xe31 && id <= 0xe33) || id === 0x19aa || id === 0x19bb)
    lift = brazierHeight(id) + 0.163;
  else if (name === 'oven' || name === 'fireplace') lift = 0.734;
  else if (chandelier.test(name)) lift = holderHeight(id, height);
  else if (name === 'hanging lantern' || handLantern.test(name)) lift = 0.31;
  else if (handTorch.test(name)) lift = 0.68;
  else if (name === 'paper lantern') lift = height >= 10 ? 1.123 : 0.31;
  else if (name === 'holiday candle' || name === 'candle of love') lift = 0.379;
  else return null;
  return { x, y: y + lift, z, magic: false };
}

function wax({ taper }, x, h, lit, near, c) {
  const n = near ? 7 : 4;
  taper(x, h - 0.04, 0, 0.082, 0.082, 0.063, 0.063, 0.046, brass, 16, n);
  taper(x, h, 0, 0.045, 0.045, 0.04, 0.04, 0.181, c, 15, n);
  if (near) taper(x, h + 0.181, 0, 0.007, 0.007, 0.005, 0.005, 0.034, iron, 16, 4);
  if (lit) taper(x, h + 0.193, 0, 0.039, 0.037, 0, 0, 0.127, 0xffbc53, 30, 6, 0.019);
}
function candles(r, o, near) {
  const { taper, link } = r;
  const multiple = chandelier.test(o.name);
  const lit = !!(o.flags & FLAG_LIGHT_SRC);
  const c = o.color ?? 0xf6e6c6;
  const h = multiple ? holderHeight(o.id, o.height) - 0.267 : 0.105;
  taper(0, 0, 0, 0.154, 0.154, 0.087, 0.087, 0.067, brass, 16, near ? 8 : 5);
  taper(0, 0.063, 0, 0.049, 0.049, 0.029, 0.029, h - 0.066, brass, 16, near ? 7 : 4);
  wax(r, 0, h, lit, near, c);
  if (!multiple) return;
  for (const s of [-1, 1]) {
    link([0, h - 0.284, 0], [0.213 * s, h - 0.211, 0], 0.022, 0.025, brass, 16, 5);
    link([0.211 * s, h - 0.219, 0], [0.241 * s, h - 0.09, 0], 0.026, 0.018, brass, 16, 5);
    wax(r, 0.241 * s, h - 0.061, lit, near, c);
  }
  if (near) taper(0, h - 0.336, 0, 0.066, 0.066, 0.047, 0.047, 0.115, 0x966435, 16, 7);
}
function lantern({ taper, block, link }, o, near) {
  const lit = !!(o.flags & FLAG_LIGHT_SRC);
  const finish = o.color ?? enamel[o.name];
  const paper = o.name === 'paper lantern';
  const h = paper && o.height >= 10 ? 0.812 : 0;
  if (h) block(0, 0, 0, 0.063, h, 0.063, wood, 3);
  taper(0, h, 0, 0.164, 0.164, 0.143, 0.143, 0.082, finish ?? iron, 16, 6);
  taper(
    0,
    h + 0.078,
    0,
    0.118,
    0.118,
    0.147,
    0.147,
    0.32,
    lit ? (paper ? 0xf77035 : 0xffae44) : 0x69838a,
    lit ? 30 : 31,
    6,
  );
  taper(0, h + 0.391, 0, 0.186, 0.186, 0.059, 0.059, 0.116, finish ?? brass, 16, 6);
  if (!near) return;
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) * Math.PI) / 3;
    link(
      [0.119 * Math.sin(a), h + 0.072, 0.119 * Math.cos(a)],
      [0.149 * Math.sin(a), h + 0.396, 0.149 * Math.cos(a)],
      0.014,
      0.014,
      finish ?? iron,
      16,
      4,
    );
  }
  for (const s of [-1, 1]) link([0.058 * s, h + 0.49, 0], [0, h + 0.613, 0], 0.013, 0.014, iron, 16, 5);
  if (o.name === 'hanging lantern') link([0, h + 0.601, 0], [0, h + 0.993, 0], 0.014, 0.014, iron, 16, 5);
}

// Only the handle takes dye. A dropped cold torch has a charred head,
// independent of whether the shard assigned it a hue.
function torch({ taper }, o, near) {
  const n = near ? 7 : 4;
  taper(0, 0, 0, 0.037, 0.037, 0.054, 0.054, 0.474, o.color ?? wood, 3, n);
  taper(0, 0.471, 0, 0.059, 0.059, 0.09, 0.09, 0.14, iron, 16, n);
  if (near) taper(0, 0.483, 0, 0.069, 0.069, 0.076, 0.076, 0.033, brass, 16, n);
  if (!(o.flags & FLAG_LIGHT_SRC)) return;
  taper(0, 0.611, 0, 0.083, 0.083, 0, 0, 0.265, 0xe97729, 30, n, 0.031);
  if (near) taper(0.028, 0.627, 0.031, 0.05, 0.05, 0, 0, 0.179, 0xffd464, 30, 5);
}

function flames({ taper }, y, near) {
  taper(0, y, 0, 0.203, 0.19, 0.177, 0.169, 0.049, 0xeb5824, 30, 7);
  for (let i = 0; i < (near ? 6 : 1); i++) {
    const x = 0.127 * Math.sin(i * 2.35),
      z = 0.127 * Math.cos(i * 2.35);
    taper(
      x,
      y + 0.031,
      z,
      0.089,
      0.092,
      0,
      0,
      0.157 + 0.083 * (i % 3),
      i % 2 ? 0xff822c : 0xffcf6e,
      30,
      5,
      -0.87 * x,
      -0.5 * z,
    );
  }
}

function brazier(r, o, near) {
  const { taper, link } = r;
  const h = brazierHeight(o.id);
  const height = h - 0.22;
  const n = near ? 10 : 6;
  taper(0, 0, 0, 0.271, 0.271, 0.187, 0.187, 0.091, iron, 16, n);
  taper(0, 0.086, 0, 0.097, 0.097, 0.074, 0.074, height - 0.081, iron, 16, n);
  taper(0, height, 0, 0.104, 0.104, 0.316, 0.316, 0.219, iron, 16, n);
  taper(0, h - 0.046, 0, 0.318, 0.318, 0.315, 0.315, 0.058, brass, 16, n);
  if (near) {
    for (let i = 0; i < 5; i++) {
      const s = Math.sin(i * 1.257),
        c = Math.cos(i * 1.257);
      link([0.145 * s, 0.09, 0.145 * c], [0.244 * s, h - 0.038, 0.244 * c], 0.019, 0.013, brass, 16);
      link([0.277 * s, h - 0.038, 0.277 * c], [0.316 * s, h + 0.091, 0.316 * c], 0.031, 0, iron, 16);
    }
  }
  if (o.flags & FLAG_LIGHT_SRC) flames(r, h + 0.008, near);
}

function hearth(g, o, near) {
  const { x, y, z, id, name } = o;
  const oven = name === 'oven';
  const eastWall =
    id === 0x45e ||
    id === 0x476 ||
    id === 0x8cf ||
    id === 0x8d0 ||
    id === 0x8da ||
    id === 0x8db ||
    (id >= 0x92b && id <= 0x92f) ||
    (id >= 0x937 && id <= 0x93d) ||
    (id >= 0x953 && id <= 0x959);
  const r = rig(g, x, y, z, eastWall ? east : 0);
  const { block, taper, link } = r;
  const body = oven ? 0x97604a : stone,
    mat = oven ? 8 : 4;
  const lit = !!(o.flags & FLAG_LIGHT_SRC);
  block(0, 0, 0, 1, 0.261, 0.948, body, mat);
  block(0, 0.257, -0.271, 1, 0.803, 0.352, lit ? 0x493733 : 0x53463c, mat);
  for (const s of [-1, 1]) block(s * 0.419, 0.253, 0, 0.162, 0.797, 0.846, body, mat);
  block(0, 1.034, 0, 1, 0.179, 0.942, body, mat);
  block(0, 1.197, 0, 1, 0.082, 0.968, 0x645644, 21);
  taper(0, 1.275, 0, 0.499, 0.449, 0.313, 0.279, 0.529, body, mat, 4, 0, -0.157);
  block(0, 1.792, -0.157, 0.622, 0.962, 0.562, body, mat);
  if (near) {
    for (const s of [-1, 1]) {
      link(
        [-0.268, 0.344, 0.146 + s * 0.127],
        [0.268, 0.344, 0.146 - s * 0.127],
        0.079,
        0.066,
        0x40312b,
        20,
        7,
      );
      block(0.268 * s, 0.24, 0.31, 0.043, 0.261, 0.053, iron, 16);
    }
    block(0, 0.344, 0.31, 0.605, 0.057, 0.058, iron, 16);
    block(0, 1.011, 0.397, 0.773, 0.049, 0.043, iron, 16);
  }
  if (lit) flames(r, 0.394, near);
  else if (oven) {
    block(0, 0.241, 0.287, 0.694, 0.812, 0.089, iron, 16);
    block(0.213, 0.654, 0.346, 0.083, 0.061, 0.071, brass, 16);
  }
}

function throne({ block, taper, tri, quad }, o, near) {
  if (o.id === 0x1527) {
    // The second tile of the throne in Britain is its high back.
    block(0, 0, 0.386, 0.933, 1.868, 0.187, wood, 3);
    taper(0, 1.856, 0.386, 0.466, 0.089, 0.147, 0.079, 0.26, wood, 3, 4);
    if (near) for (const s of [-1, 1]) block(s * 0.412, 0.03, 0.478, 0.046, 1.867, 0.027, brass, 16);
    return;
  }
  const c = o.color ?? velvet;
  const grey = o.name === 'stone chair';
  const frame = grey ? stone : wood,
    material = grey ? 4 : 3;
  block(0, 0, 0, 0.813, 0.45, 0.806, frame, material);
  block(0, 0.437, 0, 0.838, 0.106, 0.842, grey ? stone : c, grey ? 4 : 15);
  block(0, 0.476, -0.356, 0.821, 1.072, 0.107, frame, material);
  if (grey) return;
  block(0, 0.527, -0.293, 0.669, 0.944, 0.067, c, 15);
  taper(0, 1.535, -0.353, 0.401, 0.061, 0.086, 0.051, 0.228, frame, material, 4);
  for (const s of [-1, 1]) {
    block(s * 0.386, 0.421, 0.037, 0.111, 0.39, 0.151, wood, 3);
    block(s * 0.386, 0.794, 0.043, 0.127, 0.069, 0.848, oak, 3);
    block(s * 0.386, 0.458, -0.348, 0.103, 1.201, 0.13, oak, 3);
    taper(s * 0.386, 1.649, -0.348, 0.082, 0.082, 0, 0, 0.154, brass, 16, 6);
    if (near) {
      taper(s * 0.386, 0.863, 0.359, 0.061, 0.061, 0.043, 0.043, 0.132, brass, 16, 7);
      block(s * 0.297, 0.558, -0.256, 0.019, 0.871, 0.021, brass, 16);
      block(s * 0.337, 0.069, 0.396, 0.063, 0.364, 0.038, brass, 16);
    }
  }
  if (!near) return;
  block(0, 0.104, 0.413, 0.541, 0.226, 0.041, oak, 3);
  block(0, 1.435, -0.253, 0.642, 0.032, 0.029, brass, 16);
  for (const s of [-1, 1]) {
    tri([0, 1.019, -0.253], [s * 0.213, 1.185, -0.253], [s * 0.083, 1.003, -0.253], brass, 16);
    tri([0, 0.854, -0.253], [s * 0.047, 1.063, -0.253], [s * 0.148, 0.901, -0.253], brass, 16);
  }
  quad([0, 1.325, -0.243], [0.056, 1.099, -0.243], [0, 0.935, -0.243], [-0.056, 1.099, -0.243], brass, 16);
  block(0, 1.495, -0.294, 0.134, 0.112, 0.053, brass, 16);
  block(0, 1.519, -0.258, 0.07, 0.07, 0.031, 0x3a9986, 31);
}

function bench(g, o, near) {
  const { id, name, color, x, y, z } = o;
  const cross =
    id === 0xb2c ||
    (id >= 0xb5f && id <= 0xb64) ||
    id === 0xb93 ||
    id === 0xb94 ||
    (id >= 0x120a && id <= 0x120c) ||
    (id >= 0x1dc7 && id <= 0x1dc9) ||
    id === 0x45a;
  const { block } = rig(g, x, y, z, cross ? east : 0);
  const rock = /stone|marble/.test(name);
  const base = color ?? (rock ? (name.includes('marble') ? 0xcdc3ab : stone) : oak);
  const material = rock ? 4 : 3;
  const work = name.includes('worker') || name.includes('cooper');
  const h = work ? 0.786 : 0.458;
  if (near && !rock) {
    for (const s of [-1, 1])
      block(0, h - 0.093, s * (work ? 0.186 : 0.119), 1, 0.093, work ? 0.357 : 0.225, base, material);
    block(0, h * 0.39, 0, 0.714, 0.083, 0.079, wood, 3);
  } else block(0, h - 0.113, 0, 1, 0.113, work ? 0.735 : 0.482, base, material);
  for (const s of [-1, 1])
    block(s * 0.321, 0, 0, rock ? 0.166 : 0.103, h - 0.086, work ? 0.48 : 0.329, tint(base, 0.77), material);
}

const eastBed = new Set([0xa5d, 0xa60, 0xa61, 0xa62, 0xa69, 0xa6a, 0xa6b]);
const head = new Set([
  0xa5b, 0xa5d, 0xa5e, 0xa60, 0xa63, 0xa64, 0xa66, 0xa69, 0xa6a, 0xa72, 0xa73, 0xa79, 0xa7b, 0xa7d, 0xa80,
  0xa81, 0xa82, 0xa83, 0xa85, 0xa87, 0xa8d, 0xa8f, 0xdb4, 0xdb5,
]);
function bed(g, o, near) {
  const { id, x, y, z } = o;
  const { block, taper, quad } = rig(g, x, y, z, eastBed.has(id) ? east : 0);
  const roll = o.name === 'bedroll' || o.name === 'bedrolls';
  const h = roll ? 0.048 : o.height >= 5 ? 0.57 : 0.302;
  const cover = o.color ?? (roll ? 0x626141 : 0x35565c);
  if (!roll) {
    block(0, 0, 0, 0.961, h, 0.999, wood, 3);
    block(0, h - 0.042, 0, 0.982, 0.133, 0.996, 0xd7caac, 15);
  }
  if (near && !roll && g.remaining > 56000) {
    // Fold the dyed blanket over the two free edges. Share vertices
    // between folds so the hems stay closed in the oblique camera.
    const start = head.has(id) ? 0 : -0.5;
    for (const side of [-1, 1]) {
      const corners = (i) => {
        const w = start + ((0.5 - start) * i) / 6;
        return [
          [side * 0.476, h + 0.155, w],
          [side * (0.521 + 0.012 * (i % 2)), h + 0.057, w],
          [side * (0.519 + 0.018 * (i % 2)), h - 0.132 + 0.017 * (i % 2), w],
        ];
      };
      let a = corners(0);
      for (let i = 1; i <= 6; i++) {
        const b = corners(i);
        quad(a[0], b[0], b[1], a[1], cover, 15, 1.03);
        quad(a[1], b[1], b[2], a[2], cover, 15, i % 2 ? 0.82 : 0.98);
        a = b;
      }
    }
  }
  if (!roll && head.has(id)) {
    block(0, 0.025, -0.452, 0.972, h + 0.442, 0.091, oak, 3);
    block(0, h + 0.458, -0.452, 0.992, 0.061, 0.094, wood, 3);
    taper(0, h + 0.079, -0.219, 0.364, 0.143, 0.305, 0.132, 0.104, 0xe6d6ba, 15, 7);
    block(0, h + 0.091, 0.248, 0.981, 0.062, 0.502, cover, 15);
    if (near) block(0, h + 0.151, 0.089, 0.983, 0.028, 0.108, tint(cover, 1.32), 15);
  } else {
    block(0, h + 0.088, 0, 0.98, 0.066, 1, cover, 15);
    if (roll) {
      block(0, 0, 0, 0.928, h + 0.092, 0.998, 0x69513a, 17);
      taper(0, h + 0.149, -0.33, 0.364, 0.133, 0.31, 0.101, 0.121, 0xd8c6a4, 15, 7);
    }
    if (near) for (const dz of [0.231, 0.313]) block(0, h + 0.154, dz, 0.98, 0.005, 0.033, brass, 15);
  }
}

function altar({ block, taper }, id, near) {
  block(0, 0, 0, 1, 0.176, 1, stone, 4);
  block(0, 0.17, 0, 1, 0.044, 1, 0x773633, 15);
  if (id === 0x1216) {
    taper(0, 0.214, 0, 0.512, 0.438, 0.364, 0.334, 0.628, stone, 4, 4);
    block(0, 0.838, 0, 1.126, 0.133, 0.965, 0xc0ad8e, 21);
    if (near) block(0, 0.97, 0, 0.432, 0.017, 0.974, velvet, 15);
  } else if (near) {
    const corners = id % 2 === 0;
    taper(0, 0.214, 0, corners ? 0.092 : 0.046, corners ? 0.092 : 0.046, 0, 0, 0.018, brass, 16, 6);
  }
}

export function drawFurnishings(g, o, near) {
  const { x, y, z, id, name = '' } = o;
  if (name === 'brazier') brazier(rig(g, x, y, z), o, near);
  else if (
    name === 'candle' ||
    name === 'holiday candle' ||
    name === 'candle of love' ||
    chandelier.test(name)
  )
    candles(rig(g, x, y, z), o, near);
  else if (handLantern.test(name) || name === 'hanging lantern' || name === 'paper lantern')
    lantern(rig(g, x, y, z), o, near);
  else if (handTorch.test(name)) torch(rig(g, x, y, z), o, near);
  else if (name === 'oven' || name === 'fireplace') hearth(g, o, near);
  else if (name === 'throne' || name === 'stone chair' || name === 'ornate elven chairs')
    throne(rig(g, x, y, z, id === 0xb33 || id === 0x1219 || id === 0x2de4 ? east : 0), o, near);
  else if (/\bbench$/.test(name) || id === 0x63bc || id === 0x63bd) bench(g, o, near);
  else if (name === 'bed' || name === 'bedroll' || name === 'elven bed') bed(g, o, near);
  else if (name === 'pillow')
    rig(g, x, y, z, id % 2 ? 0.46 : -0.2).oval(0, 0.086, 0, 0.268, 0.092, 0.183, o.color ?? 0xbdb7a1, 15, 6);
  else if (name === 'altar') altar(rig(g, x, y, z), id, near);
  else if (name === 'pedestal') {
    const h = (o.height || 8) / 7;
    const { block, taper } = rig(g, x, y, z);
    block(0, 0, 0, 0.71, 0.116, 0.71, stone, 4);
    taper(0, 0.11, 0, 0.304, 0.304, 0.251, 0.251, h - 0.221, o.color ?? stone, 21, 8);
    block(0, h - 0.121, 0, 0.697, 0.121, 0.697, stone, 4);
  } else return false;
  return true;
}
