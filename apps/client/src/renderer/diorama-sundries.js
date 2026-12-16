import { rig, tint } from './diorama-craft.js';
import { drawExhibit } from './diorama-exhibits.js';
import { drawDistrict } from './diorama-district.js';
import { drawKnownDrop } from './diorama-collection.js';

const oak = 0x875838,
  dark = 0x492c21,
  leather = 0x8c4c2b,
  gold = 0xc9994e,
  brass = 0x986837;
const iron = 0x4d4646,
  ink = 0x282628,
  silver = 0x959694,
  paper = 0xe6cf9e,
  ivory = 0xe4dec1,
  indigo = 0x345060;
const east = Math.PI / 2,
  sides = [-1, 1];
const ground =
  /^(?:garbage|pile of garbage|debris|refuse|wood curls|spilled flour|dirt(?: patch)?|mud|muck|horse dung|footprints|stain|loose grain|shells?|twigs|kindling|dead wood|logs|board%s)$/;
const fabrics =
  /^(?:bolt.* of cloth|folded (?:cloth|sheet|blanket)|cloth|cut cloth|(?:bloody|clean) bandage.*|bandage.*|fur%s%|cut up leather|pil.* of hides|leather|hides|raw cotton|bale.* of cotton|pile.* of wool|flax bundle.*|hay sheave|wheat shea.*|straw pillow|yarn|spool.* of thread)$/;
const documents =
  /^(?:map|rolled map|deed|blank scroll.*|sheet of paper|paper|pen and ink|cards|parchment|spyglass|sextant|sextant parts|globe|clock|broken clock|clock frame.*|clock parts)$/;
