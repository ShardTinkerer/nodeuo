import { FLAG_LIGHT_SRC } from '../shared/tiledata-flags.js';
import { rig, tint } from './diorama-craft.js';

const east = Math.PI / 2;
const sides = [-1, 1];
const bronze = 0xb28449,
  patina = 0x52726a,
  iron = 0x3e3836,
  walnut = 0x59351e,
  oak = 0x94603c;
const lampHeights = [1.73, 1.94, 1.16, 1.32, 0.79, 1.48, 1.19];
// Each design has two orientations and two states. Stained glass skips
// the second orientation, so advance by two frames after it.
const lampFrame = (id) => id - 0x4c40 + (id >= 0x4c52 ? 2 : 0);

// TileData height describes just the base on the classic and bell stands.
// Both the glass and the actual light must follow the same proportion.
export function gardenLampHeight(id) {
  if (id >= 0x4c40 && id <= 0x4c59) return lampHeights[lampFrame(id) >> 2];
  return 0;
}

function lantern(g, o, h, near) {
  const offset = lampFrame(o.id);
  const design = offset >> 2;
  const { taper, oval, link, tri } = rig(g, o.x, o.y, o.z, offset & 2 ? east : 0);
  const on = !!(o.flags & FLAG_LIGHT_SRC);
  const shade = o.color ?? [0x476853, 0x646e81, 0xcf6939, 0x52654f, 0x477790, iron, bronze][design];
  const n = near ? 10 : 5;
  taper(0, 0, 0, 0.227, 0.227, 0.142, 0.142, 0.117, shade, 16, n);
  taper(0, 0.105, 0, 0.072, 0.072, 0.044, 0.044, h - 0.218, iron, 16, n);
  taper(0, h - 0.239, 0, 0.067, 0.067, 0.186, 0.186, 0.094, bronze, 16, n);
  const glass = on ? 0xffc478 : tint(shade, 1.58);
  if (design === 3) oval(0, h, 0, 0.183, 0.236, 0.183, glass, on ? 18 : 31, n);
  else taper(0, h - 0.147, 0, 0.135, 0.135, 0.172, 0.172, 0.317, glass, on ? 18 : 31, n);
  const rim = design >= 4 ? 0.291 : 0.23;
  taper(0, h + 0.168, 0, rim, rim, 0.065, 0.065, 0.122, shade, 16, n);
  if (!near) return;
  taper(0, h + 0.286, 0, 0.049, 0.049, 0, 0, 0.132, bronze, 16, 8);
  for (const y of [0.119, h - 0.34]) taper(0, y, 0, 0.11, 0.11, 0.088, 0.088, 0.053, bronze, 16, n);
  for (const s of sides) {
    for (const t of sides)
      link([s * 0.095, h - 0.147, t * 0.095], [s * 0.131, h + 0.17, t * 0.131], 0.014, 0.013, bronze, 16);
    if (design > 2) continue;
    // A matched pair of scaled tails, bird wings or dragon pinions.
    const tip = [s * 0.343, h - (design === 1 ? 0.113 : 0.242), 0];
    const root = [0, h - 0.52, 0];
    const elbow = [s * 0.179, h - 0.428, 0.018];
    link(root, elbow, 0.056, 0.047, shade, 16);
    link(elbow, tip, 0.047, 0.006, bronze, 16);
    for (let i = 0; i < 4; i++) {
      const end = [s * (0.374 - i * 0.049), h - (design === 2 ? 0.636 : 0.397) - 0.073 * i, 0.009];
      tri(elbow, tip, end, tint(shade, 1 + i * 0.106), 16);
      link(elbow, end, 0.018, 0.001, bronze, 16, 4);
    }
    if (design === 0) link(tip, [s * 0.255, h + 0.047, 0], 0.032, 0, shade, 16);
  }
}

