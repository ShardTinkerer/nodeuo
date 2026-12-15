import { rig } from './diorama-craft.js';

const iron = 0x484441,
  oak = 0x94613c,
  wood = 0x70412a,
  brass = 0xc49953;
const east = Math.PI / 2;

// Keep the open spaces between the spokes. A closed cylinder would hide
// the treadle, belt, and the cart axle in a first-person view.
export function wheel({ quad, link, block }, x, y, z, r, near) {
  const count = near ? 16 : 8;
  const w = r * 0.096;
  let previous;
  for (let i = 0; i <= count; i++) {
    const angle = (i * 2 * Math.PI) / count;
    const dx = Math.cos(angle) * r,
      dy = Math.sin(angle) * r;
    const a = [x + dx, y + dy, z - w],
      b = [x + dx, y + dy, z + w];
    const c = [x + dx * 0.829, y + dy * 0.829, z + w],
      d = [x + dx * 0.829, y + dy * 0.829, z - w];
    if (previous) {
      quad(previous[0], a, b, previous[1], iron, 16);
      quad(previous[1], b, c, previous[2], oak, 3);
      quad(previous[3], d, a, previous[0], oak, 3);
      if (near) quad(previous[2], c, d, previous[3], wood, 3);
    }
    if (i < count && !(i % 2))
      link([x, y, z], [x + 0.857 * dx, y + 0.857 * dy, z], r * 0.069, r * 0.049, oak, 3, 4);
    previous = [a, b, c, d];
  }
  block(x, y - r * 0.113, z, r * 0.226, r * 0.226, r * 0.441, brass, 16);
}

function tub({ taper, block }, near, tall) {
  const n = near ? 12 : 7;
  const h = tall ? 0.921 : 0.566;
  taper(0, 0, 0, 0.331, 0.331, 0.419, 0.419, h, oak, 3, n, 0, 0, 0);
  // Recess the water below the stave rim. The top annulus and inner
  // surface share both rings, including at the lower detail level.
  taper(0, h, 0, 0.419, 0.419, 0.378, 0.378, 0.008, oak, 3, n, 0, 0, 0);
  taper(0, h - 0.06, 0, 0.37, 0.37, 0.378, 0.378, 0.068, wood, 3, n, 0, 0, 0);
  taper(0, h - 0.062, 0, 0.37, 0.37, 0.37, 0.37, 0.003, 0x569294, 2, n);
  for (const f of [0.124, 0.864]) {
    const radius = 0.348 + 0.088 * f;
    taper(0, h * f, 0, radius, radius, radius + 0.006, radius + 0.006, 0.053, iron, 16, n, 0, 0, 0);
    if (near)
      for (const s of [-1, 1]) block(0, h * f + 0.011, s * (radius - 0.01), 0.038, 0.023, 0.024, brass, 16);
  }
  if (near) for (const s of [-1, 1]) block(s * 0.412, h - 0.148, 0, 0.047, 0.236, 0.127, oak, 3);
}

function trough({ block }, near, side) {
  block(0, 0.122, 0, 1, 0.393, 0.654, wood, 3);
  block(0, 0.512, 0, 1, 0.122, 0.647, 0x46818c, 2);
  for (const s of [-1, 1]) {
    block(0, 0.202, s * 0.369, 1, 0.509, 0.105, oak, 3);
    if (near) {
      block(side * 0.292, 0, s * 0.349, 0.138, 0.76, 0.177, wood, 3);
      block(side * 0.292, 0.533, s * 0.444, 0.066, 0.059, 0.021, brass, 16);
    }
  }
  block(side * 0.451, 0.061, 0, 0.098, 0.657, 0.681, oak, 3);
}

function cauldron({ taper, block, link }, near) {
  const n = near ? 12 : 7;
  for (const s of [-1, 1]) {
    block(0.391 * s, 0, 0, 0.061, 1.52, 0.066, wood, 3);
    if (near) block(0.391 * s, 1.301, 0, 0.075, 0.082, 0.08, brass, 16);
    link([0.297 * s, 0.726, 0], [0, 1.22, 0], 0.022, 0.021, iron, 16);
  }
  block(0, 1.382, 0, 0.92, 0.069, 0.069, iron, 16);
  link([0, 1.385, 0], [0, 1.187, 0], 0.024, 0.022, iron, 16);
  taper(0, 0.263, 0, 0.148, 0.148, 0.342, 0.342, 0.203, iron, 16, n, 0, 0, 2);
  taper(0, 0.465, 0, 0.342, 0.342, 0.282, 0.282, 0.218, iron, 16, n);
  taper(0, 0.681, 0, 0.289, 0.289, 0.318, 0.318, 0.052, 0x635349, 16, n);
  taper(0, 0.733, 0, 0.287, 0.287, 0.287, 0.287, 0.004, 0x91aa52, 15, n);
  if (near) {
    link([-0.249, 0.92, 0.181], [0.077, 0.691, -0.172], 0.027, 0.023, oak, 3);
    for (const s of [-1, 1]) {
      block(0.391 * s, 0, 0, 0.105, 0.094, 0.473, wood, 3);
      block(0.284 * s, 0.675, 0, 0.068, 0.071, 0.061, brass, 16);
    }
    taper(0, 0.499, 0, 0.342, 0.342, 0.339, 0.339, 0.038, 0x776553, 16, n, 0, 0, 0);
    for (let i = 0; i < 5; i++) {
      const r = 0.024 + 0.007 * Math.sin(i * 3.1);
      taper(0.146 * Math.cos(i * 2.7), 0.734, 0.14 * Math.sin(i * 2.7), r, r, 0.01, 0.01, r, 0xbed678, 15, 6);
    }
  }
}