const tools =
  /^(?:barber scissors|scissors|sewing kit|(?:empty )?tool kit|tinker's tools|dovetail saw|saw|dyes|gears|springs|hinge.*|axle.*|flour sifter|shovel|sewing needles?)$/;
const pottery =
  /^(?:large vase|vase|urn|kettle|vat|dyeing tub|wash basin|empty tub|bucket|bucket of water|open sack of flour|beehive)$/;

function scatter({ taper, link, oval }, o, near) {
  const { name, id } = o;
  if (/footprints/.test(name)) {
    for (const s of sides) oval(s * 0.105, 0.015, s * 0.163, 0.054, 0.014, 0.132, 0x443329, 21, 5);
    return;
  }
  if (/logs|wood|twigs|kindling|board/.test(name)) {
    const thin = /twigs|kindling|curls/.test(name);
    const r = thin ? 0.015 : 0.057;
    for (let i = 0; i < (near ? 4 : 2); i++) {
      const dz = (i - 1) * r * 1.41;
      const jitter = Math.sin(i * 8 + id) * 0.146;
      link(
        [-0.317, r + i * r * 0.13, dz],
        [0.29, r + i * r * 0.37, dz + jitter],
        r,
        r * 0.83,
        i % 2 ? oak : 0xa87849,
        thin ? 3 : 20,
        5,
      );
    }
    return;
  }
  const stain = /mud|muck|stain|dirt|flour|grain|dung/.test(name);
  const c =
    o.color ??
    (name === 'spilled flour'
      ? paper
      : name === 'loose grain'
        ? gold
        : name === 'stain'
          ? 0x74463d
          : 0x62462f);
  const count = near ? (name === 'shell' ? 1 : 6) : 2;
  for (let i = 0; i < count; i++) {
    const a = 2.4 * i + id,
      r = i ? 0.093 + 0.029 * i : 0;
    const x = r * Math.cos(a),
      z = r * Math.sin(a);
    const h = stain ? 0.016 + i * 0.0008 : 0.064 + 0.038 * Math.cos(a * 11);
    const w = stain ? 0.207 : name.startsWith('shell') ? 0.055 : 0.097;
    const color = stain
      ? tint(c, 0.87 + 0.13 * Math.sin(a))
      : name.startsWith('shell')
        ? ivory
        : [0x857867, 0x6a6048, 0x68594b, 0x836043, 0xab9d80][(id + i) % 5];
    taper(x, 0.002, z, w, w * 0.81, w * 0.63, w * 0.52, h, color, 21, 5, 0.018, 0.02);
  }
  if (!stain && near && !name.startsWith('shell')) {
    for (const s of sides)
      link([-0.24, 0.038, s * 0.127], [0.193, 0.104, -s * 0.039], 0.036, 0.022, s > 0 ? oak : silver, 3, 4);
  }
}

function rug({ quad }, o, near) {
  const id = o.id;
  const c = o.color ?? (o.name === 'grass mat' ? 0xb29c56 : o.name === 'tatami mat' ? 0xc5ac71 : 0x613231);
  const strip = (x, z, w, d, y, col) =>
    quad([x - w, y, z - d], [x - w, y, z + d], [x + w, y, z + d], [x + w, y, z - d], col, 15);
  strip(0, 0, 0.5, 0.5, 0.021, c);
  if (!near) return;
  if (o.name !== 'rug east') {
    for (let i = 0; i < 5; i++) strip(0, -0.4 + i * 0.2, 0.499, 0.017, 0.024, tint(c, 0.749));
    for (const s of sides) strip(s * 0.467, 0, 0.03, 0.5, 0.025, dark);
    return;
  }
  // The ten east-facing rug pieces include four corner tiles.
  const west = id === 0xaad || id === 0xaae || id === 0xab1,
    right = id === 0xaab || id === 0xaaf || id === 0xab0;
  const north = id === 0xaaa || id === 0xaae || id === 0xaaf,
    south = id === 0xaac || id === 0xab1 || id === 0xab0;
  for (const [d, w, col] of [
    [0.391, 0.079, indigo],
    [0.471, 0.012, gold],
    [0.295, 0.012, gold],
  ]) {
    if (west || right) strip(west ? -d : d, 0, w, 0.5, 0.024, col);
    if (north || south) strip(0, north ? -d : d, 0.5, w, 0.025, col);
  }
  for (const [r, h, col] of [
    [0.268, 0.026, gold],
    [0.228, 0.027, indigo],
    [0.107, 0.028, gold],
  ]) {
    quad([-r, h, 0], [0, h, r], [r, h, 0], [0, h, -r], col, 15);
  }
}

function bundle({ block, taper, link, oval }, o, near) {
  const { name, id } = o;
  const skin = /fur|hide|leather/.test(name),
    band = name.includes('bandage');
  const fiber = /wool|cotton|flax|hay|wheat|straw/.test(name);
  const c =
    o.color ??
    (band
      ? ivory
      : skin
        ? leather
        : fiber
          ? /wool|cotton/.test(name)
            ? ivory
            : 0xb89952
          : [0x436066, 0x974944, 0x665171, 0x838356][id % 4]);
  if (fiber) {
    oval(0, 0.122, 0, 0.267, 0.131, 0.176, c, 15, near ? 8 : 5);
    if (near) block(0, 0.04, 0, 0.051, 0.205, 0.317, 0x926138, 17);
  } else if (name.startsWith('bolt') || band || /spool|yarn/.test(name)) {
    const w = band ? 0.127 : 0.358;
    link([-w, 0.099, 0], [w, 0.099, 0], 0.094, 0.094, c, 15, near ? 10 : 6);
    for (const s of sides) {
      // Roll ends close the hollow link. A second stop forms the binding.
      link([s * w, 0.099, 0], [s * (w + 0.003), 0.099, 0], 0.094, 0, tint(c, 0.85), 15, 8);
      if (near)
        link(
          [s * w * 0.538, 0.099, 0],
          [s * w * 0.638, 0.099, 0],
          0.098,
          0.098,
          band ? 0xbca77a : gold,
          17,
          8,
        );
    }
    if (band && name.startsWith('bloody')) block(0, 0.187, 0.014, 0.071, 0.016, 0.06, 0x903d35, 15);
  } else {
    for (let i = 0; i < (near ? 3 : 1); i++)
      taper(
        i * 0.012,
        i * 0.039,
        0,
        0.211,
        0.148,
        0.198,
        0.136,
        0.041,
        tint(c, 1 - i * 0.11),
        skin ? 17 : 15,
        skin ? 7 : 4,
      );
  }
}

function tannery({ block, link, quad }, o, near) {
  const c = o.color ?? 0xb98354;
  for (const s of sides) {
    block(s * 0.413, 0, 0, 0.065, 1.535, 0.076, oak, 3);
    block(s * 0.413, 0, 0, 0.078, 0.068, 0.62, dark, 3);
    if (near)
      for (const y of [0.381, 0.731, 1.159])
        link([s * 0.418, y, 0], [s * 0.221, y + 0.046, 0], 0.009, 0.008, paper, 15, 4);
  }
  block(0, 1.382, 0, 0.959, 0.092, 0.081, oak, 3);
  block(0, 0.213, 0, 0.959, 0.067, 0.081, oak, 3);
  quad([-0.337, 0.305, 0], [0.337, 0.305, 0], [0.226, 0.819, 0], [-0.226, 0.819, 0], c, 17);
  quad([-0.226, 0.819, 0], [0.226, 0.819, 0], [0.329, 1.354, 0], [-0.329, 1.354, 0], tint(c, 0.95), 17);
}

// Cartographers' instruments use the same local east-facing barrel,
// whether laid on a desk or raised on the observatory's fork.
function scope({ link }, near, observatory) {
  const p = (u) => [u, 0.093 + (observatory ? u * 0.68 : 0), 0];
  const n = near ? 10 : 6;
  link(p(-0.404), p(0.044), 0.048, 0.066, brass, 16, n);
  link(p(-0.063), p(-0.056), 0.057, 0.079, dark, 17, n);
  link(p(-0.056), p(0.341), 0.079, 0.103, gold, 16, n);
  link(p(0.319), p(0.324), 0.101, 0.115, dark, 17, n);
  link(p(0.324), p(0.369), 0.115, 0.115, dark, 17, n);
  link(p(0.369), p(0.373), 0.113, 0, 0x538ca1, 31, n);
  link(p(-0.397), p(-0.414), 0.057, 0, ink, 16, n);
  if (!near) return;
  for (const s of [-0.333, -0.222, -0.112, 0.092, 0.225]) {
    const radius = s < 0 ? 0.051 + (s + 0.404) * 0.04 : 0.082 + (s + 0.056) * 0.06;
    link(p(s), p(s + 0.017), radius, radius, ink, 16, n);
  }
  link(p(0.372), p(0.375), 0.056, 0, 0x8bc4ce, 31, n);
}

function observatory(g, o, near) {
  const { x, y, z, id } = o;
  // Trammel at 4708,1116. Sixty-four slices make up ONE telescope.
  // Leave navigation to the individual tiledata entries. The paving
  // remains independently selectable if the shard gives it a serial.
  g.box(x, y + 0.008, z, 0.998, 0.022, 0.998, 0x6a665f, 1, 4);
  if (id !== 0x148b) return;
  const { taper, link, block } = rig(g, x, y, z, -Math.PI / 4);
  const n = near ? 16 : 9;
  for (const [h, r, t, c] of [
    [0.031, 2.073, 1.947, 0x766e66],
    [0.205, 1.884, 1.763, 0x887d73],
    [0.379, 1.676, 1.591, 0xa59980],
  ])
    taper(0, h, 0, r, r, t, t, 0.177, c, 4, n);
  taper(0, 0.554, 0, 0.883, 0.883, 0.652, 0.652, 1.493, 0x6e6053, 4, 8);
  taper(0, 2.038, 0, 0.736, 0.736, 0.862, 0.862, 0.213, gold, 16, 8);
  for (const s of sides) {
    block(0, 2.232, 0.721 * s, 0.283, 1.161, 0.161, dark, 3);
    link([0, 2.224, 0.801 * s], [0, 3.407, 0.801 * s], 0.074, 0.064, brass, 16, 7);
    link([0, 3.294, 0.112 * s], [0, 3.294, 1.013 * s], 0.181, 0.181, brass, 16, 9);
    link([0, 3.294, 1.013 * s], [0, 3.294, 1.053 * s], 0.154, 0, gold, 16, 9);
  }
  if (near)
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8,
        dx = Math.sin(a),
        dz = Math.cos(a);
      link([1.13 * dx, 0.562, 1.13 * dz], [1.49 * dx, 0.562, 1.49 * dz], 0.066, 0, gold, 16, 4);
    }
  scope(rig(g, x, y + 2.661, z, -Math.PI / 4, 6.8), near, true);
}

