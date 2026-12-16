import { tint } from './diorama-craft.js';
const oak = 0x835433,
  dark = 0x49332b,
  metal = 0x515257,
  stone = 0x8b8374,
  light = 0xb6ab92,
  brass = 0xbc9151,
  ivory = 0xe3d3b6,
  garnet = 0x803934,
  green = 0x456658;
const sides = [-1, 1];

// The large bed art is two rotated 3x3 patches. Joining straight sections
// leaves the seams open for the quilt design and only posts at the corners.
function bedding({ block, link, oval }, o, near) {
  const large = o.name.startsWith('large');
  const chair =
    o.name.startsWith('gargoyle couch') ||
    o.name.startsWith('couchsmall') ||
    o.name === 'elven loveseat' ||
    o.name === 'side chair';
  const canopy = o.name.startsWith('4 post');
  const idx = o.id - (o.id >= 0x4019 ? 0x4019 : 0x4010);
  const left = large
    ? (o.id < 0x4019 ? idx % 3 : 2 - Math.floor(idx / 3)) - 1
    : canopy
      ? o.id >= 0x4c77
        ? -1
        : 1
      : o.id % 2
        ? 1
        : -1;
  const head =
    chair ||
    (large
      ? o.id < 0x4019
        ? idx < 3
        : idx % 3 === 0
      : canopy
        ? o.id === 0x4c76 || o.id === 0x4c77
        : (o.id & 1) === 0);
  const foot = large
    ? o.id < 0x4019
      ? idx >= 6
      : idx % 3 === 2
    : canopy
      ? o.id === 0x4c75 || o.id === 0x4c79
      : !head;
  const cloth = o.color ?? (o.name === 'elven loveseat' ? green : garnet);
  block(0, 0.12, 0, 1, 0.225, 1, dark, 3);
  block(0, 0.347, 0, 0.994, 0.137, 0.994, head && !chair ? ivory : cloth, 15);
  if (near) block(0, 0.489, 0.127, 0.994, 0.012, 0.091, head && !chair ? 0xd4b68f : brass, 15);
  if (head) {
    block(0, 0, -0.47, 1, chair ? 1.31 : 1.04, 0.119, oak, 3);
    block(0, 0.908, -0.395, 1, 0.069, 0.092, brass, 16);
    if (chair) {
      block(0, 0.509, -0.338, 0.747, 0.622, 0.124, cloth, 15);
      for (const s of sides) link([s * 0.282, 1.3, -0.45], [0, 1.63, -0.45], 0.125, 0.021, oak, 3, 4);
    } else if (near) oval(0, 0.533, -0.18, 0.407, 0.113, 0.231, ivory, 15, 6);
  }
  if (foot) block(0, 0, 0.47, 1, 0.524, 0.083, oak, 3);
  if ((head || foot) && left)
    for (const s of sides) {
      if ((large || canopy || chair) && s !== left) continue;
      const z = head ? -0.441 : 0.441;
      const h = canopy ? 2.45 : chair ? 1.54 : head ? 1.23 : 0.73;
      block(s * 0.439, 0, z, 0.122, h, 0.122, oak, 3);
      if (near) oval(s * 0.439, h, z, 0.095, 0.108, 0.096, brass, 16, 5);
    }
  if (canopy) block(0, 2.38, 0, 1, 0.119, 1, cloth, 15);
}

function treasure({ taper, oval, block }, o, near) {
  const h = o.name.startsWith('horde')
    ? o.name.startsWith('hordelarge')
      ? 0.86
      : o.name.startsWith('hordemedium')
        ? 0.531
        : 0.33
    : 0.094 + (o.id % 4) * 0.073;
  const c = o.color ?? [0xe3aa38, 0xc28322, 0xc89742, 0xd39829][o.id % 4];
  taper(0, 0, 0, 0.448, 0.412, 0.119, 0.112, h, tint(c, 0.87), 16, 9);
  if (!near) return;
  for (let i = 0; i < 12; i++) {
    const a = o.id + i * 2.39,
      d = 0.364 - i * 0.023;
    const x = d * Math.sin(a),
      z = d * Math.cos(a);
    const y = h * Math.min(0.98, (0.434 - d) * 3.1);
    const foot = Math.max(0, y - 0.263 * h);
    const metal = tint(c, 1.08 + 0.29 * Math.sin(a));
    taper(x, foot, z, 0.061, 0.061, 0.06, 0.06, y - foot + 0.029, metal, 16, 6);
    taper(x, y + 0.029, z, 0.065, 0.065, 0.065, 0.065, 0.021, tint(metal, 1.29), 16, 6);
  }
  if (o.id % 3 === 0) oval(-0.027, h, 0.107, 0.061, 0.087, 0.08, 0x347a82, 31, 5);
  else block(0, h, 0.079, 0.193, 0.051, 0.114, 0xecc961, 16);
}