function spinning(r, near) {
  const { block, link, taper } = r;
  block(0, 0.222, 0, 0.918, 0.076, 0.294, oak, 3);
  for (const s of [-1, 1]) {
    block(0.369 * s, 0, 0, 0.106, 0.227, 0.259, wood, 3);
    block(0.112, 0.295, 0.088 * s, 0.049, 0.501, 0.04, oak, 3);
  }
  wheel(r, 0.112, 0.724, 0, 0.358, near);
  block(-0.362, 0.295, 0, 0.063, 0.583, 0.074, wood, 3);
  taper(-0.362, 0.624, 0, 0.064, 0.064, 0.057, 0.057, 0.209, 0xe7d8b8, 15, 8);
  if (!near) return;
  link([-0.362, 0.825, 0], [-0.098, 1.005, 0], 0.007, 0.007, 0xd4bf96, 15, 4);
  link([-0.362, 0.643, 0], [-0.126, 0.464, 0], 0.007, 0.007, 0xd4bf96, 15, 4);
  block(0.047, 0.063, 0.203, 0.442, 0.043, 0.157, oak, 3);
  link([0.187, 0.738, 0.113], [0.231, 0.103, 0.188], 0.021, 0.021, wood, 3);
  block(0.152, 0.718, 0.097, 0.142, 0.031, 0.047, brass, 16);
}

function loom({ block, link, quad }, near, side, color) {
  const cloth = color ?? 0x436d74;
  block(side * 0.426, 0.008, 0, 0.147, 0.106, 0.779, wood, 3);
  block(side * 0.426, 0.096, 0, 0.091, 1.386, 0.105, oak, 3);
  for (const y of [0.438, 1.318]) block(0, y, -0.021, 1, 0.09, 0.133, wood, 3);
  block(-side * 0.087, 0.462, 0.093, 0.825, 0.403, 0.016, cloth, 15);
  for (const y of [0.504, 0.53, 0.783, 0.811]) block(-side * 0.087, y, 0.103, 0.825, 0.011, 0.003, brass, 16);
  block(0, 0.864, 0.098, 1, 0.042, 0.063, oak, 3);
  if (near) {
    // Motifs are mirrored around the seam of the two UO tiles.
    for (let i = 0; i < 3; i++) {
      const x = side * (i * 0.261 - 0.344);
      for (const [radius, z, dye] of [
        [0.107, 0.104, brass],
        [0.073, 0.107, cloth],
        [0.039, 0.11, 0xe3bb75],
      ]) {
        quad(
          [x - radius, 0.652, z],
          [x, 0.652 + radius, z],
          [x + radius, 0.652, z],
          [x, 0.652 - radius, z],
          dye,
          15,
        );
      }
    }
    for (let i = 0; i < 17; i++) {
      const x = side * (i * 0.048 - 0.476);
      link([x, 0.903, 0.093], [x, 1.337, 0.047], 0.004, 0.004, 0xe5d4ad, 15, 3);
    }
    block(side * 0.426, 1.333, 0.064, 0.046, 0.048, 0.042, brass, 16);
    link([side * 0.425, 0.521, 0.063], [side * 0.425, 0.086, 0.34], 0.041, 0.039, oak, 3, 5);
  } else block(-side * 0.087, 0.895, 0.075, 0.825, 0.439, 0.009, 0xc0ad8e, 15);
}

function bench({ block }, near) {
  for (const s of [-1, 1]) block(0.319 * s, 0, 0, 0.089, 0.39, 0.256, wood, 3);
  block(0, 0.361, 0, 0.862, 0.091, 0.336, oak, 3);
  if (near) block(0, 0.13, 0, 0.702, 0.062, 0.054, oak, 3);
}

function mortar({ taper, link }) {
  taper(0, 0, 0, 0.086, 0.086, 0.139, 0.139, 0.167, 0xb7af94, 21, 8);
  taper(0, 0.167, 0, 0.109, 0.109, 0.108, 0.108, 0.003, 0x463c32, 21, 8);
  link([-0.041, 0.161, 0], [0.142, 0.332, 0.085], 0.041, 0.029, 0xd1c9a8, 21, 7);
}