function writing({ block, taper, quad, link, oval }, o, near) {
  const { name } = o;
  if (name === 'pen and ink') {
    taper(-0.091, 0.001, 0, 0.084, 0.084, 0.067, 0.067, 0.126, ink, 16, 6);
    taper(-0.091, 0.122, 0, 0.042, 0.042, 0.049, 0.049, 0.048, brass, 16, 6);
    link([-0.091, 0.148, 0], [0.166, 0.546, 0.034], 0.008, 0.016, gold, 16, 5);
    quad(
      [-0.014, 0.261, 0.008],
      [-0.008, 0.394, 0.021],
      [0.205, 0.59, 0.041],
      [0.137, 0.403, 0.024],
      ivory,
      15,
    );
  } else if (name === 'rolled map' || name.includes('scroll')) {
    for (const s of sides) {
      link([0.07 * s, 0.051, -0.219], [0.07 * s, 0.051, 0.219], 0.051, 0.051, paper, 15, 7);
      link([0.07 * s, 0.051, -0.03], [0.07 * s, 0.051, 0.03], 0.058, 0.058, leather, 17, 7);
    }
    block(0, 0.008, 0, 0.112, 0.02, 0.387, paper, 15);
  } else if (name === 'globe') {
    taper(0, 0, 0, 0.194, 0.194, 0.063, 0.063, 0.129, oak, 3, 7);
    oval(0, 0.357, 0, 0.223, 0.227, 0.223, indigo, 16, near ? 10 : 6);
    if (near) {
      for (const s of sides)
        oval(0.067 * s, 0.349 + s * 0.043, 0.163 * s, 0.102, 0.107, 0.041, 0x8d9956, 15, 7);
      link([-0.127, 0.086, 0], [0.131, 0.626, 0], 0.021, 0.021, gold, 16, 5);
      taper(0, 0.337, 0, 0.231, 0.231, 0.231, 0.231, 0.026, gold, 16, 10, 0, 0, 0);
    }
  } else if (/clock/.test(name)) {
    block(0, 0, 0, 0.414, 0.329, 0.173, oak, 3);
    block(0, 0.328, 0, 0.449, 0.037, 0.199, brass, 16);
    if (name.includes('frame')) return;
    link([0, 0.175, 0.094], [0, 0.175, 0.103], 0.143, 0, ivory, 15, 12);
    if (near) {
      for (const [x, y] of [
        [0.032, 0.294],
        [-0.068, 0.143],
      ])
        link([0, 0.175, 0.109], [x, y, 0.109], 0.012, 0.009, ink, 16, 4);
      block(0, 0, 0.091, 0.143, 0.025, 0.02, brass, 16);
    }
  } else if (name.startsWith('sextant')) {
    link([-0.134, 0.041, -0.137], [0.193, 0.041, -0.09], 0.019, 0.016, brass, 16);
    link([-0.134, 0.041, -0.137], [-0.031, 0.041, 0.19], 0.021, 0.019, gold, 16);
    link([-0.031, 0.041, 0.19], [0.193, 0.041, -0.09], 0.027, 0.023, brass, 16);
    link([-0.134, 0.061, -0.137], [0.106, 0.061, 0.116], 0.013, 0.018, silver, 16);
  } else if (name === 'cards') {
    for (let i = 0; i < 3; i++) {
      block(i * 0.047, 0.003 + i * 0.012, i * 0.039, 0.139, 0.014, 0.194, ivory, 15);
      block(
        i * 0.047 - 0.036,
        0.018 + i * 0.012,
        i * 0.039 - 0.062,
        0.026,
        0.004,
        0.024,
        i === 1 ? ink : 0xb0342e,
        15,
      );
    }
  } else {
    block(0, 0, 0, 0.465, 0.014, 0.414, paper, 15);
    if (!near) return;
    if (name === 'map') {
      taper(-0.053, 0.014, -0.012, 0.135, 0.141, 0.129, 0.125, 0.003, 0x788249, 15, 6);
      taper(0.136, 0.014, 0.056, 0.073, 0.082, 0.069, 0.081, 0.003, 0x998253, 15, 5);
      link([-0.193, 0.02, -0.105], [0.166, 0.02, 0.132], 0.009, 0.008, ink, 15, 4);
      for (const s of sides)
        link(
          [0.101, 0.027, 0.093 * s - 0.032],
          [0.174, 0.027, 0.023 * s + 0.038],
          0.006,
          0.007,
          0x9e3024,
          15,
          3,
        );
    } else {
      for (let i = 0; i < 5; i++) block(-0.031, 0.016, i * 0.044 - 0.127, 0.263, 0.004, 0.009, ink, 15);
      taper(0.111, 0.016, 0.119, 0.039, 0.037, 0.037, 0.034, 0.016, 0x8c3328, 15, 6);
    }
  }
}