function basin({ block, taper, link }, near, wood, drawer) {
  block(0, 0.067, 0, 0.812, 0.469, 0.57, wood, 3);
  block(0, 0.517, 0, 0.916, 0.059, 0.643, walnut, 3);
  const n = near ? 14 : 7;
  taper(0, 0.567, 0, 0.184, 0.142, 0.36, 0.265, 0.133, 0xd1d8ce, 13, n);
  taper(0, 0.693, 0, 0.357, 0.263, 0.36, 0.267, 0.024, bronze, 16, n);
  taper(0, 0.716, 0, 0.321, 0.231, 0.321, 0.231, 0.005, 0x6da6b6, 2, n);
  for (const s of sides) {
    for (const t of sides) taper(s * 0.359, 0, t * 0.242, 0.029, 0.032, 0.053, 0.051, 0.508, walnut, 3, 4);
    if (!near) continue;
    block(s * 0.16, 0.109, 0.29, 0.289, drawer ? 0.191 : 0.344, 0.031, tint(wood, 1.21), 3);
    block(s * 0.055, 0.222, 0.317, 0.023, 0.063, 0.027, bronze, 16);
    if (drawer) {
      if (s === 1) block(0, 0.339, 0.29, 0.615, 0.134, 0.046, wood, 3);
      block(s * 0.17, 0.392, 0.325, 0.073, 0.021, 0.02, bronze, 16);
    }
    link([0, 0.58, -0.278], [s * 0.077, 0.84, -0.271], 0.021, 0.017, bronze, 16);
    link([s * 0.077, 0.84, -0.271], [0, 0.813, -0.149], 0.017, 0.021, bronze, 16);
  }
}

function hutch({ block, link, taper, oval, quad, tri }, near, coop, wood) {
  const front = 0.354;
  for (const s of sides) {
    for (const t of sides) block(s * 0.399, 0, t * 0.301, 0.079, 0.935, 0.079, walnut, 3);
    block(s * 0.397, 0.29, 0, 0.056, 0.639, 0.634, wood, 3);
  }
  block(0, 0.249, 0, 0.864, 0.085, 0.677, wood, 3);
  block(0, 0.335, -0.316, 0.803, 0.592, 0.054, walnut, 3);
  block(0, 0.899, 0, 0.891, 0.058, 0.69, walnut, 3);
  if (coop) {
    for (const s of sides) {
      tri([-0.43, 0.943, s * 0.334], [0, 1.377, s * 0.334], [0.43, 0.943, s * 0.334], wood, 3);
      quad(
        [0, 1.401, -0.434],
        [s * 0.515, 0.899, -0.434],
        [s * 0.515, 0.899, 0.434],
        [0, 1.401, 0.434],
        0x84392a,
        15,
      );
      link([0, 1.399, 0.434], [s * 0.519, 0.899, 0.434], 0.039, 0.038, walnut, 3, 4);
      if (near)
        for (let j = 1; j < 5; j++)
          link(
            [s * j * 0.106, 1.399 - j * 0.102, -0.431],
            [s * j * 0.106, 1.399 - j * 0.102, 0.433],
            0.021,
            0.021,
            0xab5532,
            15,
          );
    }
    block(0, 1.369, 0, 0.079, 0.064, 0.911, walnut, 3);
  } else {
    taper(0, 0.953, 0, 0.463, 0.376, 0.316, 0.256, 0.129, bronze, 16, 4);
    block(0, 1.078, 0, 0.171, 0.066, 0.12, iron, 16);
  }
  if (!near) return;
  oval(0, 0.361, 0.029, 0.33, 0.078, 0.213, 0xc7994e, 15, 9);
  for (let i = -1; i <= 1; i++) oval(i * 0.123, 0.457, (i & 1) * 0.073, 0.058, 0.081, 0.062, 0xebd2a8, 13);
  for (let i = -3; i <= 3; i++)
    block(i * 0.097, 0.329, front, 0.017, 0.573, 0.017, coop ? wood : iron, coop ? 3 : 16);
  block(0, 0.526, front, 0.838, 0.045, 0.052, walnut, 3);
  block(0.319, 0.498, front + 0.031, 0.101, 0.089, 0.027, bronze, 16);
}

function planter({ taper }, near, clay = 0x9b5637) {
  const n = near ? 10 : 5;
  taper(0, 0, 0, 0.204, 0.204, 0.278, 0.278, 0.26, clay, 15, n);
  taper(0, 0.248, 0, 0.299, 0.299, 0.291, 0.291, 0.062, tint(clay, 1.22), 15, n);
  if (near) {
    taper(0, 0.172, 0, 0.263, 0.263, 0.269, 0.269, 0.019, bronze, 16, n);
    taper(0, 0.31, 0, 0.263, 0.263, 0.263, 0.263, 0.005, 0x443621, 9, n);
  }
}