function alchemy({ block, taper, oval, link }, near) {
  const copper = 0xb26b42;
  for (const s of [-1, 1]) block(0.354 * s, 0, 0, 0.133, 0.672, 0.471, wood, 3);
  block(0, 0.659, 0, 0.962, 0.095, 0.64, oak, 3);
  block(-0.178, 0.747, 0, 0.421, 0.102, 0.41, iron, 16);
  taper(-0.178, 0.842, 0, 0.174, 0.174, 0.208, 0.208, 0.261, copper, 16, 10);
  taper(-0.178, 1.096, 0, 0.22, 0.22, 0.052, 0.052, 0.169, brass, 16, 10);
  link([-0.178, 1.248, 0], [-0.178, 1.463, 0], 0.042, 0.038, copper, 16, 8);
  link([-0.178, 1.428, 0], [0.238, 1.428, 0], 0.038, 0.038, copper, 16, 8);
  link([0.221, 1.428, 0], [0.221, 0.987, 0], 0.038, 0.031, copper, 16, 8);
  oval(0.221, 0.867, 0, 0.106, 0.114, 0.106, 0x38937b, 16, 8);
  taper(0.221, 0.948, 0, 0.047, 0.047, 0.047, 0.047, 0.058, brass, 16, 8);
  if (!near) return;
  block(0, 0.153, 0, 0.627, 0.046, 0.397, wood, 3);
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 0.172;
    taper(x, 0.197, 0.038, 0.071, 0.071, 0.078, 0.078, 0.183, [0x43637d, 0x695a3b, 0x485c49][i], 16, 8);
    taper(x, 0.377, 0.038, 0.079, 0.079, 0.045, 0.045, 0.048, brass, 16, 8);
    taper(x, 0.424, 0.038, 0.043, 0.043, 0.047, 0.047, 0.051, wood, 3, 7);
  }
  for (const y of [0.877, 1.041])
    taper(-0.178, y, 0, 0.213, 0.213, 0.217, 0.217, 0.037, brass, 16, 10, 0, 0, 0);
  for (let i = 0; i < 14; i++) {
    const a = i * 1.35,
      b = (i + 1) * 1.35;
    link(
      [0.221 + 0.107 * Math.cos(a), 1.381 - i * 0.019, 0.107 * Math.sin(a)],
      [0.221 + 0.107 * Math.cos(b), 1.362 - i * 0.019, 0.107 * Math.sin(b)],
      0.022,
      0.022,
      brass,
      16,
    );
  }
  link([0.221, 1.396, 0], [0.331, 1.381, 0], 0.024, 0.022, brass, 16, 6);
  link([0.328, 1.115, 0], [0.221, 1.108, 0], 0.024, 0.022, brass, 16, 6);
  for (const s of [-1, 1]) {
    taper(0.296, 0.752, s * 0.214, 0.045, 0.045, 0.042, 0.042, 0.109, s === 1 ? 0x447e90 : 0xa94e4a, 16, 6);
    taper(0.296, 0.859, s * 0.214, 0.032, 0.032, 0.026, 0.026, 0.046, brass, 16, 6);
  }
}

export function drawTrade(g, { x, y, z, id, color }, near) {
  const at = (yaw = 0) => rig(g, x, y, z, yaw);
  if (id === 0xe7b || id === 0x154d) tub(at(), near, id === 0x154d);
  else if (id >= 0xb41 && id <= 0xb44) {
    const along = id <= 0xb42;
    trough(at(along ? -east : 0), near, id % 2 ? -1 : 1);
  } else if (id === 0x974 || id === 0x975) cauldron(at(id === 0x974 ? east : 0), near);
  else if (id === 0x1049 || id === 0x104a) bench(at(id === 0x1049 ? east : 0), near);
  else if (id >= 0x105f && id <= 0x1066) {
    const along = (id - 0x105f) % 4 < 2;
    loom(at(along ? east : 0), near, id % 2 ? -1 : 1, color);
  } else if (
    (id >= 0x1015 && id <= 0x1017) ||
    (id >= 0x1019 && id <= 0x101e) ||
    (id >= 0x10a4 && id <= 0x10a6)
  ) {
    spinning(at(id < 0x1019 ? 0 : id <= 0x101b ? east : id <= 0x101e ? Math.PI : -east), near);
  } else if (id === 0xe9b) mortar(at());
  else if (
    id === 0x2dd3 ||
    id === 0x2dd4 ||
    (id >= 0x9d83 && id <= 0x9d8a) ||
    (id >= 0x9d8e && id <= 0x9d95)
  ) {
    alchemy(at((id >= 0x9d83 && id <= 0x9d8a) || id === 0x2dd3 ? east : 0), near);
  } else return false;
  return true;
}
