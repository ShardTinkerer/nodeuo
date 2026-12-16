import {
  wood,
  dark,
  ivory,
  gold,
  iron,
  stone,
  slate,
  jade,
  red,
  ocean,
  sides,
} from './diorama-collection-craft.js';

function cabinet(r, k) {
  const { name, block, line, round, dye, near, accent } = r;
  const h = k === 'chair' ? 0.471 : k === 'chest' && /cabinet|armoir/.test(name) ? 1.59 : 0.796;
  const c = dye ?? (/safe|sink/.test(name) ? slate : wood);
  block(0, h - 0.09, 0, 0.91, 0.09, 0.645, c, 3);
  if (k === 'chest') {
    block(0, 0.026, 0, 0.853, h - 0.14, 0.586, c, 3);
    if (near) {
      for (const s of sides) {
        block(0.205 * s, 0.078, 0.297, 0.381, h - 0.235, 0.025, dark, 3);
        block(0.205 * s, 0.098, 0.308, 0.342, h - 0.288, 0.021, c, 3);
        round(0.045 * s, h * 0.5, 0.34, 0.024, 0.024, 0.029, gold, 16);
      }
    }
    return;
  }
  for (const s of sides) {
    if (near) for (const d of sides) block(0.394 * s, 0, 0.244 * d, 0.069, h - 0.086, 0.071, dark, 3);
    else block(0.382 * s, 0, 0, 0.072, h - 0.086, 0.493, dark, 3);
  }
  if (k === 'chair') {
    block(0, h, -0.26, 0.803, 0.697, 0.065, ivory, 15);
    if (near) for (const s of sides) round(0.071 * s, h + 0.439, -0.224, 0.037, 0.056, 0.018, dark);
    return;
  }
  if (k === 'desk') {
    if (name.includes('sink')) r.taper(0, h, 0, 0.193, 0.173, 0.284, 0.248, 0.17, stone, 4, 8);
    else if (near) {
      block(0, h, 0, 0.421, 0.013, 0.327, ivory, 15);
      block(-0.24, h, -0.161, 0.073, 0.119, 0.078, accent, 16);
    }
    return;
  }
  // Workshop tabletop and individually profiled fittings.
  if (/cook|blacksmith/.test(name)) {
    block(0, h, 0, 0.761, 0.36, 0.509, iron, 16);
    block(0, h + 0.053, 0.256, 0.447, 0.232, 0.021, dark);
    if (near) for (const i of [-1, 0, 1]) round(0.151 * i, h + 0.155, 0.27, 0.064, 0.061, 0.019, red, 18);
    r.disc(-0.258, h + 0.354, 0, 0.084, 0.397, slate, 16);
  } else if (name.includes('coffee')) {
    r.disc(0, h, 0, 0.171, 0.484, gold, 16);
    r.disc(0, h + 0.484, 0, 0.207, 0.027, wood, 3);
    line([0, h + 0.195, 0.16], [0, h + 0.117, 0.251], 0.032, gold, 16);
  } else {
    block(0.21, h, 0, 0.138, 0.431, 0.211, iron, 16);
    block(0, h + 0.384, 0, 0.529, 0.099, 0.211, gold, 16);
    line([-0.215, h + 0.415, 0], [-0.215, h + 0.021, 0], 0.024, iron, 16, 0.011);
    if (near) r.ring(0.219, h + 0.214, 0.132, 0.157, 0.157, 0.023, gold, 16, true);
  }
}
function framed(r, k) {
  const { name, block, line, round, near, dye, accent, tri } = r;
  const h = k === 'standard' ? 1.814 : k === 'screen' ? 1.403 : 1.291;
  const c = dye ?? accent;
  if (k === 'easel') {
    for (const s of sides) line([s * 0.31, 0, 0.132], [s * 0.071, h, -0.107], 0.028, wood, 3);
    line([0, 0, -0.331], [0, h, -0.107], 0.028, wood, 3);
    block(0, 0.332, 0.027, 0.716, 0.048, 0.118, wood, 3);
    if (!name.includes('canvas')) return;
  } else if (k === 'standard') {
    block(0, 0, 0, 0.317, 0.082, 0.317, slate, 4);
    line([0, 0, 0], [0, h, 0], 0.035, wood, 3);
    line([-0.411, h - 0.068, 0], [0.411, h - 0.068, 0], 0.033, gold, 16);
    tri([-0.312, h - 0.963, 0.041], [0.312, h - 0.963, 0.041], [0, h - 1.189, 0.051], c, 15);
  } else {
    block(0, 0, 0, 0.927, h, 0.082, dark, 3);
    if (near) block(0, 0.042, 0.044, 0.843, h - 0.088, 0.018, gold, 16);
  }
  const y = k === 'standard' ? h - 0.966 : k === 'easel' ? 0.377 : 0.081;
  const bg = /mirro/.test(name) ? 0xa7bab5 : k === 'standard' ? c : ivory;
  block(0, y, 0.077, k === 'screen' ? 0.782 : 0.648, h - y - 0.086, 0.021, bg, 15);
  if (!near) return;
  if (k === 'standard') {
    round(0, y + 0.406, 0.098, 0.139, 0.161, 0.025, gold, 16);
    tri([0, y + 0.705, 0.119], [-0.085, y + 0.361, 0.122], [0.085, y + 0.361, 0.122], dark);
  } else if (name.includes('paper screen')) {
    for (const i of [-1, 0, 1]) {
      block(i * 0.207, y, 0.101, 0.027, h - y - 0.077, 0.029, wood, 3);
      block(0, y + 0.324 * (i + 2), 0.101, 0.791, 0.028, 0.028, wood, 3);
    }
  } else if (!name.includes('mirro')) {
    block(0, y + 0.023, 0.095, 0.597, 0.339, 0.02, ocean);
    round(0.13, h - 0.286, 0.096, 0.082, 0.079, 0.014, gold);
    for (const s of sides)
      tri(
        [s * 0.281, y + 0.228, 0.118],
        [s * 0.119, y + 0.66, 0.118],
        [-s * 0.149, y + 0.194, 0.116],
        s < 0 ? jade : c,
        15,
      );
  }
}
function fixture(r, k) {
  const { disc, near, round, block, taper, line, dye, accent, name } = r;
  const c = dye ?? accent;
  switch (k) {
    case 'blacktile':
      block(0, 0, 0, 1, 0.016, 1, dye ?? 0x08080d);
      break;
    case 'beekeeper': {
      // Hanging shop board with a banded skep and a brass hanger.
      block(0, 0.971, 0, 0.817, 0.543, 0.061, dark, 3);
      for (const s of sides) {
        line([s * 0.267, 1.496, 0], [s * 0.267, 1.676, 0], 0.014, iron, 16);
        block(0, 1.018, 0.034 * s, 0.718, 0.443, 0.017, dye ?? wood, 3);
        taper(0, 1.101, 0.051 * s, 0.171, 0.039, 0.061, 0.021, 0.241, gold, 16, 6);
        if (near) {
          block(0, 1.097, 0.092 * s, 0.068, 0.094, 0.022, dark);
          for (let i = 0; i < 3; i++)
            block(0, 1.136 + i * 0.078, 0.092 * s, 0.316 - i * 0.069, 0.018, 0.01, ivory);
        }
      }
      break;
    }
    case 'memorial': {
      const step = Math.abs(r.id - 0x1187);
      const h = 2.071 - step * 0.621;
      block(0, 0.004, 0, 0.996, 0.161, 0.996, slate, 4);
      taper(0, 0.16, 0, 0.44, 0.41, 0.331, 0.304, h, stone, 4, 8);
      block(0, h + 0.151, 0, 0.761, 0.086, 0.693, slate, 4);
      block(0, 0.211, 0.394, 0.41, 0.303, 0.04, gold, 16);
      if (near) {
        for (let i = 0; i < 3; i++) block(0, 0.276 + i * 0.07, 0.418, 0.246 + i * 0.042, 0.015, 0.014, dark);
        taper(0, h + 0.235, 0, 0.293, 0.272, 0.077, 0.064, 0.546, ivory, 4, 6);
      }
      break;
    }
    case 'sigil':
      disc(0, 0.001, 0, 0.342, 0.026, 0x211c22, 4);
      r.ring(0, 0.031, 0, 0.243, 0.243, 0.014, gold, 18);
      if (near)
        for (const s of sides) line([-0.15, 0.03, 0.15 * s], [0.15, 0.03, -0.15 * s], 0.017, ivory, 18);
      break;
    case 'fizzle':
      for (let i = 0; i < (near ? 8 : 4); i++) {
        const u = 2.4 * i;
        const x = 0.132 * Math.sin(u),
          z = 0.132 * Math.cos(u),
          y = i * 0.086;
        taper(x, y, z, 0.047, 0.043, 0.008, 0.006, 0.126, i % 2 ? stone : slate, 0, 4, x * 0.4, z * 0.4);
      }
      break;
    case 'altar':
      block(0, 0, 0, 0.906, 0.139, 0.91, slate, 4);
      block(0, 0.139, 0, 0.723, 0.497, 0.718, stone, 4);
      block(0, 0.633, 0, 0.897, 0.113, 0.877, slate, 4);
      taper(0, 0.742, 0, 0.075, 0.075, 0.156, 0.156, 0.239, c, 31, 5);
      taper(0, 0.981, 0, 0.156, 0.156, 0, 0, 0.218, c, 31, 5);
      if (near)
        for (const s of sides)
          for (const d of sides) disc(0.337 * s, 0.745, 0.337 * d, 0.051, 0.056, gold, 16);
      break;
    case 'house':
      block(0, 0, 0, 0.784, 0.641, 0.684, wood, 3);
      taper(0, 0.633, 0, 0.453, 0.403, 0.043, 0.402, 0.36, slate, 4, 4);
      if (near) {
        block(0.177, 0, 0.353, 0.229, 0.464, 0.03, dark, 3);
        block(-0.145, 0.233, 0.353, 0.208, 0.228, 0.029, ivory);
      }
      break;
    case 'beacon':
      taper(0, 0, 0, 0.243, 0.243, 0.152, 0.152, 0.842, stone, 4, 8);
      disc(0, 0.825, 0, 0.251, 0.049, slate, 4);
      disc(0, 0.873, 0, 0.139, 0.241, ivory, 18);
      taper(0, 1.116, 0, 0.244, 0.244, 0, 0, 0.174, red, 4, 7);
      if (near) for (const s of sides) block(0.14 * s, 0.873, 0, 0.023, 0.24, 0.033, iron, 16);
      break;
    case 'fountain':
      disc(0, 0.003, 0, 0.497, 0.203, stone, 4);
      disc(0, 0.202, 0, 0.432, 0.012, ocean);
      disc(0, 0.209, 0, 0.134, 0.452, slate, 4);
      taper(0, 0.648, 0, 0.167, 0.167, 0.326, 0.326, 0.16, stone, 4, 8);
      if (near) {
        round(0, 0.856, 0, 0.172, 0.143, 0.21, jade);
        round(0, 0.819, 0.223, 0.086, 0.073, 0.088, jade);
        line([0, 0.813, 0.254], [0, 0.214, 0.366], 0.019, ocean, 31);
      }
      break;
    case 'cage':
      disc(0, 0, 0, 0.265, 0.061, wood, 3);
      disc(0, 0.514, 0, 0.264, 0.05, gold, 16);
      for (let i = 0; i < r.n; i++)
        line(
          [Math.sin((i * 6.28) / r.n) * 0.24, 0.056, Math.cos((i * 6.28) / r.n) * 0.24],
          [Math.sin((i * 6.28) / r.n) * 0.24, 0.52, Math.cos((i * 6.28) / r.n) * 0.24],
          0.01,
          iron,
          16,
        );
      if (near) {
        round(0, 0.204, 0, 0.095, 0.077, 0.113, ivory);
        round(0, 0.305, 0.092, 0.057, 0.063, 0.052, ivory);
      }
      break;
    case 'frame':
      block(0, 0, 0, 0.872, 0.104, 0.53, wood, 3);
      for (const s of sides) block(s * 0.372, 0.088, 0, 0.105, 1.351, 0.128, dark, 3);
      block(0, 1.292, 0, 0.879, 0.148, 0.144, wood, 3);
      block(0, 0.707, 0, 0.674, 0.197, 0.09, iron, 16);
      if (near) for (const s of sides) disc(s * 0.166, 0.905, 0, 0.077, 0.012, gold, 16);
      break;
    case 'dummy':
      block(0, 0, 0, 0.399, 0.061, 0.412, wood, 3);
      line([0, 0.062, 0], [0, 1.46, 0], 0.048, dark, 3);
      line([-0.412, 1.147, 0], [0.412, 1.147, 0], 0.051, wood, 3);
      round(0, 0.993, 0, 0.194, 0.358, 0.165, c, 15);
      round(0, 1.462, 0, 0.142, 0.159, 0.129, ivory);
      if (near) {
        disc(0, 1.008, 0, 0.207, 0.076, dark, 3, 0.169);
        disc(0, 1.563, 0, 0.206, 0.037, wood, 3);
      }
      break;
    case 'totem':
      block(0, 0, 0, 0.362, 1.523, 0.362, wood, 3);
      for (let i = 0; i < 3; i++) {
        const y = 0.321 + i * 0.438;
        round(0, y, 0.11, 0.203, 0.222, 0.149, i === 1 ? red : gold);
        if (near) for (const s of sides) round(0.072 * s, y + 0.052, 0.253, 0.03, 0.026, 0.016, dark);
      }
      break;
    case 'hazard':
      block(0, 0.006, 0, 0.914, 0.036, 0.914, slate, 4);
      if (/floor|trap_door/.test(name)) block(0, 0.038, 0, 0.776, 0.019, 0.776, dark, 3);
      else
        for (const i of sides)
          for (const j of sides) taper(0.224 * i, 0.036, 0.224 * j, 0.082, 0.082, 0, 0, 0.167, iron, 16, 5);
      break;
    case 'mat':
      block(0, 0.004, 0, 0.894, 0.025, 0.711, name.includes('grass') ? jade : c, 15);
      if (near) for (const s of sides) block(0, 0.029, 0.297 * s, 0.873, 0.005, 0.037, ivory, 15);
      break;
    case 'shrub':
      taper(0, 0, 0, 0.179, 0.179, 0.231, 0.231, 0.366, wood, 3, 7);
      disc(0, 0.345, 0, 0.234, 0.046, red);
      line([0, 0.36, 0], [0, 0.946, 0], 0.071, dark, 3);
      round(0, 0.863, 0, 0.332, 0.359, 0.321, jade, 15);
      if (near) round(0, 1.237, 0, 0.209, 0.242, 0.213, 0x709a44, 15);
      break;
  }
}
function timepiece(r, k) {
  const { near, block, line, disc, ring, round, taper, accent, name, dye } = r;
  const c = dye ?? gold;
  switch (k) {
    case 'planet': {
      disc(0, 0, 0, 0.204, 0.082, wood, 3);
      disc(0, 0.066, 0, 0.057, 0.217, gold, 16);
      round(0, 0.436, 0, 0.181, 0.178, 0.177, ocean);
      if (near) {
        ring(0, 0.436, 0, 0.224, 0.224, 0.016, c, 16, true);
        ring(0, 0.401, 0, 0.273, 0.273, 0.011, c, 16);
      }
      break;
    }
    case 'timer':
      disc(0, 0, 0, 0.117, 0.027, wood, 3);
      disc(0, 0.324, 0, 0.117, 0.027, wood, 3);
      taper(0, 0.029, 0, 0.084, 0.084, 0.009, 0.009, 0.144, ivory, 31, r.n);
      taper(0, 0.173, 0, 0.009, 0.009, 0.084, 0.084, 0.149, accent, 31, r.n);
      if (near) for (const s of sides) line([0.101 * s, 0.025, 0], [0.101 * s, 0.323, 0], 0.008, gold, 16);
      break;
    case 'bell':
      taper(0, 0.046, 0, 0.156, 0.158, 0.068, 0.068, 0.218, c, 16, r.n);
      disc(0, 0.036, 0, 0.172, 0.024, c, 16);
      round(0, 0.039, 0, 0.038, 0.038, 0.038, dark);
      if (near) ring(0, 0.283, 0, 0.04, 0.04, 0.012, dark, 16, true);
      break;
    case 'lights':
      for (let i = -1; i <= 1; i++) {
        const x = i * 0.124,
          y = 0.239 + i * 0.065;
        line([x, 0, 0], [x, y, 0], 0.012, wood, 3);
        round(x, y, 0, 0.043, 0.059, 0.042, i === 0 ? accent : gold, name.includes(' off ') ? 16 : 18);
      }
      break;
    case 'clock':
    case 'target': {
      const clock = k === 'clock',
        wheel = /wheel/.test(name);
      const h = clock ? 0.712 : 0.341;
      if (clock) block(0, 0, 0, 0.47, 0.924, 0.321, dark, 3);
      else block(0, 0, 0, 0.183, 0.339, 0.087, wood, 3);
      const face = clock ? ivory : (dye ?? wood);
      line([0, h, 0.067], [0, h, 0.202], 0.221, face, 4);
      round(0, h, 0.201, 0.218, 0.221, 0.008, face);
      if (near) {
        ring(0, h, 0.201, 0.217, 0.217, 0.019, gold, 16, true);
        const count = wheel ? 8 : clock ? 2 : 4;
        for (let i = 0; i < count; i++) {
          const a = (i * 6.283) / count + (clock ? i * 0.971 : 0);
          line(
            [0, h, 0.213],
            [Math.sin(a) * (wheel ? 0.271 : 0.163), h + Math.cos(a) * (wheel ? 0.271 : 0.163), 0.213],
            0.011,
            dark,
            3,
          );
        }
        round(0, h, 0.216, 0.038, 0.042, 0.018, red);
      }
      break;
    }
    case 'boat':
      taper(0, 0.001, 0, 0.162, 0.051, 0.303, 0.092, 0.111, wood, 3, 6);
      disc(0, 0.107, 0, 0.01, 0.367, dark, 3);
      r.tri([0, 0.434, 0], [0.194, 0.164, 0], [0, 0.164, 0], ivory, 15);
      break;
    case 'carriage':
      block(0, 0.158, 0, 0.584, 0.184, 0.307, wood, 3);
      line([-0.317, 0.325, 0], [0.392, 0.426, 0], 0.131, slate, 16, 0.089);
      for (const s of sides) {
        round(0, 0.17, 0.176 * s, 0.167, 0.17, 0.041, dark, 3);
        if (near) ring(0, 0.176, 0.216 * s, 0.143, 0.143, 0.013, iron, 16, true);
      }
      break;
  }
}
export function drawTown(r, k) {
  if (k === 'chest' || k === 'chair' || k === 'desk' || k === 'machine') cabinet(r, k);
  else if (k === 'easel' || k === 'standard' || k === 'screen') framed(r, k);
  else if (timepieces.has(k)) timepiece(r, k);
  else fixture(r, k);
}
const timepieces = new Set(['boat', 'bell', 'timer', 'clock', 'planet', 'lights', 'carriage', 'target']);
