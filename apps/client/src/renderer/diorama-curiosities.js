// Small set pieces assembled by the map renderer. Coordinates stay local so
// the same piece can be placed on a shelf, a deck or a higher storey.
const dark = 0x49332a,
  oak = 0x815134,
  brass = 0xb48f53,
  iron = 0x4e5057,
  steel = 0x949998,
  stone = 0x6f6762,
  ivory = 0xdccdad,
  linen = 0xbeb9a3,
  red = 0x823f35,
  gold = 0xd3a347;
const signs = [-1, 1];

function table({ taper, block, link, oval }, n, id, near) {
  if (n === 'silverware' || n === 'large wooden spoon') {
    const c = n === 'silverware' ? steel : oak;
    for (const s of n === 'silverware' ? signs : [0]) {
      link([s * 0.069, 0.02, -0.172], [s * 0.069, 0.028, 0.139], 0.014, 0.012, c, 16);
      if (s === 1)
        for (const d of signs)
          link([s * 0.069, 0.028, 0.088], [s * 0.069 + d * 0.021, 0.042, 0.18], 0.012, 0.006, c, 16);
      else oval(s * 0.069, 0.026, 0.155, 0.054, 0.019, 0.08, c, 16, 5);
    }
  } else if (n === 'pewter mug' || n.startsWith('glass of ') || n === 'tankards') {
    const metal = n === 'pewter mug' || n === 'tankards';
    const c = n.endsWith('water')
      ? 0x5c95a3
      : n.endsWith('wine')
        ? red
        : n.endsWith('milk')
          ? ivory
          : 0x9c5e22;
    if (n === 'tankards') block(0, 0, 0, 0.78, 0.041, 0.56, oak, 3);
    for (let i = 0; i < (n === 'tankards' ? 6 : 1); i++) {
      const x = n === 'tankards' ? 0.243 * ((i % 3) - 1) : 0,
        z = n === 'tankards' ? 0.114 * (i < 3 ? -1 : 1) : 0;
      taper(x, 0.012, z, 0.092, 0.092, 0.079, 0.079, 0.264, metal ? steel : 0x6f9122, metal ? 16 : 9, 7);
      taper(x, 0.276, z, 0.067, 0.067, 0.067, 0.067, 0.003, c, 0, 7);
      if (near && metal) link([x + 0.086, 0.064, z], [x + 0.135, 0.203, z], 0.018, 0.019, iron, 16);
    }
  } else if (n === 'sack%s% of flour' || n === 'basket') {
    const basket = n === 'basket';
    taper(0, 0, 0, 0.19, 0.168, 0.236, 0.182, 0.256, basket ? oak : 0xa0764a, basket ? 3 : 15, 8);
    taper(
      0,
      0.255,
      0,
      0.236,
      0.182,
      basket ? 0.229 : 0.087,
      basket ? 0.181 : 0.055,
      basket ? 0.031 : 0.106,
      dark,
      15,
      8,
    );
    if (basket) for (const s of signs) link([s * 0.224, 0.262, 0], [0, 0.542, 0], 0.021, 0.025, oak, 3);
    else oval(0, 0.361, 0, 0.084, 0.034, 0.065, ivory, 5, 5);
  } else if (n === 'copper coins' || n === 'copper coin' || n === 'donuts') {
    const food = n === 'donuts';
    for (let i = 0; i < (n === 'copper coin' ? 1 : near ? 5 : 3); i++) {
      const a = id + i * 2.39,
        x = Math.sin(a) * 0.154,
        z = Math.cos(a) * 0.154;
      const h = food ? 0.073 : i * 0.023 + 0.019;
      taper(x, 0.003, z, 0.088, 0.088, 0.079, 0.079, h, food ? 0xc48241 : 0xbd6337, food ? 5 : 16, 7);
      if (food) taper(x, h + 0.003, z, 0.027, 0.027, 0.022, 0.022, 0.002, dark, 5, 6);
    }
  } else if (n === 'stew' || n === 'grapes' || n === 'burned food' || n === 'resin' || n === 'egg bomb') {
    if (n === 'stew') {
      taper(0, 0, 0, 0.102, 0.102, 0.238, 0.238, 0.114, oak, 3, 7);
      taper(0, 0.115, 0, 0.203, 0.203, 0.203, 0.203, 0.003, 0xa5733e, 0, 7);
    }
    const c =
      n === 'grapes' ? 0x693957 : n === 'egg bomb' ? ivory : n === 'burned food' ? 0x302724 : 0xc9a14c;
    for (let i = 0; i < (n === 'egg bomb' || n === 'resin' ? 1 : near ? 6 : 3); i++) {
      const a = i * 2.39;
      oval(
        0.103 * Math.sin(a),
        n === 'stew' ? 0.123 : 0.05 + 0.009 * i,
        0.094 * Math.cos(a),
        0.066,
        n === 'egg bomb' ? 0.093 : 0.046,
        0.068,
        c,
        0,
        5,
      );
    }
  } else if (n === 'fish heads' || n === 'fish head' || n === 'raw fish' || n === 'cooked fish') {
    const cooked = n === 'cooked fish';
    const head = n.startsWith('fish head');
    oval(0, 0.054, 0, head ? 0.107 : 0.237, 0.059, 0.13, cooked ? 0xbd6e42 : 0xb06d56, 0, 6);
    if (head) oval(0.054, 0.094, 0.051, 0.021, 0.014, 0.015, dark, 0, 4);
    else
      for (const s of signs) link([-0.157, 0.046, 0], [-0.286, 0.034, s * 0.089], 0.037, 0.008, steel, 0, 5);
  } else return false;
  return true;
}