function nexus({ block, taper, oval, link }, o, near) {
  const base = o.name === 'exodus nexus south';
  const id = o.id,
    stone = 0x29233c,
    crystal = o.color ?? (base ? 0x4dbec7 : 0xba82b7);
  const side = base && [0x4b75, 0x4b78, 0x4b79, 0x4b7c].includes(id);
  const tower = base && [0x4b74, 0x4b7b].includes(id);
  const h = tower ? 2.12 : side ? 1.439 : base ? 0.436 : 0.677;
  taper(0, 0, 0, 0.49, 0.49, 0.45, 0.45, 0.164, stone, 4, 4);
  taper(0, 0.163, 0, 0.45, 0.45, 0.312, 0.312, h * 0.51, 0x7937a4, 18, 6);
  taper(0, 0.163 + h * 0.51, 0, 0.37, 0.37, 0.23, 0.23, h * 0.49, metal, 16, 6);
  if (!base || tower) {
    const y = h + 0.14;
    taper(0, y, 0, 0.19, 0.19, 0.251, 0.251, 0.49, crystal, 18, 6);
    taper(0, y + 0.49, 0, 0.251, 0.251, 0, 0, 0.412, tint(crystal, 1.14), 18, 6);
    if (near) for (const s of sides) link([0, h, 0], [s * 0.389, y + 0.596, 0], 0.083, 0.028, brass, 16, 5);
  } else if (side) {
    block(0, h, 0, 0.55, 0.295, 0.55, stone, 4);
    if (near) oval(0, h + 0.17, 0.28, 0.102, 0.112, 0.09, crystal, 18, 5);
  }
}

function drapery({ link, quad, block, oval }, o, near) {
  const { name: n, id } = o;
  const flag = n.startsWith('cityflag') || n === 'gruesome standard' || n === 'small elven tapestr';
  const curtain = n === 'curtain sash' || n === 'gargoyle traditional' || n === 'paper screen';
  const c = o.color ?? (curtain ? ivory : [garnet, 0x384971, 0x437155, 0x755184][id % 4]);
  const h = flag ? 2.549 : curtain ? 1.941 : 0.608;
  if (n === 'paper screen') {
    block(0, 0.09, 0, 0.996, h, 0.051, ivory, 5);
    for (let i = 0; i < 4; i++) block(0.306 * i - 0.46, 0, 0, 0.035, h + 0.18, 0.094, dark, 3);
    for (let i = 0; i < 5; i++) block(0, 0.41 * i + 0.16, 0, 1, 0.03, 0.094, dark, 3);
    return;
  }
  if (flag) {
    block(0, 0, -0.106, 0.09, h + 0.156, 0.09, dark, 3);
    oval(0, h + 0.147, -0.106, 0.096, 0.117, 0.096, brass, 16, 5);
  }
  link([-0.5, h, 0], [0.5, h, 0], 0.041, 0.041, brass, 16, 5);
  const segments = near ? 6 : 3;
  const point = (i, bottom) => {
    const u = i / segments - 0.5;
    return [
      u * (curtain && bottom ? 0.75 : 0.962),
      bottom ? h * (flag ? 0.271 : 0.03) + Math.abs(u) * 0.411 : h,
      Math.sin(u * 19.2) * 0.046 + (bottom ? 0.129 : 0),
    ];
  };
  for (let i = 0; i < segments; i++)
    quad(point(i, 0), point(i + 1, 0), point(i + 1, 1), point(i, 1), tint(c, i % 2 ? 1.06 : 0.948), 15);
  if (near && flag) {
    const y = h * 0.71;
    quad([0, y + 0.326, 0.153], [0.211, y, 0.153], [0, y - 0.292, 0.153], [-0.211, y, 0.153], brass, 16);
    if (n === 'gruesome standard')
      for (const s of sides)
        link([s * 0.08, y - 0.14, 0.211], [s * 0.31, y + 0.44, 0.11], 0.064, 0.009, ivory, 5);
  }
}