function flytrap(r, near, green) {
  const { tri, link, oval } = r;
  planter(r, near);
  for (let i = 0; i < (near ? 8 : 4); i++) {
    const theta = (i * Math.PI) / 4;
    const c = Math.cos(theta),
      s = Math.sin(theta);
    const root = [0, 0.335, 0];
    const mid = [c * 0.252, 0.519 + (i % 2) * 0.051, s * 0.252];
    const end = [c * 0.397, 0.404 + (i % 2) * 0.047, s * 0.397];
    for (const t of sides) {
      const edge = [mid[0] + s * t * 0.098, mid[1] - 0.063, mid[2] - c * t * 0.098];
      tri(edge, root, mid, tint(green, 1 + t * 0.16), 10);
      tri(edge, mid, end, tint(green, 1.07 + t * 0.16), 10);
    }
  }
  link([0, 0.283, 0], [0, 0.698, -0.153], 0.074, 0.051, green, 10);
  link([0, 0.685, -0.153], [0, 1.09, -0.012], 0.054, 0.041, tint(green, 1.15), 10);
  oval(0, 1.071, -0.027, 0.213, 0.139, 0.131, green, 10, 6);
  for (const s of sides) {
    // Two cupped lobes with a red inner surface and a toothed, curled edge.
    const back = [0, 1.072, -0.105];
    const middle = [0, 1.072 + s * 0.092, 0.072];
    let last;
    const steps = near ? 11 : 5;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI;
      const p = [Math.cos(a) * 0.311, 1.074 + s * (Math.sin(a) * 0.203 + 0.032), Math.sin(a) * 0.337];
      if (last) {
        tri(last, p, back, green, 10);
        tri(last, p, middle, 0xb94839, 15);
        link(last, p, 0.016, 0.016, tint(green, 1.53), 10, 4);
      }
      if (near && i > 0 && i < steps)
        link(p, [p[0] * 1.021, p[1] - s * 0.097, p[2] + 0.041], 0.015, 0, 0xddd998, 15, 4);
      last = p;
    }
  }
}

function topiary(r, o, near) {
  const { oval, link } = r;
  const green = o.color ?? 0x486736,
    tips = tint(green, 1.41),
    shade = tint(green, 0.69);
  const goblin = o.name.includes('goblin'),
    posed = o.name.includes('posed'),
    llama = o.name.includes('llama');
  const n = near ? 8 : 4;
  planter(r, near, 0x776b5b);
  link([0, 0.314, 0], [0, 0.641, 0], 0.073, 0.049, walnut, 20);
  oval(0, 0.711, 0, 0.237, goblin ? 0.255 : 0.197, goblin ? 0.18 : 0.335, green, 10, n);
  if (goblin) {
    oval(0, 1.061, 0.053, 0.227, 0.194, 0.183, tips, 10, n);
    oval(0, 1.043, 0.234, 0.073, 0.078, 0.083, green, 10, n);
    for (const s of sides) {
      const h = posed && s === 1 ? 1.174 : 0.591;
      link([s * 0.135, 1.071, 0.047], [s * 0.403, 1.233, -0.039], 0.115, 0.004, tips, 10);
      link([s * 0.15, 0.844, 0], [s * 0.323, h, 0.138], 0.089, 0.069, green, 10);
      if (!near) continue;
      oval(s * 0.323, h, 0.138, 0.077, 0.079, 0.084, tips, 10);
      link([s * 0.087, 1.079, 0.204], [s * 0.141, 1.111, 0.176], 0.026, 0.017, shade, 10);
      oval(s * 0.114, 0.5, 0.066, 0.097, 0.081, 0.129, green, 10);
    }
  } else {
    const h = llama ? 1.179 : 1.291;
    link([0, 0.736, 0.209], [0, h, 0.263], llama ? 0.146 : 0.097, 0.083, green, 10, n);
    oval(0, h, 0.278, 0.131, 0.127, 0.136, tips, 10, n);
    link([0, h, 0.33], [0, h - 0.037, 0.448], 0.085, llama ? 0.065 : 0.008, shade, 10);
    for (const s of sides) {
      if (llama) link([s * 0.072, h + 0.053, 0.263], [s * 0.084, h + 0.234, 0.218], 0.046, 0.008, green, 10);
      else link([s * 0.051, h + 0.065, 0.228], [s * 0.091, h + 0.149, 0.054], 0.063, 0.002, green, 10);
      if (!near) continue;
      oval(s * 0.109, h + 0.011, 0.346, 0.021, 0.018, 0.021, shade, 10, 5);
      oval(s * 0.174, 0.723, -0.034, 0.115, 0.144, 0.23, tint(green, 1.21), 10, n);
      for (const sign of llama ? sides : [-1])
        link([s * 0.121, 0.678, sign * 0.177], [s * 0.102, 0.39, sign * 0.125], 0.073, 0.055, shade, 10);
    }
    link([0, 0.747, -0.227], [0, llama ? 0.942 : 1.073, -0.44], 0.101, 0.027, tips, 10);
  }
}

