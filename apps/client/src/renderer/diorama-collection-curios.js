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

function study(r, k) {
  const { block, round, disc, line, near, accent, id, dye, ring, name } = r;
  const c = dye ?? wood;
  switch (k) {
    case 'scroll':
    case 'book':
    case 'cards': {
      const paper = k === 'scroll',
        book = k === 'book';
      const w = paper ? 0.373 : book ? 0.262 : 0.173,
        h = book ? 0.087 : paper ? 0.011 : 0.032;
      block(0, 0.004, 0, w, h, w * 0.874, ivory, 15);
      if (book) block(0, h, 0, w + 0.011, 0.019, w * 0.904, dye ?? red, 15);
      if (paper)
        for (const s of sides) line([s * 0.181, 0.031, -0.191], [s * 0.181, 0.031, 0.191], 0.026, ivory, 15);
      if (near) {
        if (book) {
          block(-w * 0.5, 0, 0, 0.026, h + 0.019, w * 0.904, dark, 3);
          disc(0, h + 0.019, 0, 0.047, 0.006, gold, 16);
        } else
          for (let j = -1; j < 2; j++)
            block(0, h + 0.004, 0.039 * j, w * 0.55, 0.004, 0.009, j === 1 ? red : dark, 15);
      }
      break;
    }
    case 'board':
      block(0, 0, 0, 0.417, 0.026, 0.391, c, 3);
      if (near) {
        for (let i = 0; i < 6; i++)
          for (let j = i & 1; j < 6; j += 2)
            r.quad(
              [i * 0.059 - 0.177, 0.027, j * 0.059 - 0.177],
              [i * 0.059 - 0.177, 0.027, j * 0.059 - 0.119],
              [i * 0.059 - 0.119, 0.027, j * 0.059 - 0.119],
              [i * 0.059 - 0.119, 0.027, j * 0.059 - 0.177],
              ivory,
            );
        for (const s of sides)
          for (const x of [-0.09, 0, 0.09]) disc(x, 0.028, 0.119 * s, 0.024, 0.021, s === 1 ? dark : ivory);
      }
      break;
    case 'pawn':
      disc(0, 0, 0, 0.058, 0.024, c, 3);
      line([0, 0.021, 0], [0, 0.124, 0], 0.042, ivory, 4, 0.02);
      round(0, 0.14, 0, 0.04, 0.038, 0.04, ivory, 4);
      break;
    case 'paint':
    case 'ink':
      disc(0, 0, 0, 0.101, 0.079, k === 'paint' ? ivory : ocean);
      if (near) for (const s of sides) line([0, 0.076, 0], [s * 0.11, 0.291, 0.031], 0.007, wood, 3);
      round(0.043, 0.081, 0.017, 0.029, 0.009, 0.026, accent);
      break;
    case 'pipe':
      line([0, 0.029, -0.241], [0, 0.043, 0.194], 0.016, gold, 16, /trumpet/.test(name) ? 0.097 : 0.031);
      if (near) for (let i = 0; i < 5; i++) disc(0, 0.056, -0.124 + i * 0.049, 0.008, 0.006, dark);
      break;
    case 'lute':
      round(0, 0.126, 0.012, 0.139, 0.129, 0.058, c, 3);
      round(0, 0.244, 0, 0.106, 0.096, 0.053, c, 3);
      line([0, 0.255, 0], [0, 0.596, 0], 0.037, dark, 3, 0.023);
      if (near)
        for (const i of [-1, 0, 1])
          line([0.029 * i, 0.127, 0.067], [0.017 * i, 0.573, 0.029], 0.004, ivory, 16);
      break;
    case 'musicbox':
      block(0, 0, 0, 0.281, 0.123, 0.179, wood, 3);
      block(0, 0.119, -0.081, 0.288, 0.154, 0.019, dark, 3);
      line([-0.083, 0.144, 0], [0.083, 0.144, 0], 0.031, gold, 16);
      if (near) disc(0, 0.119, 0.052, 0.019, 0.012, iron, 16);
      break;
    case 'scope':
      line([-0.201, 0.348, 0], [0.223, 0.512, 0], 0.036, gold, 16, 0.077);
      for (const s of sides) line([s * 0.164, 0.002, 0.078], [0, 0.432, 0], 0.014, wood, 3);
      line([0, 0.001, -0.127], [0, 0.432, 0], 0.014, wood, 3);
      break;
    case 'balance':
      disc(0, 0, 0, 0.093, 0.027, wood, 3);
      line([0, 0.026, 0], [0, 0.326, 0], 0.016, gold, 16);
      line([-0.156, 0.3, 0], [0.156, 0.3, 0], 0.011, gold, 16);
      for (const s of sides) {
        disc(0.156 * s, 0.13, 0, 0.077, 0.022, iron, 16);
        line([0.156 * s, 0.14, 0], [0.156 * s, 0.3, 0], 0.006, gold, 16);
      }
      break;
    case 'beads':
    case 'coil':
    case 'cord':
    case 'wreath': {
      const wire = k === 'coil',
        branch = k === 'wreath';
      const w = branch ? 0.18 : 0.131;
      const col = wire ? (/gold/.test(name) ? gold : iron) : branch ? jade : c;
      ring(0, 0.028, 0, w, w, 0.019, col, wire ? 16 : 15);
      if (near) {
        if (wire || k === 'cord') ring(0, 0.052, 0, w * 0.954, w * 0.954, 0.017, col, wire ? 16 : 15);
        else
          for (let i = 0; i < 7; i++)
            round(
              w * Math.sin(i * 0.897),
              0.042,
              w * Math.cos(i * 0.897),
              0.025,
              0.024,
              0.026,
              branch ? red : accent,
            );
      }
      break;
    }
    case 'bundle':
    case 'tool':
    case 'rod':
    case 'antique':
      if (k === 'antique') block(0, 0, 0, 0.204, 0.031, 0.574, dark, 3);
      for (let i = 0; i < (k === 'bundle' && near ? 4 : 1); i++) {
        const x = i * 0.035;
        line(
          [x, 0.049, -0.224],
          [x, 0.049, 0.223],
          0.016,
          k === 'antique' ? iron : c,
          k === 'antique' ? 16 : 3,
        );
        if (k === 'tool') block(x, 0.016, 0.112, 0.166, 0.064, 0.071, iron, 16);
        else if (k === 'antique') block(x, 0.041, -0.131, 0.144, 0.027, 0.024, gold, 16);
        else if (near) line([x, 0.049, 0.186], [x, 0.049, 0.231], 0.024, iron, 16, 0.019);
      }
      break;
    case 'plane':
      block(0, 0, 0, 0.296, 0.057, 0.146, c, 3);
      block(0.048, 0.057, 0, 0.029, 0.091, 0.114, slate, 16);
      if (near) round(-0.077, 0.091, 0, 0.044, 0.049, 0.038, dark, 3);
      break;
    case 'key':
      line([0, 0.016, -0.131], [0, 0.016, 0.09], 0.013, gold, 16);
      block(0.02, 0.008, -0.099, 0.044, 0.026, 0.042, gold, 16);
      ring(0, 0.014, 0.121, 0.046, 0.048, 0.011, gold, 16);
      break;
    case 'hook':
      line([-0.034, 0.019, -0.139], [-0.034, 0.019, 0.069], 0.014, iron, 16);
      line([-0.034, 0.019, 0.069], [0.051, 0.019, 0.13], 0.014, iron, 16);
      line([0.051, 0.019, 0.13], [0.084, 0.019, 0.017], 0.012, iron, 16, 0);
      break;
    case 'switch':
      block(0, 0, 0, 0.217, 0.053, 0.138, dark, 3);
      line([0, 0.052, 0], [0.089, 0.247, 0], 0.017, iron, 16);
      round(0.091, 0.244, 0, 0.033, 0.036, 0.034, red);
      break;
    case 'web':
      for (let i = 0; i < 6; i++)
        line(
          [0, 0.013, 0],
          [0.278 * Math.cos(i * 1.047), 0.013, 0.278 * Math.sin(i * 1.047)],
          0.006,
          ivory,
          15,
        );
      ring(0, 0.013, 0, 0.224, 0.224, 0.006, ivory, 15);
      if (near) ring(0, 0.014, 0, 0.121, 0.121, 0.006, ivory, 15);
      break;
    case 'token':
    case 'badge':
    case 'star': {
      const w = k === 'token' ? 0.063 : 0.102;
      const col = /vice/.test(name) ? red : /virtue/.test(name) ? jade : accent;
      disc(0, 0, 0, w, 0.024, gold, 16);
      disc(0, 0.023, 0, w * 0.829, 0.008, col, 16);
      if (near)
        for (let i = 0; i < 4; i++) {
          const a = i * 1.571 + id * 0.067;
          r.tri(
            [0, 0.048, 0],
            [w * Math.sin(a), 0.036, w * Math.cos(a)],
            [w * 0.32 * Math.sin(a + 0.7), 0.033, w * 0.32 * Math.cos(a + 0.7)],
            ivory,
            16,
          );
        }
      break;
    }
    default:
      return false;
  }
  return true;
}
export function drawCurio(r, k) {
  if (study(r, k)) return;
  const { block, round, disc, line, near, accent, id, dye, ring, name, n, taper, tri } = r;
  switch (k) {
    case 'greaves':
      for (const s of sides) {
        taper(0.076 * s, 0.003, 0, 0.056, 0.059, 0.074, 0.071, 0.184, dye ?? iron, 16, n);
        if (near) disc(0.076 * s, 0.184, 0, 0.076, 0.018, gold, 16);
      }
      break;
    case 'cushion':
    case 'silk':
    case 'hide':
    case 'saddle':
      round(0, 0.061, 0, 0.219, 0.059, 0.181, dye ?? (k === 'hide' || k === 'saddle' ? wood : accent), 15);
      if (k === 'saddle') for (const s of sides) round(0, 0.114, 0.117 * s, 0.171, 0.096, 0.039, dark, 3);
      if (near) for (const s of sides) block(0.139 * s, 0.109, 0, 0.022, 0.009, 0.217, gold, 15);
      break;
    case 'yarn':
      round(0, 0.078, 0, 0.086, 0.079, 0.087, accent, 15);
      if (near) ring(0, 0.069, 0, 0.087, 0.089, 0.009, ivory, 15);
      break;
    case 'mask':
      round(0, 0.124, 0, 0.119, 0.128, 0.037, accent, 15);
      for (const s of sides) {
        round(s * 0.045, 0.143, 0.037, 0.026, 0.017, 0.009, dark);
        if (near) line([s * 0.073, 0.189, 0], [s * 0.139, 0.268, 0.027], 0.026, ivory, 16, 0.002);
      }
      break;
    case 'rock':
    case 'crystal':
    case 'powder': {
      const crystal = k === 'crystal',
        dust = k === 'powder';
      const gem =
        {
          12691: 0x39b6ae,
          12693: 0xffc767,
          12694: ivory,
          12695: 0xa82725,
          12696: 0x479ad5,
          10973: ocean,
          13044: red,
        }[id] ?? (/emerald/.test(name) ? jade : /sapphire/.test(name) ? ocean : accent);
      const c = dye ?? (crystal ? gem : dust ? (/gold/.test(name) ? gold : ivory) : stone);
      const h = crystal ? 0.189 : dust ? 0.042 : 0.108;
      taper(0, 0.002, 0, 0.088, 0.089, 0.107, 0.094, h * 0.502, c, crystal ? 31 : 4, 6);
      taper(0, h * 0.502, 0, 0.107, 0.094, 0, 0, h * 0.498, c, crystal ? 31 : 4, 6, 0.034);
      if (near && dust)
        for (let i = 0; i < 4; i++)
          round(Math.sin(i * 2.39) * 0.123, 0.013, Math.cos(i * 2.39) * 0.123, 0.016, 0.012, 0.017, c);
      break;
    }
    case 'eye':
    case 'orb':
    case 'marbles': {
      const c =
        k === 'eye'
          ? ivory
          : k === 'orb'
            ? accent
            : /ice/.test(name)
              ? ocean
              : /fire/.test(name)
                ? red
                : slate;
      round(0, 0.094, 0, 0.092, 0.092, 0.092, c, k === 'orb' ? 31 : 16);
      if (k === 'eye') {
        round(0, 0.158, 0.061, 0.045, 0.034, 0.036, jade);
        round(0, 0.176, 0.085, 0.021, 0.022, 0.021, dark);
      }
      if (k === 'orb') disc(0, 0, 0, 0.091, 0.036, gold, 16);
      else if (k === 'marbles' && near && /balls|shot/.test(name))
        for (const s of sides) round(0.11 * s, 0.07, 0.092, 0.069, 0.069, 0.069, c, 16);
      break;
    }
    case 'feather':
    case 'fold':
      for (const s of sides) {
        const h = k === 'fold' ? 0.179 : 0.032;
        tri([0, 0.014, -0.142], [s * 0.108, h, 0.031], [0, 0.018, 0.167], s === 1 ? ivory : accent, 15);
        if (near) tri([0, 0.018, 0.167], [s * 0.046, 0.016, 0.073], [s * 0.108, h, 0.031], ivory, 15);
      }
      line([0, 0.021, -0.177], [0, 0.021, 0.167], 0.008, gold, 15);
      break;
    case 'essence':
      round(0, 0.079, 0, 0.074, 0.077, 0.074, dye ?? (/blood/.test(name) ? red : accent), 31);
      disc(0, 0.136, 0, 0.026, 0.081, iron, 31);
      disc(0, 0.216, 0, 0.036, 0.021, wood, 3);
      break;
    case 'heart':
      for (const s of sides) {
        round(0.041 * s, 0.119, 0, 0.056, 0.059, 0.054, red);
        line([0.041 * s, 0.119, 0], [0, 0.007, 0], 0.055, red, 0, 0);
      }
      break;
    case 'horn':
      line([-0.124, 0.058, 0], [0.018, 0.046, 0], 0.054, ivory, 0, 0.036);
      line([0.018, 0.046, 0], [0.136, 0.119, 0], 0.036, ivory, 0, 0);
      break;
    case 'coral':
      line([0, 0, 0], [0, 0.196, 0], 0.036, red, 4, 0.019);
      for (const s of sides) {
        line([0, 0.079, 0], [0.092 * s, 0.13, 0], 0.017, red);
        line([0.092 * s, 0.13, 0], [0.094 * s, 0.217, 0.037], 0.016, red, 4, 0.007);
      }
      break;
    case 'pool':
      disc(0, 0.002, 0, 0.179, 0.012, dye ?? red, 0, 0.099);
      if (near) disc(0.142, 0.006, 0.071, 0.044, 0.009, dye ?? red);
      break;
    case 'shell':
      for (let i = 0; i < 3; i++)
        round(0.059 * (i - 1), 0.059, 0, 0.086 - i * 0.015, 0.081 - i * 0.015, 0.077 - i * 0.014, ivory);
      break;
    case 'hand':
    case 'specimen': {
      const c = dye ?? (/bone/.test(name) ? ivory : 0x94554b);
      const limb = /arm|leg|tongue|hand/.test(name) || k === 'hand';
      round(0, 0.079, 0, limb ? 0.153 : 0.081, 0.074, 0.073, c, 15);
      if (limb && near)
        for (let i = -1; i <= 1; i++)
          line([0.116, 0.061, i * 0.023], [0.186, 0.042, i * 0.031], 0.016, c, 15, 0.008);
      break;
    }
  }
}