function workshop({ link, block, oval, taper, quad }, o, near) {
  const { name: n, id } = o;
  if (
    n === 'shelves' ||
    n === 'stair cabinet' ||
    n === 'drawer' ||
    n === 'rack of canvases' ||
    n === 'clocknice frame01 ea'
  ) {
    const h = n === 'drawer' ? 0.34 : n === 'clocknice frame01 ea' ? 2.51 : 1.55;
    block(0, 0, -0.212, 0.961, h, 0.087, dark, 3);
    for (const s of signs) block(s * 0.451, 0, 0, 0.069, h, 0.518, oak, 3);
    if (n === 'clocknice frame01 ea') {
      block(0, 0, 0, 0.861, 1.941, 0.388, oak, 3);
      block(0, 1.932, 0, 0.911, 0.577, 0.4, dark, 3);
      oval(0, 2.214, 0.194, 0.259, 0.253, 0.033, ivory, 5);
      link([0, 2.214, 0.231], [0.076, 2.351, 0.231], 0.023, 0.011, iron, 16);
    } else if (n === 'rack of canvases') {
      block(0, 0.411, 0.192, 0.91, 1.102, 0.057, ivory, 15);
      block(0, 0.304, 0, 0.975, 0.126, 0.543, oak, 3);
    } else if (n === 'stair cabinet') {
      for (let i = 0; i < 5; i++) {
        const x = (i - 2) * 0.191;
        block(x, 0, 0, 0.195, 0.36 * (i + 1), 0.51, oak, 3);
        block(x, 0.36 * (i + 1), 0, 0.207, 0.056, 0.58, dark, 3);
        if (near) oval(x, 0.36 * i + 0.197, 0.256, 0.036, 0.036, 0.038, brass, 16, 4);
      }
    } else {
      for (let i = 0; i < (h < 1 ? 1 : 4); i++) block(0, 0.481 * i, 0, 0.953, 0.087, 0.552, oak, 3);
      if (h < 1) block(0, 0, 0.247, 0.964, h, 0.047, oak, 3);
    }
  } else if (
    n === 'coffin lid' ||
    n === 'stone coffin' ||
    n === 'vault east' ||
    n === 'davies locker south'
  ) {
    const vault = n === 'vault east';
    const height = vault ? 0.857 : n === 'coffin lid' ? 0.098 : 0.49;
    const c = n === 'coffin lid' ? oak : vault ? iron : stone;
    block(0, 0, 0, 0.943, height, 0.915, c, vault ? 16 : 4);
    block(0, height, 0, 0.992, 0.08, 0.987, c, vault ? 16 : 4);
    if (vault) {
      block(0, 0.086, 0.472, 0.714, 0.684, 0.075, steel, 16);
      oval(0, 0.451, 0.498, 0.145, 0.141, 0.057, brass, 16);
    } else for (const s of signs) block(0, height + 0.08, s * 0.35, 0.94, 0.056, 0.048, dark, 3);
  } else if (
    n === 'side table' ||
    n === 'lectern' ||
    n === 'parrot perch' ||
    n === 'pickpocket dip' ||
    n === 'elvin wash basin'
  ) {
    const post = n === 'lectern' || n === 'parrot perch' || n === 'pickpocket dip';
    if (post) {
      const h = n === 'lectern' ? 1.1 : 1.391;
      block(0, 0, 0, 0.465, 0.073, 0.51, dark, 3);
      block(0, 0, 0, 0.094, h, 0.11, oak, 3);
      if (n === 'lectern') {
        quad(
          [-0.32, h + 0.141, -0.251],
          [0.32, h + 0.141, -0.251],
          [0.32, h - 0.037, 0.256],
          [-0.32, h - 0.037, 0.256],
          oak,
          3,
        );
        block(0, h - 0.076, 0.246, 0.65, 0.071, 0.052, brass, 16);
      } else {
        block(0, h, 0, 0.826, 0.087, 0.084, oak, 3);
        if (n === 'pickpocket dip') oval(0.287, h - 0.369, 0, 0.176, 0.316, 0.147, red, 15);
      }
    } else {
      for (const s of signs)
        for (const d of signs) block(s * 0.354, 0, d * 0.317, 0.073, 0.732, 0.069, oak, 3);
      block(0, 0.732, 0, 0.919, 0.088, 0.852, oak, 3);
      if (n === 'elvin wash basin') taper(0, 0.82, 0, 0.165, 0.165, 0.294, 0.294, 0.149, ivory, 11, 7);
    }
  } else if (n === 'gargoyle floormirror' || n === 'landscape') {
    const painting = n === 'landscape',
      base = painting ? 0.018 : 0.129,
      h = painting ? 1.029 : 1.936,
      w = painting ? 0.887 : 0.672;
    block(0, base, 0, w, h, 0.067, dark, 3);
    block(0, base + 0.079, 0, w - 0.119, h - 0.137, 0.08, painting ? 0x4f6053 : 0xa0aeae, painting ? 15 : 16);
    if (painting) {
      for (const s of signs)
        oval(s * 0.19, 0.441, 0.046, 0.193, 0.149, 0.008, s < 0 ? 0x6e795f : 0x7d6448, 15, 5);
      oval(-0.109, 0.682, 0.047, 0.132, 0.136, 0.009, 0xe6ca8e, 15);
    } else
      for (const s of signs) {
        block(s * 0.361, 0, 0, 0.068, h + 0.22, 0.073, oak, 3);
        block(s * 0.361, 0, 0, 0.081, 0.089, 0.563, oak, 3);
      }
  } else if (n === 'gargoyle vase (east)' || n === 'flower vase') {
    const large = n !== 'flower vase',
      c = o.color ?? ivory;
    const k = large ? 1 : 0.431;
    taper(0, 0, 0, 0.164 * k, 0.164 * k, 0.314 * k, 0.314 * k, 0.628 * k, c, 11, 8);
    taper(0, 0.628 * k, 0, 0.314 * k, 0.314 * k, 0.117 * k, 0.117 * k, 0.52 * k, c, 11, 8);
    taper(0, 1.148 * k, 0, 0.117 * k, 0.117 * k, 0.179 * k, 0.179 * k, 0.103 * k, brass, 16, 8);
    if (!large) {
      link([0, 0.53, 0], [0.109, 0.971, 0], 0.017, 0.009, 0x557431);
      oval(0.109, 0.978, 0, 0.068, 0.071, 0.063, 0xc58284, 15, 6);
    }
  } else if (n === 'multitile assets') {
    block(0, 0, 0, 0.994, 0.656, 0.748, oak, 3);
    block(0, 0.657, 0, 0.994, 0.052, 0.651, 0x48839b, 2);
    for (const s of signs) block(0, 0.586, s * 0.374, 1, 0.134, 0.085, steel, 16);
  } else if (n === 'horse barding') {
    for (const s of signs) block(s * 0.171, 0, 0, 0.096, 0.773, 0.113, oak, 3);
    taper(0, 0.337, 0, 0.471, 0.263, 0.368, 0.111, 0.546, steel, 16, 6);
    for (let i = 0; i < 4; i++)
      block(0, 0.41 + i * 0.106, 0, 0.892 - i * 0.054, 0.029, 0.42 - i * 0.057, iron, 16);
  } else if (n === 'scaffold' || n === 'pillory' || n === 'scarecrow' || n === 'trainingdummyadv fra') {
    const frame = n === 'scaffold' || n === 'pillory';
    if (frame) {
      block(0, 0, 0, 0.97, 0.142, 0.899, oak, 3);
      for (const s of signs) block(s * 0.403, 0, 0, 0.099, 1.869, 0.099, oak, 3);
      block(0, 1.701, 0, 0.957, n === 'pillory' ? 0.266 : 0.094, 0.115, dark, 3);
      if (n === 'pillory') oval(0, 1.789, 0.059, 0.111, 0.107, 0.005, 0x201713, 0, 6);
    } else {
      block(0, 0, 0, 0.091, 1.64, 0.094, oak, 3);
      block(0, 1.266, 0, 0.949, 0.063, 0.073, dark, 3);
      oval(0, 1.064, 0, 0.252, 0.346, 0.193, n === 'scarecrow' ? 0x977642 : red, 15, 6);
      oval(0, 1.536, 0, 0.156, 0.185, 0.143, linen, 15, 6);
      if (n === 'scarecrow') taper(0, 1.656, 0, 0.262, 0.262, 0.093, 0.094, 0.114, dark, 15, 7);
    }
  } else if (n.startsWith('weapon racks') || n === 'weapon glave animate' || n === 'field of blades') {
    const rack = n.startsWith('weapon racks');
    if (rack) {
      for (const s of signs) block(s * 0.406, 0, 0, 0.085, 1.552, 0.107, dark, 3);
      for (const h of [0.062, 1.034]) block(0, h, 0, 0.998, 0.142, 0.137, oak, 3);
    }
    for (const i of [-1, 0, 1]) {
      const x = 0.238 * i,
        h = rack ? 1.36 : 0.471;
      link([x, 0.038, 0.138], [x + 0.066, h, 0.079], 0.051, 0.043, metalColour(id + i), 16, 4);
      taper(x + 0.066, h, 0.079, 0.085, 0.056, 0, 0, 0.223, steel, 16, 4);
    }
  } else if (n === 'target' || n.startsWith('dartboard') || n === 'serpent crest') {
    const c = n === 'serpent crest' ? brass : red;
    for (let i = 0; i < 4; i++) {
      const r = 0.346 - 0.093 * i;
      oval(0, 0.421, i * 0.027, r, r, 0.021, i % 2 ? ivory : c, 15, 8);
    }
  } else if (
    n === 'plough' ||
    n === 'harrow' ||
    n === 'flour mill' ||
    n === 'millstones' ||
    n === 'elven spinning whee' ||
    n === 'lathe work' ||
    n === 'catapult' ||
    n === 'cannon'
  ) {
    const c = n === 'cannon' || n === 'catapult',
      mill = n === 'flour mill' || n === 'millstones' || n === 'elven spinning whee';
    const h = mill ? 0.819 : 0.358;
    block(0, h - 0.141, 0, 0.924, 0.163, 0.632, oak, 3);
    if (mill) {
      for (const s of signs) block(s * 0.301, 0, 0, 0.056, 1.103, 0.092, dark, 3);
      oval(
        0,
        0.754,
        0.093,
        0.481,
        0.487,
        0.12,
        n === 'millstones' ? stone : oak,
        n === 'millstones' ? 4 : 3,
        8,
      );
      oval(0, 0.754, 0.218, 0.108, 0.11, 0.067, iron, 16, 6);
      if (near && n !== 'millstones')
        for (const s of signs)
          link([-0.304, 0.754 + s * 0.302, 0.205], [0.304, 0.754 - s * 0.302, 0.205], 0.039, 0.031, dark, 3);
    } else if (c) {
      if (n === 'cannon') link([0, h + 0.129, -0.48], [0, h + 0.236, 0.482], 0.204, 0.172, iron, 16, 7);
      else link([-0.376, h, 0.351], [0.421, h + 0.569, -0.404], 0.072, 0.063, dark, 3);
      if (id % 3 === 0) for (const s of signs) oval(s * 0.382, 0.216, 0, 0.067, 0.213, 0.213, dark, 3, 6);
    } else {
      for (const s of signs) {
        link([s * 0.31, 0.271, -0.285], [s * 0.363, 0.781, -0.416], 0.057, 0.042, dark, 3);
        oval(s * 0.39, 0.217, 0.146, 0.071, 0.212, 0.208, oak, 3, 6);
      }
    }
  } else if (
    n === 'roasting pig grill f' ||
    n === 'roasting pig grill e' ||
    n === 'chicken on a spit' ||
    n === 'spit'
  ) {
    block(0, 0, 0, 0.918, 0.37, 0.823, stone, 4);
    for (const s of signs) block(s * 0.398, 0.336, 0, 0.07, 0.636, 0.077, iron, 16);
    link([-0.493, 0.921, 0], [0.493, 0.921, 0], 0.035, 0.036, iron, 16);
    for (let i = 0; i < 3; i++)
      taper((i - 1) * 0.221, 0.366, 0, 0.123, 0.13, 0, 0, 0.281, 0xdd733d, 18, 4, 0.03 * i);
    if (n !== 'spit') oval(0, 0.912, 0, 0.286, 0.166, 0.196, 0xa14e2e, 0, 7);
  } else return false;
  return true;
}