function architecture({ block, link, taper, oval }, n, id, h, near) {
  if (n === 'lighthouse') {
    const lamp = id === 0x1ad0;
    if (lamp) {
      taper(0, 0, 0, 0.49, 0.49, 0.304, 0.304, 0.73, stone, 4, 7);
      taper(0, 0.73, 0, 0.292, 0.292, 0.304, 0.304, 0.71, 0xffdb73, 1, 8);
      taper(0, 1.44, 0, 0.431, 0.431, 0.051, 0.051, 0.334, brass, 16, 8);
      for (const s of sides) block(0.295 * s, 0.71, 0, 0.04, 0.74, 0.041, metal, 16);
    } else {
      const along = id <= 0x1aa8 || (id >= 0x1ab9 && id <= 0x1abb);
      const width = id >= 0x1aad && id < 0x1ac7 ? 0.71 : 1;
      block(0, 0, 0, 1, 0.088, 1, stone, 4);
      block(0, 0.071, 0, along ? width : 0.236, h - 0.103, along ? 0.236 : width, 0x876f57, 4);
      block(0, h - 0.047, 0, along ? width : 0.306, 0.094, along ? 0.306 : width, light, 4);
    }
  } else if (n === 'gargoyle tower toppe' || n === 'gargoylebase east') {
    taper(0, 0, 0, 0.489, 0.489, 0.422, 0.422, h * 0.86, 0x7d6a53, 4, 4);
    taper(0, h * 0.86, 0, 0.429, 0.429, 0.498, 0.498, h * 0.14, 0xa7977c, 4, 4);
    if (near)
      for (let i = 0; i < 4; i++) block(0, h * (0.11 + i * 0.204), 0, 0.972, 0.072, 0.966, 0xb6a284, 11);
  } else if (n === 'magencia archwaypass') {
    block(0, h - 0.171, 0, 1, 0.171, 0.365, light, 4);
  } else if (n === 'marble bar exterior' || n === 'marble bar sink fill' || n === 'marble bar') {
    block(0, 0, 0, 0.994, 0.929, 0.83, 0x7d5942, 3);
    block(0, 0.926, 0, 1, 0.094, 1, 0xccc6bd, 11);
    for (const s of sides) block(s * 0.393, 0.012, 0.421, 0.079, 0.913, 0.091, dark, 3);
  } else if (n === 'ankh of sacrifice') {
    block(0, 0, 0, 0.59, 0.162, 0.59, light, 4);
    block(0, 0.15, 0, 0.17, 1.28, 0.167, brass, 16);
    block(0, 1.18, 0, 0.959, 0.161, 0.167, brass, 16);
    const at = (i) => [0.262 * Math.sin((i * Math.PI) / 5), 1.661 + 0.312 * Math.cos((i * Math.PI) / 5), 0];
    for (let i = 0; i < 10; i++) link(at(i), at(i + 1), 0.065, 0.065, brass, 16);
  } else if (n === 'fireplacec marble gr' || n === 'fireplaceb marble gr' || n === 'fireplacea marble gr') {
    for (const s of sides) block(s * 0.397, 0, 0, 0.198, 0.981, 0.531, light, 11);
    block(0, 0.967, 0, 1, 0.191, 0.571, light, 11);
    block(0, 0, -0.219, 0.806, 1, 0.094, metal, 4);
    block(0, 0, 0, 0.64, 0.121, 0.399, 0x632a24, 4);
    for (let i = 0; i < 3; i++)
      taper(0.166 * (i - 1), 0.11, 0, 0.11, 0.083, 0, 0, 0.23 + 0.117 * (i % 2), 0xff973f, 18, 5);
  } else {
    const c = n === 'chaos' ? 0x3c393c : oak;
    block(0, 0, 0, 0.421, h, 0.428, c, 3);
    for (let i = 0; i < 5; i++)
      block(0, (h / 5) * i + 0.03, 0, 0.463, 0.079, 0.463, i % 2 ? brass : garnet, 16);
    if (near) for (const s of sides) oval(s * 0.126, h * 0.764, 0.214, 0.064, 0.073, 0.019, ivory, 5, 4);
  }
}

