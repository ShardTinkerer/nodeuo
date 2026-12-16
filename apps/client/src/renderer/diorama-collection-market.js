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
  paper,
  sides,
} from './diorama-collection-craft.js';

function leaves(r, x, y, z, w, c) {
  const count = r.near ? 5 : 3;
  for (let i = 0; i < count; i++) {
    const a = (6.283 * i) / count,
      dx = Math.sin(a) * w,
      dz = Math.cos(a) * w;
    r.tri([x, y, z], [x + dx, y + w * 0.65, z + dz], [x + dz * 0.46, y + w * 0.29, z - dx * 0.46], c, 15);
  }
}
function fruit(r, k) {
  const { id, near, name, round, line, disc, accent, dye } = r;
  const bowl = name.includes('bowl'),
    berry = k === 'berries';
  const cluster = berry || name.includes('limes') || bowl;
  if (bowl) r.taper(0, 0, 0, 0.139, 0.139, 0.212, 0.212, 0.101, stone, 4, 8);
  const c =
    dye ??
    (berry
      ? 0x674661
      : /lime|melon/.test(name)
        ? jade
        : /coconut|dates/.test(name)
          ? wood
          : /plum/.test(name)
            ? 0x683967
            : red);
  const count = near && cluster ? (berry ? 8 : 4) : 1,
    size = count === 1 ? 0.086 : berry ? 0.033 : 0.064;
  const y = bowl ? 0.102 : 0;
  for (let i = 0; i < count; i++) {
    const x = i ? size * 1.27 * Math.cos(i * 2.41) : 0,
      z = i ? size * 1.27 * Math.sin(i * 2.41) : 0;
    round(
      x,
      y + size + (i === 0 && count > 1 ? size * 0.72 : 0),
      z,
      size,
      size,
      size,
      bowl && i % 2 === 1 ? accent : c,
    );
  }
  if (near) {
    const h = y + size * (cluster ? 2.45 : 1.75);
    if (id !== 0x9d0) line([0, h, 0], [0.019, h + 0.059, 0], 0.007, dark, 3);
    leaves(r, 0, h + 0.026, 0, 0.055, jade);
  }
  if (bowl && near) disc(0, 0.098, 0, 0.216, 0.009, gold, 16);
}
function flora(r, k) {
  const { near, round, line, disc, accent, name, dye } = r;
  if (k === 'mushroom') {
    line([0, 0, 0], [0.01, 0.137, 0], 0.032, ivory, 0, 0.019);
    round(
      0.012,
      0.139,
      0,
      0.122,
      0.063,
      0.116,
      dye ?? (name.includes('luminescent') ? ocean : red),
      name.includes('luminescent') ? 18 : 0,
    );
    if (near) for (const s of sides) disc(s * 0.061, 0.183, 0.017, 0.017, 0.005, ivory);
  } else if (k === 'root' || k === 'seed') {
    const c = dye ?? (k === 'root' ? paper : gold);
    round(0, 0.056, 0, 0.077, 0.054, 0.062, c);
    if (k === 'root')
      for (const s of sides) line([s * 0.041, 0.053, 0], [s * 0.133, 0.01, 0.042 * s], 0.037, c, 0, 0.007);
    leaves(r, 0, 0.074, 0, 0.072, jade);
  } else {
    const rose = k === 'rose';
    const vase = rose && (name.includes('vase') || r.id === 0xeb0);
    if (vase) pottery(r, 'vase');
    const base = vase ? 0.243 : 0;
    for (const s of rose ? [1] : sides) {
      const h = base + (rose ? 0.264 : 0.123),
        x = rose ? 0.024 : s * 0.058;
      line([0, base, 0], [x, h, 0], 0.011, jade, 15, 0.006);
      leaves(r, x * 0.43, base + (h - base) * 0.4, 0, 0.116, jade);
      if (rose || /poinsettia|glory|mistletoe/.test(name)) {
        round(x, h, 0, 0.042, 0.049, 0.044, red, 15);
        if (near) leaves(r, x, h, 0, 0.062, rose ? red : accent);
      } else leaves(r, x, h, 0, 0.087, accent);
    }
  }
}
function pottery(r, k) {
  const { taper, near, disc, ring, n, dye, name } = r;
  const mug = k === 'mug',
    cauldron = k === 'kettle';
  const w = cauldron ? 0.189 : mug ? 0.08 : 0.123;
  const c =
    dye ?? (cauldron ? slate : mug ? paper : k === 'jug' ? wood : /copper/.test(name) ? 0xb16a45 : ocean);
  const m = cauldron ? 16 : 4;
  const h = mug ? 0.152 : cauldron ? 0.217 : 0.296;
  const neck = mug || cauldron ? w * 0.9 : w * 0.43;
  taper(0, 0, 0, w * 0.69, w * 0.69, w, w, h * 0.48, c, m, n);
  taper(0, h * 0.48, 0, w, w, neck, neck, h * 0.52, c, m, n);
  disc(0, h - 0.006, 0, neck * 1.081, 0.018, gold, 16);
  if (!near) return;
  disc(0, h + 0.013, 0, neck * 0.87, 0.003, /milk|nog/.test(name) ? ivory : /tea/.test(name) ? jade : dark);
  if (k === 'mug' || k === 'jug') ring(w * 0.9, h * 0.53, 0, w * 0.57, h * 0.29, 0.011, c, m, true);
  if (k === 'kettle' && name.includes('tea')) {
    r.line([w * 0.75, h * 0.57, 0], [w * 1.52, h * 1.26, 0], 0.035, ivory, 4, 0.013);
    disc(0, h + 0.016, 0, neck, 0.032, ivory, 4);
    for (const s of sides) disc(s * 0.127, 0, 0.219, 0.049, 0.077, ivory, 4);
  }
  if (cauldron) ring(0, h * 0.95, 0, w * 0.989, h * 0.79, 0.011, iron, 16, true);
  if (k === 'vase') disc(0, h * 0.352, 0, w * 0.97, 0.035, gold, 16);
}
function plate(r, k) {
  const { disc, name, taper, n, near, dye, line, round } = r;
  const pan = k === 'pan',
    pie = k === 'pie';
  const c = dye ?? (pan ? slate : pie ? wood : ivory);
  const w = pie ? 0.204 : 0.19;
  taper(0, 0, 0, w * 0.846, w * 0.846, w, w, 0.044, c, pan ? 16 : 4, n);
  if (pan) line([0.159, 0.027, 0], [0.412, 0.067, 0], 0.019, dark, 3, 0.026);
  if (pie) {
    round(0, 0.054, 0, 0.188, 0.048, 0.188, /pizza/.test(name) ? gold : paper);
    if (near)
      for (let i = -1; i <= 1; i++) {
        if (name.includes('pizza')) disc(0.091 * i, 0.092, 0, 0.037, 0.006, red);
        else line([i * 0.048 - 0.01, 0.095, -0.047], [i * 0.048 + 0.01, 0.095, 0.047], 0.006, wood);
      }
  } else if (near || name.includes('miso')) {
    disc(
      0,
      0.043,
      0,
      0.152,
      0.004,
      pan ? dark : /wasabi/.test(name) ? jade : /miso/.test(name) ? wood : stone,
      pan ? 16 : 4,
    );
    if (near) r.ring(0, 0.045, 0, 0.181, 0.181, 0.005, pan ? iron : gold, 16);
  }
}
function meat(r, k) {
  const { near, name, round, block, line } = r;
  const f = /raw|skinned|plucked/.test(name);
  const c = f ? 0xb97665 : 0xad592e;
  if (k === 'bacon') {
    block(0, 0, 0, 0.24, 0.064, 0.149, c);
    if (near) for (let i = -1; i <= 1; i++) block(0, 0.064, i * 0.046, 0.231, 0.009, 0.019, ivory);
  } else if (k === 'drumstick') {
    round(-0.059, 0.063, 0, 0.094, 0.069, 0.083, c);
    line([0, 0.058, 0], [0.143, 0.029, 0], 0.041, ivory, 0, 0.017);
    if (near) round(0.141, 0.029, 0, 0.024, 0.029, 0.035, ivory);
  } else if (k === 'sushi' || name.includes('hotdog')) {
    block(0, 0.004, 0, 0.411, 0.022, 0.214, wood, 3);
    for (const s of [-1, 0, 1]) {
      round(s * 0.116, 0.05, 0, 0.047, 0.03, 0.072, ivory);
      if (near) round(s * 0.116, 0.078, 0, 0.042, 0.023, 0.084, c);
    }
  } else {
    round(0, 0.102, 0, 0.191, 0.107, 0.116, c);
    for (const s of sides) {
      round(0.043, 0.061, 0.109 * s, 0.083, 0.05, 0.046, c);
      if (near) line([0.096, 0.074, 0.11 * s], [0.159, 0.088, 0.12 * s], 0.022, ivory, 0, 0.012);
    }
  }
}
export function drawMarket(r, k) {
  const { disc, near, line, round, block, taper, ring, accent, dye, name } = r;
  switch (k) {
    case 'fruit':
    case 'berries':
      fruit(r, k);
      break;
    case 'banana':
      for (let j = 0; j < (near && name === 'bananas' ? 3 : 1); j++) {
        const z = j * 0.051;
        line([-0.104, 0.076, z], [0.021, 0.021, z], 0.019, gold, 0, 0.037);
        line([0.021, 0.021, z], [0.123, 0.097, z], 0.037, gold, 0, 0.008);
      }
      break;
    case 'rose':
    case 'seed':
    case 'herbs':
    case 'root':
    case 'mushroom':
      flora(r, k);
      break;
    case 'vase':
    case 'kettle':
    case 'mug':
    case 'jug':
      pottery(r, k);
      break;
    case 'pie':
    case 'pan':
    case 'plate':
      plate(r, k);
      break;
    case 'eggs':
      if (name.includes('fried')) {
        disc(0, 0, 0, 0.109, 0.013, ivory, 0, 0.083);
        round(0, 0.018, 0, 0.05, 0.032, 0.05, gold);
      } else {
        const nest = /nest|eggs$/.test(name);
        if (nest) disc(0, 0, 0, 0.147, 0.05, wood);
        for (const s of nest && near ? sides : [0]) {
          const x = s * 0.059;
          taper(x, nest ? 0.04 : 0, 0, 0.03, 0.03, 0.052, 0.052, 0.053, paper, 0, 7);
          taper(
            x,
            nest ? 0.093 : 0.053,
            0,
            0.052,
            0.052,
            0.02,
            0.02,
            0.081,
            /dragon/.test(name) ? jade : ivory,
            0,
            7,
          );
        }
      }
      break;
    case 'bacon':
    case 'roast':
    case 'sushi':
    case 'drumstick':
      meat(r, k);
      break;
    case 'bag':
    case 'sac': {
      const w = k === 'sac' ? 0.078 : 0.153;
      const c = dye ?? (k === 'sac' ? jade : paper);
      if (name.includes('crate')) {
        block(0, 0, 0, 0.39, 0.273, 0.32, wood, 3);
        if (near) for (const s of sides) block(0.156 * s, 0, 0, 0.022, 0.28, 0.334, dark, 3);
      } else {
        round(0, w, 0, w, w, w * 0.89, c, 15);
        taper(0, w * 1.76, 0, w * 0.34, w * 0.34, w * 0.62, w * 0.62, w * 0.562, c, 15, 6);
        if (near) ring(0, w * 1.91, 0, w * 0.41, w * 0.41, 0.011, dark, 3);
      }
      break;
    }
    case 'loaf':
      round(0, 0.063, 0, 0.197, 0.068, 0.084, /dough/.test(name) ? ivory : gold);
      if (near)
        for (let j = -1; j < 2; j++)
          line([j * 0.078 - 0.028, 0.112, -0.04], [j * 0.078 + 0.028, 0.112, 0.04], 0.009, wood);
      break;
    case 'setting':
      line([0, 0.013, -0.179], [0, 0.013, 0.081], 0.012, iron, 16, 0.008);
      if (name === 'fork')
        for (const s of [-1, 0, 1])
          line([0, 0.013, 0.061], [s * 0.023, 0.017, 0.168], 0.008, iron, 16, 0.003);
      else round(0, 0.018, 0.114, 0.041, 0.016, 0.063, iron, 16);
      break;
    case 'vials':
      if (!name.includes('vial%')) block(0, 0.009, 0, 0.311, 0.063, 0.11, wood, 3);
      for (const s of !near || name.includes('vial%') ? [0] : [-1, 0, 1]) {
        const x = s * 0.092,
          y = name.includes('vial%') ? 0 : 0.062;
        disc(x, y, 0, 0.034, 0.101, name.includes('full') ? accent : 0xb1cdcf, 31);
        disc(x, y + 0.101, 0, 0.017, 0.045, 0xacc7cb, 31);
        if (near) disc(x, y + 0.145, 0, 0.022, 0.013, wood, 3);
      }
      break;
    case 'burger':
      disc(0, 0.004, 0, 0.134, 0.041, gold);
      disc(0, 0.044, 0, 0.142, 0.036, dark);
      if (near) {
        block(0, 0.081, 0, 0.247, 0.017, 0.246, 0xe9a332);
        disc(0.019, 0.098, 0, 0.127, 0.019, red);
      }
      round(0, near ? 0.129 : 0.101, 0, 0.139, 0.062, 0.139, gold, 15);
      if (near) for (const s of sides) round(0.059 * s, 0.184, 0, 0.015, 0.006, 0.009, ivory);
      break;
    case 'wafer':
      disc(0, 0, 0, 0.094, 0.025, gold);
      if (near)
        for (let i = 0; i < 5; i++)
          disc(0.052 * Math.cos(i * 2.4), 0.024, 0.052 * Math.sin(i * 2.4), 0.011, 0.011, dark);
      break;
    case 'sweet':
      round(0, 0.04, 0, 0.077, 0.042, 0.044, accent);
      if (near)
        for (const s of sides) line([0.067 * s, 0.041, 0], [0.12 * s, 0.041, 0], 0.012, accent, 0, 0.043);
      break;
    case 'cane':
      line([0, 0.014, -0.132], [0, 0.014, 0.113], 0.019, ivory);
      if (near)
        for (let i = 0; i < 4; i++)
          line([0, 0.014, i * 0.056 - 0.109], [0, 0.014, i * 0.056 - 0.078], 0.02, red);
      if (name.includes('lollipop')) round(0, 0.028, 0.131, 0.066, 0.028, 0.066, red);
      else {
        line([0, 0.014, 0.113], [0.059, 0.014, 0.166], 0.018, red);
        line([0.059, 0.014, 0.166], [0.11, 0.014, 0.115], 0.018, ivory);
      }
      break;
  }
}