function metalColour(i) {
  return i % 2 ? iron : brass;
}

export function drawCuriosities(r, o, near) {
  const { name: n, id } = o;
  if (table(r, n, id, near) || workshop(r, o, near)) return true;
  const { taper, block, oval, link } = r;
  if (
    n === 'towel' ||
    n === 'folded rich sheet' ||
    n === 'sheets' ||
    n === 'town_cryer' ||
    n === 'codex' ||
    n === 'backgammon game'
  ) {
    const game = n === 'backgammon game',
      book = n === 'codex' || n === 'town_cryer';
    block(
      0,
      0,
      0,
      game ? 0.621 : 0.419,
      0.052,
      game ? 0.508 : 0.39,
      book ? 0x42425a : game ? dark : linen,
      book ? 15 : 3,
    );
    for (const s of signs) block(0, 0.054, 0.136 * s, 0.405, 0.01, 0.046, game ? brass : ivory, 15);
  } else if (/^(?:gift of life scroll|wildfire scroll|arcane empower|blood oath|animate dead)$/.test(n)) {
    block(0, 0.013, 0, 0.249, 0.036, 0.352, ivory, 15);
    for (const s of signs)
      link([-0.151, 0.047, s * 0.143], [0.151, 0.047, s * 0.143], 0.046, 0.046, ivory, 15);
    block(0, 0.038, 0, 0.057, 0.032, 0.383, n === 'animate dead' || n === 'blood oath' ? 0x4b7641 : red, 15);
  } else if (n === 'incense_south' || n === 'gloss') {
    taper(0, 0, 0, 0.146, 0.141, 0.095, 0.09, 0.114, brass, 16);
    link([0, 0.093, 0], [0.068, 0.356, 0.011], 0.009, 0.006, dark, 3);
  } else if (
    n === 'arrows' ||
    n === 'lockpick%s%' ||
    n === 'gold belt' ||
    n === 'pullies' ||
    n === 'fitting' ||
    n === 'brush' ||
    n === 'board' ||
    n === 'log%s' ||
    n === 'crank' ||
    n === 'vise'
  ) {
    const thick = /board|log|brush|vise/.test(n);
    for (const s of n === 'arrows' ? [-1, 0, 1] : [0])
      link(
        [-0.281, 0.064, s * 0.046],
        [0.281, 0.059, s * 0.046],
        thick ? 0.071 : 0.018,
        thick ? 0.057 : 0.016,
        thick ? oak : n === 'gold belt' ? gold : steel,
        thick ? 3 : 16,
        5,
      );
    if (n !== 'log%s' && n !== 'board')
      block(-0.244, 0.034, 0, 0.123, 0.079, 0.142, n === 'gold belt' ? gold : dark, 16);
  } else if (n.startsWith('crab') || n === 'mounted lobster sout') {
    oval(0, 0.062, 0, 0.158, 0.061, 0.121, red, 0, 6);
    for (const s of signs)
      for (let i = 0; i < 3; i++)
        link(
          [s * 0.086, 0.051, (i - 1) * 0.069],
          [s * (0.219 + i * 0.016), 0.026, (i - 1) * 0.141],
          0.028,
          0.012,
          red,
        );
  } else if (n === 'cut hair' || n === 'wig') {
    for (let i = 0; i < 7; i++)
      link([0.038 * i - 0.108, 0.096, -0.084], [0.051 * i - 0.169, 0.021, 0.107], 0.022, 0.017, dark, 15, 4);
  } else if (/corpse|carcass|skinned rabbit/.test(n) || n === 'bird' || n === 'chicken') {
    const hanging = n.includes('carcass') || n === 'skinned rabbit',
      small = n === 'bird' || n === 'chicken';
    const c = hanging ? 0xa05e46 : n.startsWith('wolf') ? 0x4f4a44 : 0x7a513b;
    if (hanging) {
      oval(0, 0.896, 0, 0.221, 0.581, 0.186, c, 15, 6);
      for (const s of signs) link([s * 0.104, 1.215, 0], [s * 0.164, 1.684, 0], 0.089, 0.034, c, 15);
    } else {
      const k = small ? 0.38 : 1;
      oval(0, 0.143 * k, 0, 0.364 * k, 0.149 * k, 0.231 * k, c, 15, 6);
      oval(0.397 * k, 0.101 * k, 0, 0.127 * k, 0.103 * k, 0.125 * k, c, 15, 5);
      for (const s of signs)
        link(
          [s * 0.221 * k, 0.089 * k, 0],
          [s * 0.316 * k, 0.051 * k, -0.419 * k],
          0.058 * k,
          0.031 * k,
          c,
          15,
        );
    }
  } else if (
    n === 'body part' ||
    n === 'heart' ||
    n === 'arm' ||
    n === 'leg' ||
    n === 'entrails' ||
    n === "pig's head" ||
    n === "pig's feet"
  ) {
    const thin = n === 'arm' || n === 'leg';
    oval(0, 0.044, 0, thin ? 0.226 : 0.12, 0.066, thin ? 0.052 : 0.092, 0x80483b, 15, 5);
    if (n !== 'heart') link([-0.037, 0.038, 0], [0.152, 0.038, 0.064], 0.048, 0.032, ivory, 5, 4);
  } else return false;
  return true;
}