function vessel({ block, taper, link }, o, near) {
  const name = o.name;
  const n = near ? 9 : 6;
  if (name.includes('vase') || name === 'urn') {
    const h = name === 'large vase' ? 1.133 : 0.654;
    const c = o.color ?? (o.id % 2 ? 0x536e76 : 0xa06448);
    taper(0, 0, 0, h * 0.173, h * 0.173, h * 0.285, h * 0.285, h * 0.352, c, 16, n);
    taper(0, h * 0.349, 0, h * 0.285, h * 0.285, h * 0.113, h * 0.113, h * 0.379, c, 16, n);
    taper(0, h * 0.724, 0, h * 0.113, h * 0.113, h * 0.136, h * 0.136, h * 0.216, c, 16, n);
    taper(0, h * 0.935, 0, h * 0.136, h * 0.136, h * 0.184, h * 0.184, h * 0.065, gold, 16, n);
    taper(0, h, 0, h * 0.14, h * 0.14, h * 0.14, h * 0.14, 0.003, ink, 16, n);
    if (near)
      for (const s of sides) {
        link([s * 0.113 * h, 0.85 * h, 0], [s * 0.322 * h, 0.756 * h, 0], 0.024, 0.019, gold, 16);
        link([s * 0.322 * h, 0.756 * h, 0], [s * 0.213 * h, 0.493 * h, 0], 0.021, 0.024, gold, 16);
      }
  } else if (name === 'beehive') {
    for (let i = 0; i < 5; i++) {
      const r = 0.364 - 0.009 * i * i;
      taper(0, i * 0.108, 0, r, r, r - 0.029, r - 0.029, 0.113, i % 2 ? 0xa36c34 : 0xb78743, 15, n);
    }
    block(0, 0.108, 0.334, 0.124, 0.072, 0.054, ink);
  } else if (name === 'kettle') {
    taper(0, 0, 0, 0.117, 0.117, 0.165, 0.165, 0.119, ink, 16, n);
    taper(0, 0.114, 0, 0.165, 0.165, 0.087, 0.087, 0.112, iron, 16, n);
    link([0.114, 0.122, 0], [0.227, 0.222, 0], 0.059, 0.032, iron, 16);
    for (const s of sides) link([0.122 * s, 0.172, 0], [0, 0.352, 0], 0.016, 0.016, brass, 16);
  } else {
    const small = name.startsWith('bucket');
    const r = small ? 0.189 : 0.366;
    const h = small ? 0.286 : name === 'vat' ? 0.859 : 0.414;
    const c = o.color ?? (name === 'open sack of flour' ? paper : oak);
    taper(0, 0, 0, 0.87 * r, 0.87 * r, r, r, h, c, 3, n);
    taper(
      0,
      h,
      0,
      r * 0.91,
      r * 0.91,
      r * 0.91,
      r * 0.91,
      0.003,
      name === 'dyeing tub' ? 0x655196 : name === 'open sack of flour' ? ivory : dark,
      /basin|water/.test(name) ? 2 : 15,
      n,
    );
    if (near) {
      taper(0, 0.813 * h, 0, r, r, r * 1.011, r * 1.011, 0.036, iron, 16, n, 0, 0, 0);
      if (small) for (const s of sides) link([s * r, 0.236, 0], [0, 0.462, 0], 0.014, 0.016, iron, 16);
    }
  }
}
function handTools({ block, link, taper }, o, near) {
  const n = o.name;
  if (n.endsWith('scissors')) {
    for (const s of sides) {
      link([-0.121, 0.027, s * 0.061], [0.221, 0.024, -s * 0.058], 0.018, 0, silver, 16, 5);
      taper(-0.136, 0.014, s * 0.058, 0.068, 0.052, 0.061, 0.047, 0.025, gold, 16, 6);
      taper(-0.136, 0.039, s * 0.058, 0.044, 0.032, 0.043, 0.031, 0.002, ink, 16, 6);
    }
    block(0, 0.036, 0, 0.026, 0.014, 0.026, brass, 16);
  } else if (n.startsWith('hinge')) {
    for (const s of sides) {
      block(0.078 * s, 0.011, 0, 0.139, 0.014, 0.195, brass, 16);
      if (near) for (const d of sides) block(0.104 * s, 0.024, d * 0.059, 0.021, 0.009, 0.021, ink, 16);
    }
    link([0, 0.021, -0.11], [0, 0.021, 0.11], 0.026, 0.026, gold, 16);
  } else if (n === 'springs') {
    const p = (i) => [i * 0.017 - 0.168, 0.061 + 0.052 * Math.sin(1.25 * i), 0.052 * Math.cos(1.25 * i)];
    for (let i = 0; i < 20; i++) link(p(i), p(i + 1), 0.01, 0.01, silver, 16, near ? 4 : 3);
  } else if (n === 'flour sifter') {
    taper(0, 0, 0, 0.152, 0.152, 0.181, 0.181, 0.136, oak, 3, 7);
    taper(0, 0.136, 0, 0.168, 0.168, 0.168, 0.168, 0.003, silver, 16, 7);
    block(0.213, 0.087, 0, 0.206, 0.039, 0.037, oak, 3);
  } else if (n.startsWith('sewing needle')) {
    link([-0.189, 0.011, 0], [0.197, 0.011, 0], 0.011, 0, silver, 16);
  } else if (n.endsWith('saw')) {
    block(-0.216, 0.012, 0, 0.132, 0.068, 0.131, oak, 3);
    block(0.079, 0.021, 0, 0.479, 0.032, 0.13, silver, 16);
    if (near)
      for (let i = 0; i < 8; i++)
        taper(i * 0.059 - 0.134, 0.023, 0.081, 0.017, 0.024, 0, 0, 0.034, silver, 16, 4);
  } else if (n.includes('kit') || n === "tinker's tools") {
    block(0, 0, 0, 0.403, 0.148, 0.269, leather, 17);
    block(0, 0.14, 0, 0.41, 0.023, 0.274, dark, 17);
    if (near) {
      for (const s of sides) block(0.151 * s, 0.001, 0, 0.021, 0.167, 0.279, brass, 16);
      block(0, 0.084, 0.144, 0.069, 0.061, 0.021, gold, 16);
      if (n === 'sewing kit') {
        for (let i = 0; i < 3; i++)
          taper(
            (i - 1) * 0.088,
            0.162,
            0,
            0.038,
            0.038,
            0.038,
            0.038,
            0.086,
            [indigo, leather, paper][i],
            15,
            7,
          );
      } else link([-0.116, 0.184, 0], [0.116, 0.184, 0], 0.021, 0.021, dark, 17, 5);
    }
  } else if (n === 'shovel') {
    link([-0.412, 0.038, 0], [0.224, 0.038, 0], 0.024, 0.028, oak, 3);
    taper(0.239, 0.012, 0, 0.116, 0.094, 0.116, 0.081, 0.025, iron, 16, 6);
  } else if (n === 'dyes') {
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * 0.154;
      taper(x, 0, 0, 0.064, 0.064, 0.056, 0.056, 0.141, [0x9a3534, 0x43724f, indigo][i], 31, 6);
      taper(x, 0.14, 0, 0.031, 0.031, 0.036, 0.036, 0.041, oak, 3, 6);
    }
  } else {
    taper(0, 0.018, 0, 0.113, 0.113, 0.112, 0.112, 0.046, brass, 16, 8);
    taper(0, 0.062, 0, 0.032, 0.032, 0.031, 0.031, 0.014, ink, 16, 6);
    if (near)
      for (let i = 0; i < 8; i++)
        block(0.12 * Math.cos(i * 0.786), 0.018, 0.12 * Math.sin(i * 0.786), 0.042, 0.042, 0.042, brass, 16);
    if (n.startsWith('axle')) link([-0.24, 0.068, 0], [0.234, 0.068, 0], 0.019, 0.019, silver, 16);
  }
}
function shelf({ block }, o, near) {
  const c = o.color ?? oak;
  block(0, 0, -0.294, 0.982, 1.688, 0.092, dark, 3);
  for (const s of sides) block(0.442 * s, 0, -0.086, 0.072, 1.688, 0.374, c, 3);
  for (let i = 0; i < (near ? 5 : 3); i++)
    block(0, i * (near ? 0.408 : 0.816), -0.089, 0.986, 0.067, 0.41, c, 3);
}
function cot({ block, taper }, o, near) {
  for (const s of sides) {
    block(s * 0.391, 0.253, 0, 0.061, 0.081, 1, oak, 3);
    if (near) block(s * 0.391, 0, o.id % 2 ? -0.342 : 0.342, 0.083, 0.281, 0.079, oak, 3);
  }
  block(0, 0.286, 0, 0.74, 0.071, 1, o.color ?? 0x9c855a, 15);
  if (near && o.id % 2) taper(0, 0.356, -0.271, 0.279, 0.148, 0.24, 0.093, 0.092, paper, 15, 7);
}
function damaged({ block, link }, name) {
  const bed = name === 'ruined bed';
  block(0, 0, 0, bed ? 0.809 : 0.416, 0.138, 0.513, oak, 3);
  for (const s of sides) {
    link([0.169 * s, 0.06, -0.209], [0.179 * s, 0.381 + 0.119 * s, -0.257], 0.041, 0.039, dark, 3, 4);
    link([-0.152, 0.363, -0.279 * s], [0.133, 0.182, -0.287 * s], 0.04, 0.037, oak, 3, 4);
  }
  if (bed) block(0, 0.132, 0, 0.799, 0.079, 0.521, 0x847058, 15);
}
export function drawSundries(g, o, near) {
  const { name = '', id, x, y, z } = o;
  if (drawExhibit(g, o, near)) return true;
  if (!name) return !o.serial && drawDistrict(g, o, near, drawKnownDrop);
  const at = (angle = 0) => rig(g, x, y, z, angle);
  const tilt = id % 2 ? -0.389 : 0.798;
  if (name === 'rug east' || name === 'grass mat' || name === 'tatami mat') rug(at(), o, near);
  else if (name === 'telescope') observatory(g, o, near);
  else if (name === 'wooden shelf') shelf(at(id === 0xa9d ? east : 0), o, near);
  else if (name === 'cot') cot(at(id < 0x11ff ? east : 0), o, near);
  else if (name === 'ruined bed' || name === 'broken furniture' || name === 'broken chair')
    damaged(at(tilt), name);
  else if (name === 'stretched hide') tannery(at(id < 0x1078 ? east : 0), o, near);
  else if (pottery.test(name)) vessel(at(tilt), o, near);
  else if (ground.test(name)) scatter(at(tilt), o, near);
  else if (fabrics.test(name)) bundle(at(tilt), o, near);
  else if (documents.test(name)) {
    if (name === 'spyglass') scope(at(tilt), near, false);
    else writing(at(tilt), o, near);
  } else if (tools.test(name)) handTools(at(tilt), o, near);
  else return !o.serial && drawDistrict(g, o, near, drawKnownDrop);
  return true;
}