function wharf({ block, link, taper }, n, id) {
  if (n.startsWith('shipwreckbow')) {
    const east = n.endsWith('east');
    const edge = east
      ? [0x48f2, 0x48fb, 0x48fa, 0x48ff, 0x4907, 0x48a5, 0x48a6, 0x48a7]
      : [0x47c7, 0x47c9, 0x47c3, 0x47c4, 0x47d5, 0x47d4, 0x47d3, 0x47bf, 0x47cf, 0x47cb];
    block(0, 0.03, 0, 0.999, 0.109, 0.999, 0x77523c, 3);
    if (edge.includes(id))
      for (let i = 0; i < 3; i++) block(0, 0.133 + 0.15 * i, 0.12 * i, 1, 0.148, 0.151, dark, 3);
    if (id % 5 === 1) link([-0.48, 0.152, 0.233], [0.383, 0.253, 0.336], 0.043, 0.029, 0xa6845d, 3);
  } else if (
    n === 'dragonhead' ||
    n.startsWith('dragonhead ') ||
    n === 'dragon head' ||
    n === 'dragon prow'
  ) {
    const c = n === 'dragon prow' ? oak : light;
    taper(0, 0, -0.15, 0.22, 0.267, 0.276, 0.263, 0.563, c, 4, 6);
    block(0, 0.281, 0.198, 0.382, 0.189, 0.421, c, 4);
    block(0, 0.161, 0.192, 0.325, 0.073, 0.409, c, 4);
    for (const s of sides) {
      link([s * 0.182, 0.438, -0.058], [s * 0.269, 0.791, -0.293], 0.085, 0.016, c, 4);
      block(s * 0.199, 0.423, 0.126, 0.032, 0.068, 0.094, metal, 16);
    }
  } else if (n === 'spar' || n === 'curtain rod' || n === 'oars') {
    link([-0.472, 0.067, 0], [0.472, 0.087, 0], 0.049, 0.051, oak, 3);
    if (n === 'oars') block(0.307, 0.069, 0, 0.34, 0.058, 0.187, oak, 3);
  } else if (n === 'ship rail' || n === 'edging' || n === 'block') {
    const rail = n === 'ship rail',
      along = id === 0x3eec || id === 0x8ce || id === 0x8cb;
    const height = rail ? 0.681 : n === 'edging' ? 0.391 : 0.239;
    block(0, 0, 0, along ? 0.138 : 1, height, along ? 1 : 0.138, oak, 3);
    block(0, height, 0, along ? 0.175 : 1, 0.046, along ? 1 : 0.175, brass, 16);
  } else if (n === 'hatch' || n === 'hold') {
    block(0, 0, 0, 0.929, 0.151, 0.942, oak, 3);
    for (let i = 0; i < 4; i++) block(0, 0.15, (i - 1.5) * 0.201, 0.919, 0.028, 0.047, dark, 3);
  } else {
    block(0, 0.012, 0, 0.838, 0.239, 0.749, oak, 3);
    link([0, 0.135, 0], [0.252, 0.921, 0], 0.089, 0.065, dark, 3);
    block(0.252, 0.784, 0, 0.391, 0.421, 0.085, oak, 3);
  }
}

export function drawTownscape(r, o, near) {
  const { name: n, id } = o;
  if (
    /^large gargoyle bed|^gargoyle (bed|couch)|^4 post bed|^couchsmall|^elven loveseat$|^side chair$/.test(n)
  )
    bedding(r, o, near);
  else if (n === 'treasure' || /^horde(?:small|medium|large) south/.test(n)) treasure(r, o, near);
  else if (n === 'exodus nexus south' || n === 'pylon' || n === 'moonpoweredmachine s') nexus(r, o, near);
  else if (
    /^cityflag|^gruesome standard$|^curtain sash$|^paper screen$|^gargoyle traditional|^small elven tapestr|^dagges$|^hildebrandt bunting/.test(
      n,
    )
  )
    drapery(r, o, near);
  else if (
    /^(?:lighthouse|gargoyle tower toppe|gargoylebase east|magencia archwaypass|marble bar exterior|marble bar sink fill|ankh of sacrifice|fireplace[abc] marble gr|chaos|totem(?:small)? east)$/.test(
      n,
    )
  )
    architecture(r, n, id, Math.max(1.034, (o.height || 0) / 7), near);
  else if (
    /^(?:shipwreckbow|dragonhead|dragon head|dragon prow|spar$|oars$|ship rail|curtain rod|edging$|block$|hatch$|hold$|tiller$|rudder$|prow$)/.test(
      n,
    )
  )
    wharf(r, n, id);
  else return false;
  return true;
}