function bird({ taper, oval, link }, near, owl, c) {
  const plumage = c ?? (owl ? 0x76513b : 0xb0432d),
    wing = owl ? 0x523c31 : 0x336d86;
  const n = near ? 8 : 5;
  taper(0, 0, 0, 0.161, 0.144, 0.129, 0.127, 0.04, walnut, 3, n);
  link([0, 0.036, 0], [0, 0.155, 0], 0.038, 0.026, bronze, 16);
  link([-0.169, 0.149, 0], [0.169, 0.149, 0], 0.029, 0.033, walnut, 3);
  oval(0, 0.318, 0, 0.144, 0.178, 0.128, plumage, 15, n);
  oval(0, 0.481, 0.05, owl ? 0.157 : 0.119, 0.126, 0.128, plumage, 15, n);
  if (near) oval(0, 0.326, 0.076, 0.112, 0.124, 0.066, owl ? 0xe0c299 : 0xdda33c, 15);
  for (const s of sides) {
    link([s * 0.108, 0.396, 0.016], [s * 0.119, 0.199, -0.113], 0.073, 0.02, wing, 15);
    if (owl) link([s * 0.098, 0.519, 0.04], [s * 0.157, 0.652, 0.011], 0.057, 0, wing, 15);
    else link([s * 0.054, 0.308, -0.074], [s * 0.066, 0.058, -0.339], 0.061, 0.011, wing, 15);
    if (!near) continue;
    oval(s * 0.068, 0.486, 0.141, owl ? 0.068 : 0.04, owl ? 0.074 : 0.039, 0.035, 0xeed6aa, 15, 7);
    oval(s * 0.068, 0.491, 0.171, owl ? 0.032 : 0.021, owl ? 0.033 : 0.021, 0.017, 0x231e21, 0, 6);
    link([s * 0.047, 0.192, 0], [s * 0.069, 0.136, 0.056], 0.017, 0.009, bronze, 15);
  }
  link([0, 0.467, 0.15], [0, 0.404, 0.227], 0.04, 0.008, owl ? bronze : iron, 15);
}

function clockwork({ taper, oval, link, block }, near, head, c) {
  const brass = c ?? bronze;
  if (!head) {
    taper(0, 0.004, 0, 0.172, 0.172, 0.138, 0.138, 0.056, brass, 16, 8);
    oval(0, 0.166, 0, 0.122, 0.142, 0.122, 0x6bbac4, 31, near ? 10 : 5);
    taper(0, 0.272, 0, 0.129, 0.129, 0.052, 0.052, 0.063, brass, 16, 8);
    if (near)
      for (const s of sides)
        for (const t of sides)
          link([s * 0.095, 0.04, t * 0.095], [s * 0.081, 0.279, t * 0.081], 0.014, 0.022, patina, 16);
    return;
  }
  taper(0, 0.013, 0, 0.168, 0.115, 0.208, 0.172, 0.254, patina, 16, 6);
  taper(0, 0.262, 0, 0.211, 0.186, 0.152, 0.141, 0.086, brass, 16, 6);
  block(0, 0.029, 0.131, 0.153, 0.075, 0.084, brass, 16);
  block(0, 0.133, 0.152, 0.056, 0.143, 0.08, brass, 16);
  for (const s of sides) {
    link([s * 0.032, 0.217, 0.179], [s * 0.159, 0.243, 0.133], 0.029, 0.026, brass, 16);
    if (!near) continue;
    oval(s * 0.085, 0.176, 0.146, 0.039, 0.038, 0.042, 0x1d3438, 16);
    oval(s * 0.085, 0.176, 0.184, 0.021, 0.026, 0.017, 0x77c4a4, 31);
    oval(s * 0.195, 0.16, 0, 0.041, 0.074, 0.085, brass, 16, 8);
  }
}

