// Palm-sized animal statuettes, curios and aquarium specimens. Unlike live
// actors these do not animate or request appearance records from the shard.
import {
  gold,
  dark,
  ivory,
  bronze,
  jade,
  ocean,
  iron,
  sides,
  stone,
  slate,
  red,
} from './diorama-collection-craft.js';

function fish(r) {
  const { name, id, dye, near, accent, tri, line, round } = r;
  const long = /barracuda|marlin/.test(name) || id === 0x3b00;
  const deep = /grouper/.test(name) || [15106, 15107, 15125].includes(id);
  const c =
    dye ??
    { 15104: 0xc55334, 15106: 0x5ca7a9, 15107: gold, 15108: ivory, 15111: ocean, 15125: iron }[id] ??
    (/salmon/.test(name) ? 0xbe7562 : /mahi/.test(name) ? jade : accent);
  const length = long ? 0.239 : 0.178;
  const h = deep ? 0.106 : long ? 0.046 : 0.069;
  round(0, h, 0, length, h, 0.062, c, 16);
  for (const s of sides) {
    tri([-length * 0.7, h, 0], [-length - 0.088, h + 0.083 * s, 0], [-length - 0.059, h, 0], c, 16);
    if (near) {
      round(length * 0.71, h + 0.018, s * 0.043, 0.014, 0.014, 0.009, dark);
      tri([0.04, h, s * 0.065], [-0.045, h * 0.4, s * 0.114], [-0.053, h, s * 0.058], ivory);
    }
  }
  tri([length * 0.32, h * 1.7, 0], [-length * 0.49, h * 2 + 0.04, 0], [-length * 0.5, h * 1.6, 0], c);
  if (name.includes('marlin')) line([0.154, h, 0], [0.38, h, 0], 0.017, slate, 0, 0);
  if (near && (deep || id === 15112 || id === 15114)) {
    for (let k = -1; k < 2; k++)
      line([k * 0.064, h * 1.9, 0], [k * 0.064 - 0.02, h * 1.01, 0.058], 0.009, id === 15112 ? dark : gold);
  } else if (near && id === 15113) {
    for (let k = -1; k < 2; k++) round(k * 0.064, h * 1.7, 0.025, 0.014, 0.013, 0.017, dark);
  }
}
function seaCreature(r, k) {
  const { round, line, near, disc, accent, tri } = r;
  if (k === 'frog') {
    round(0, 0.071, 0, 0.108, 0.073, 0.136, jade);
    for (const s of sides) {
      round(0.101 * s, 0.036, -0.02, 0.049, 0.043, 0.1, jade);
      round(0.059 * s, 0.129, 0.072, 0.032, 0.033, 0.036, gold);
      if (near) round(0.059 * s, 0.137, 0.103, 0.015, 0.013, 0.012, dark);
    }
  } else if (k === 'jelly') {
    round(0, 0.146, 0, 0.123, 0.082, 0.123, accent, 31);
    for (let i = 0; i < 6; i++)
      line(
        [0.081 * Math.cos(i), 0.141, 0.089 * Math.sin(i)],
        [0.124 * Math.cos(i + 0.7), 0.005, 0.112 * Math.sin(i + 0.7)],
        0.014,
        accent,
        31,
        0.004,
      );
  } else if (k === 'shrimp') {
    round(0.025, 0.038, 0, 0.099, 0.037, 0.036, red);
    line([-0.055, 0.035, 0], [-0.1, 0.089, 0], 0.032, red, 0, 0.018);
    tri([-0.094, 0.081, 0], [-0.168, 0.064, 0], [-0.124, 0.137, 0], red);
    if (near) for (const s of sides) line([0.101, 0.049, 0], [0.216, 0.084, 0.056 * s], 0.006, ivory, 0, 0);
  } else {
    disc(0, 0, 0, 0.096, 0.031, gold, 16);
    line([0, 0.021, 0], [-0.051, 0.292, 0], 0.014, bronze, 16, 0.049);
    round(-0.041, 0.19, 0, 0.063, 0.078, 0.047, accent);
    line([-0.051, 0.281, 0], [0.064, 0.255, 0], 0.045, accent, 0, 0.015);
    tri([-0.008, 0.151, 0], [-0.146, 0.23, 0], [-0.049, 0.239, 0], gold);
    if (near) r.ring(0.031, 0.076, 0, 0.043, 0.04, 0.012, bronze, 16, true);
  }
}
function wing(r, s, x, y, z, c) {
  const a = [x, y, z],
    b = [x + 0.207 * s, y + 0.181, z],
    d = [x + 0.259 * s, y + 0.11, z - 0.161],
    p = [x + 0.094 * s, y + 0.039, z - 0.168];
  r.tri(a, b, p, c, 15);
  r.tri(p, b, d, c, 15);
  if (r.near) {
    r.line(a, b, 0.012, gold, 16);
    r.line(b, d, 0.011, gold, 16, 0.003);
    for (let i = 1; i <= 3; i++) {
      const u = i * 0.25;
      const end = [p[0] + (d[0] - p[0]) * u, p[1] + (d[1] - p[1]) * u - 0.041, z - 0.201];
      r.line(b, end, 0.006, gold, 16, 0.003);
      r.tri(p, end, d, c, 15);
    }
  }
}
function quadruped(r, k, c) {
  const { name, near, line, tri, round, block, id } = r;
  const wolf = /wolf|hound|sidhe|tiger|kitsune/.test(name);
  const stout = /bear|boura|boar|beast|cow|chimera/.test(name);
  const long = /horse|skeletal mount|steed|kirin|llama|unicorn|charger|windrunner/.test(name) || id === 11676;
  const dragon = k === 'dragon',
    high = long || dragon;
  const hip = stout ? 0.161 : wolf ? 0.135 : high ? 0.187 : 0.12;
  const brow = hip + (high ? 0.156 : stout ? 0.061 : 0.082);
  const length = stout ? 0.128 : 0.147;
  const horn = /unicorn|kirin|dread horn/.test(name);
  round(0, hip, 0, stout ? 0.102 : 0.078, stout ? 0.096 : 0.074, length, c, 16);
  line([0, hip, 0.075], [0, brow, 0.128], 0.072, c, 16, 0.04);
  round(0, brow, 0.136, 0.056, 0.055, 0.061, c, 16);
  line([0, brow, 0.151], [0, brow - (long ? 0.048 : 0.012), 0.225], 0.041, c, 16, 0.025);
  line(
    [0, hip, -0.115],
    [0, dragon ? hip + 0.047 : 0.062, dragon ? -0.309 : -0.205],
    0.022,
    dragon ? c : dark,
    16,
    0.009,
  );
  if (horn) line([0, brow + 0.033, 0.155], [0, brow + 0.126, 0.206], 0.016, ivory, 16, 0);
  for (const s of sides) {
    for (const f of sides) {
      const x = (stout ? 0.059 : 0.044) * s,
        z = length * 0.64 * f;
      line([x, hip, z], [x, 0.028, z + 0.023 * s * f], stout ? 0.041 : 0.027, c, 16, 0.016);
      if (near) block(x, 0.024, z + 0.023 * s * f, 0.035, 0.021, 0.053, dark, 16);
    }
    if (dragon || /gryphon|pegasus|wing/.test(name)) wing(r, s, 0.045 * s, hip + 0.041, 0.029, c);
    if (/bear|rat/.test(name)) round(s * 0.045, brow + 0.039, 0.122, 0.022, 0.023, 0.019, c, 16);
    else if (stout || dragon)
      line([s * 0.035, brow + 0.022, 0.114], [s * 0.084, brow + 0.094, 0.09], 0.019, ivory, 16, 0);
    else
      tri(
        [s * 0.044, brow + 0.015, 0.141],
        [s * 0.052, brow + 0.093, 0.098],
        [s * 0.014, brow + 0.035, 0.082],
        c,
        16,
      );
    if (near) {
      round(s * 0.044, brow + 0.014, 0.163, 0.01, 0.009, 0.009, dark);
      if (long && s === 1) {
        line([0, hip + 0.047, 0.028], [0, brow + 0.033, 0.089], 0.026, dark, 16, 0.018);
        line([0, hip + 0.018, -0.115], [0, 0.044, -0.223], 0.032, dark, 16, 0.013);
      }
      if (name.includes('cow')) block(0.057 * s, hip - 0.005, 0, 0.038, 0.052, 0.049, ivory);
    }
  }
}
function figure(r, k, c) {
  const { line, round, taper, block, near, name } = r;
  const bust = k === 'bust';
  const base = bust ? 0.069 : 0.135;
  const head = bust ? 0.246 : 0.321;
  const horn = /minotaur|gargoyle|reaper/.test(name);
  if (!bust) for (const s of sides) line([0.04 * s, 0.033, 0], [0.031 * s, 0.17, 0], 0.021, c, 16, 0.032);
  else block(0, 0.032, 0, 0.092, 0.057, 0.091, c, 16);
  taper(0, base, 0, 0.062, 0.047, 0.093, 0.052, head - base - 0.061, c, 16, 6);
  round(0, head, 0, bust ? 0.074 : 0.051, bust ? 0.082 : 0.057, bust ? 0.067 : 0.053, c, 16);
  for (const s of sides) {
    if (!bust) line([0.073 * s, 0.241, 0], [s * 0.096, 0.16, 0.054], 0.031, c, 16, 0.019);
    if (horn) line([s * 0.036, head + 0.023, 0], [s * 0.103, head + 0.079, 0], 0.021, ivory, 16, 0);
    if (near) round(s * 0.023, head + 0.016, bust ? 0.061 : 0.048, 0.009, 0.008, 0.007, slate);
  }
  if (near) taper(0, head - 0.099, 0, 0.091, 0.059, 0.046, 0.048, 0.042, gold, 16, 7);
}
function bug(r, c) {
  const { name, round, line, near, id } = r;
  const crab = /crab/.test(name) || id === 15100;
  const spider = /spider|scorpion/.test(name);
  const beetle = name.includes('beetle');
  round(0, 0.112, -0.03, spider ? 0.069 : 0.095, crab ? 0.043 : 0.082, 0.12, beetle ? jade : c, 16);
  if (near && beetle) {
    line([0, 0.164, -0.109], [0, 0.197, -0.037], 0.006, gold, 16);
    line([0, 0.197, -0.037], [0, 0.179, 0.033], 0.006, gold, 16);
  }
  if (name.includes('scorpion')) {
    line([0, 0.11, -0.1], [0, 0.261, -0.16], 0.028, c, 16, 0.019);
    line([0, 0.261, -0.16], [0, 0.301, -0.066], 0.021, c, 16, 0.014);
    line([0, 0.301, -0.066], [0, 0.247, -0.008], 0.013, gold, 16, 0);
  }
  round(0, 0.105, 0.088, 0.061, 0.052, 0.063, c, 16);
  const count = spider ? 4 : 3;
  for (const s of sides) {
    for (let i = 0; i < count; i++) {
      const d = (i - (count - 1) * 0.5) * 0.064;
      const apex = [0.144 * s, spider ? 0.176 : 0.141, d];
      if (near) line([0.051 * s, 0.093, d * 0.8], apex, 0.018, c, 16);
      line(near ? apex : [0.051 * s, 0.093, d * 0.8], [0.191 * s, 0.032, d * 1.49], 0.012, bronze, 16, 0.005);
    }
    if (crab) {
      line([s * 0.05, 0.104, 0.09], [s * 0.136, 0.114, 0.153], 0.019, c, 16);
      round(s * 0.136, 0.128, 0.179, 0.046, 0.039, 0.069, c, 16);
    } else if (near)
      line([s * 0.027, 0.129, 0.112], [s * 0.071, spider ? 0.089 : 0.199, 0.196], 0.007, gold, 16, 0.002);
  }
}
function bird(r, c) {
  const { round, line, near, name } = r;
  const tall = /crane|ostard/.test(name);
  const y = tall ? 0.189 : 0.128;
  round(0, y, 0, 0.078, 0.071, 0.11, c, 16);
  line([0, y, 0.031], [0, y + (tall ? 0.162 : 0.091), 0.091], 0.042, c, 16, 0.027);
  const h = y + (tall ? 0.162 : 0.091);
  round(0, h, 0.094, 0.045, 0.045, 0.045, c, 16);
  line([0, h, 0.121], [0, h - 0.006, tall ? 0.239 : 0.17], 0.016, gold, 16, 0);
  for (const s of sides) {
    line([0.032 * s, y, -0.021], [0.033 * s, 0.028, 0.007], 0.012, gold, 16);
    if (near || name.includes('gryphon')) wing(r, s, 0.039 * s, y, 0.006, c);
  }
}
function spirit(r, k, c) {
  const { round, line, near } = r;
  const snake = k === 'snake';
  let prev = [0, 0.03, 0];
  const count = near ? 10 : 4;
  for (let i = 0; i < count; i++) {
    const u = (i + 1) / count,
      h = u * 0.247;
    const next = [Math.sin(u * 6.28) * 0.081, 0.059 + h, Math.cos(u * 6.28) * 0.054];
    line(prev, next, snake ? 0.034 : 0.061, c, 16, snake ? 0.026 : 0.048);
    prev = next;
  }
  round(prev[0], prev[1], prev[2], 0.062, 0.044, 0.069, c, 16);
}
export function drawKeepsake(r, k) {
  if (k === 'fish') {
    fish(r);
    return;
  }
  if (k === 'frog' || k === 'jelly' || k === 'shrimp' || k === 'seahorse') {
    seaCreature(r, k);
    return;
  }
  const { dye, name, near } = r;
  const c =
    dye ??
    (/silver|skeletal|snow|unicorn|polar/.test(name)
      ? ivory
      : /fire|dragon|crab/.test(name)
        ? red
        : /slime|snake|beetle/.test(name)
          ? jade
          : /stone|golem/.test(name)
            ? stone
            : /wolf/.test(name)
              ? iron
              : /wisp|spectre/.test(name)
                ? ocean
                : bronze);
  r.disc(0, 0, 0, 0.227, 0.028, slate, 4, 0.238);
  if (near) r.disc(0, 0.025, 0, 0.219, 0.009, gold, 16, 0.231);
  if (k === 'quad' || k === 'dragon') quadruped(r, k, c);
  else if (k === 'bird') bird(r, c);
  else if (k === 'figure' || k === 'bust') figure(r, k, c);
  else if (k === 'bug') bug(r, c);
  else spirit(r, k, c);
}