function fairy({ oval, taper, link, tri }, near, c) {
  const verdigris = c ?? patina;
  const n = near ? 9 : 5;
  taper(0, 0, 0, 0.223, 0.203, 0.196, 0.193, 0.079, bronze, 16, n);
  taper(0, 0.069, 0, 0.117, 0.099, 0.074, 0.066, 0.221, verdigris, 16, n);
  oval(0, 0.276, 0, 0.229, 0.107, 0.213, bronze, 16, n);
  oval(0, 0.441, 0, 0.072, 0.113, 0.086, verdigris, 16, n);
  oval(0, 0.59, 0.019, 0.071, 0.082, 0.069, verdigris, 16, n);
  for (const s of sides) {
    const root = [0, 0.456, -0.052],
      tip = [s * 0.293, 0.751, -0.168];
    const edge = [s * 0.246, 0.508, -0.163];
    tri(root, tip, edge, tint(verdigris, 1.32), 16);
    tri(root, edge, [s * 0.183, 0.353, -0.123], verdigris, 16);
    if (!near) continue;
    link(root, tip, 0.019, 0.002, bronze, 16);
    link(root, edge, 0.014, 0.005, bronze, 16);
    link([s * 0.036, 0.378, 0.03], [s * 0.053, 0.338, 0.192], 0.042, 0.033, verdigris, 16);
    link([s * 0.053, 0.338, 0.192], [s * 0.057, 0.202, 0.227], 0.034, 0.015, verdigris, 16);
    link([s * 0.058, 0.49, 0.023], [s * 0.132, 0.339, 0.057], 0.027, 0.019, verdigris, 16);
  }
}

// Named TileData decorations only. Shard-supplied art with an unrelated
// name keeps its usual sprite relief or explicit 3D Studio model.
export function gardenProp(g, o, near) {
  const { name = '', id, x, y, z, color } = o;
  const lamp = gardenLampHeight(id);
  if (lamp && name.startsWith('lamp ')) {
    lantern(g, o, lamp, near);
    return true;
  }
  if (name === 'elven wash basin')
    basin(rig(g, x, y, z, id <= 0x30e0 ? east : 0), near, color ?? 0x886239, id === 0x30e0 || id === 0x30e2);
  else if (name.startsWith('chickencoop ') || name === 'incubator')
    hutch(
      rig(g, x, y, z, id === 0x4513 || id === 0x407d ? east : 0),
      near,
      id === 0x4513 || id === 0x4514,
      color ?? oak,
    );
  else if (name.startsWith('venus fly trap'))
    flytrap(rig(g, x, y, z, id === 0x9968 ? east : 0), near, color ?? 0x6a872e);
  else if (/^topiary (?:llama|ostard|goblin)/.test(name))
    topiary(rig(g, x, y, z, name.endsWith('east') || id === 0x4966 ? east : 0), o, near);
  else if (name.startsWith('owl towncrier') || (name === 'bird' && id === 0x20ee))
    bird(rig(g, x, y, z, id === 0x9aa6 ? east : 0.31), near, id !== 0x20ee, color);
  else if (name.startsWith('golem_aztec_head') || name.startsWith('stasiselement'))
    clockwork(rig(g, x, y, z, id === 0x9db2 ? east : 0), near, id === 0x9db1 || id === 0x9db2, color);
  else if (name.startsWith('fairyonshroom')) fairy(rig(g, x, y, z, id === 0x9d0a ? east : 0), near, color);
  else return false;
  return true;
}
