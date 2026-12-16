import { tint } from './diorama-craft.js';

// Some shards use the same body for several humanoid monsters. Keep the
// visual role, never the NPC name or invented layers, in the sampled pose.
const roles = {
  2: 'juka',
  3: 'shaman',
  41: 'lady',
  124: 'mage',
  125: 'warden',
  136: 'naba',
  758: 'glassblower',
  175: 'dryad',
  176: 'oaks',
  184: 'wanderer',
  247: 'dancer',
  258: 'queen',
  264: 'changeling',
  266: 'thorn',
  271: 'satyr',
  777: 'mirror',
  1246: 'pumpkin',
  1247: 'jack',
};
export function costumeFor(body, name = '') {
  if (body === 2 && /guard/i.test(name)) return 'guard';
  if (body === 175 && /oaks/i.test(name)) return 'oaklord';
  if (body === 175 && /corrupt/i.test(name)) return 'blight';
  return roles[body] ?? 'wanderer';
}

const cloth = (name, color) => ({ name, color });
const long = (color) => cloth('long hair', color);
const coats = {
  mage: [
    0.98,
    0x997356,
    {
      6: cloth('wizard hat', 0x56352c),
      11: long(0x482517),
      22: cloth('robe', 0x6a2f36),
      2: cloth('spellbook', 0x6d432a),
    },
  ],
  naba: [
    1.035,
    0x89614c,
    {
      6: cloth('circlet', 0xc08b43),
      11: long(0x351b14),
      13: cloth('leather', 0x643a26),
      20: cloth('cloak', 0x295a4d),
      23: cloth('kilt', 0x357060),
    },
  ],
  glassblower: [
    1,
    0xd1936a,
    { 6: cloth('cap', 0x5d5342), 5: cloth('shirt', 0x9d8b63), 17: cloth('apron', 0x4a2d21) },
  ],
  guard: [
    1,
    0xbf865f,
    { 6: cloth('plate helm', 0x72787c), 13: cloth('plate', 0x596068), 20: cloth('cloak', 0x73402b) },
  ],
  juka: [
    1.14,
    0x92724d,
    { 6: cloth('iron helm', 0x695442), 13: cloth('ringmail', 0x766550), 23: cloth('kilt', 0x774039) },
  ],
  shaman: [
    1.06,
    0x816650,
    {
      11: long(0xb7b097),
      16: cloth('long beard', 0xccc6a9),
      22: cloth('robe', 0x73503b),
      1: cloth('staff', 0x54412b),
    },
  ],
  lady: [
    1,
    0xd1a182,
    {
      11: long(0x482536),
      22: cloth('robe', 0x563244),
      20: cloth('cloak', 0x291e2a),
      10: cloth('necklace', 0xb98c44),
    },
  ],
  queen: [
    1,
    0xc79981,
    {
      11: long(0x2d2336),
      1: cloth('staff', 0x5b4631),
      22: cloth('robe', 0x413442),
      20: cloth('cloak', 0x611e45),
      10: cloth('necklace', 0xd1b87c),
    },
  ],
  warden: [
    1,
    0x9f846c,
    { 22: cloth('shroud', 0x342c3c), 16: cloth('long beard', 0xb9a687), 1: cloth('staff', 0x513827) },
  ],
  dryad: [
    0.98,
    0xaab071,
    { 11: long(0x586428), 22: cloth('robe', 0x495739), 10: cloth('necklace', 0xacc793) },
  ],
  blight: [1, 0x897855, { 11: long(0x573f34), 22: cloth('robe', 0x433f29), 20: cloth('cloak', 0x58372d) }],
  thorn: [1, 0xb6ac87, { 11: long(0x784c31), 22: cloth('robe', 0x635340), 17: cloth('sash', 0x784c31) }],
  oaklord: [
    1.11,
    0xac9264,
    {
      11: long(0x55382b),
      16: cloth('beard', 0x463426),
      1: cloth('staff', 0x6a4621),
      13: cloth('leather', 0x615138),
    },
  ],
  oaks: [
    1.15,
    0x9d8160,
    {
      11: long(0x60523d),
      16: cloth('long beard', 0x645938),
      13: cloth('leather', 0x5d5037),
      20: cloth('cloak', 0x38412d),
    },
  ],
  dancer: [
    0.97,
    0xd4a180,
    { 11: cloth('bun', 0x1e191b), 22: cloth('robe', 0x8c2926), 17: cloth('sash', 0xdf9a44) },
  ],
  satyr: [
    1,
    0xad6e46,
    {
      11: cloth('curly hair', 0x462e23),
      16: cloth('beard', 0x533021),
      13: cloth('tunic', 0x765034),
      4: cloth('wool', 0x4c3225),
    },
  ],
  mirror: [1, 0x95afb2, { 13: cloth('plate', 0x758791), 20: cloth('cloak', 0x4a6977) }],
  changeling: [
    0.94,
    0x9a9e85,
    { 11: long(0x71668a), 5: cloth('tunic', 0x59516c), 20: cloth('cloak', 0x302b44) },
  ],
  jack: [1.09, 0xb15928, { 22: cloth('robe', 0x49332b), 20: cloth('cloak', 0x33262b) }],
  pumpkin: [0.99, 0xc3782d, { 13: cloth('tunic', 0x76472f), 4: cloth('pants', 0x4c362c) }],
  wanderer: [
    1,
    0xc89062,
    { 11: long(0x725031), 13: cloth('leather', 0x795636), 20: cloth('cloak', 0x3e504d) },
  ],
};
export function dressed(m) {
  const role = m.variant ?? costumeFor(m.body);
  const [size, skin, defaults] = coats[role] ?? coats.wanderer;
  return {
    ...m,
    variant: role,
    size: m.size ?? size,
    color: m.color ?? skin,
    gear: { ...defaults, ...m.gear },
  };
}

export function pumpkin(r, skin, detail) {
  const n = detail ? 13 : 8;
  r.profile(
    0,
    0,
    0,
    [
      [1.425, 0, 0],
      [1.458, 0.158, 0.144],
      [1.529, 0.197, 0.172],
      [1.677, 0.19, 0.172],
      [1.731, 0.117, 0.107],
      [1.742, 0, 0],
    ],
    skin,
    0,
    n,
  );
  r.link([0, 1.726, 0], [-0.046, 1.836, 0.01], 0.046, 0.016, 0x49472b, 3, 6);
  for (const s of [-1, 1]) {
    const eye = [s * 0.093, 1.63, 0.17];
    r.tri([s * 0.025, 1.583, 0.182], [s * 0.132, 1.652, 0.136], [s * 0.126, 1.567, 0.15], 0xffad48, 18);
    r.tri(eye, [s * 0.049, 1.587, 0.182], [s * 0.112, 1.589, 0.164], 0xffee8d, 1);
    for (let i = 0; i < 4; i++) {
      const x = i * 0.031,
        y = 1.5 + x * x * 2;
      r.tri(
        [s * x, y, 0.18 - x * x * 3],
        [s * (x + 0.021), y + 0.028, 0.18 - x * x * 3],
        [s * (x + 0.032), y + 0.008, 0.177 - x * x * 3],
        0xf18a30,
        18,
      );
    }
  }
}

export function accents(r, role, near) {
  if (role === 'queen' || role === 'thorn') {
    const bronze = role === 'queen' ? 0xc6924c : 0x59412e;
    for (let i = -3; i <= 3; i++) {
      const z = 0.135 - 0.007 * i * i;
      const p = [i * 0.034, 1.66, z];
      r.link(
        p,
        [p[0] * 1.49, 1.829 - 0.032 * (Math.abs(i) % 2), z + 0.021],
        0.023,
        0,
        bronze,
        role === 'queen' ? 16 : 3,
        5,
      );
    }
    return;
  }
  const forest = role === 'dryad' || role === 'oaklord' || role === 'oaks' || role === 'blight';
  if (forest || role === 'satyr' || role === 'shaman' || role === 'juka') {
    for (const s of [-1, 1]) {
      const root = [0.083 * s, 1.688, 0],
        mid = [s * 0.173, 1.784, -0.064];
      const color = forest ? 0x684d34 : 0xb19d74;
      const end = role === 'satyr' ? [s * 0.149, 1.626, -0.134] : [s * 0.224, forest ? 1.942 : 1.817, -0.132];
      r.sweep(
        [
          [root, forest ? 0.032 : 0.047],
          [mid, forest ? 0.019 : 0.033],
          [end, 0],
        ],
        [0, 0, 1],
        color,
        3,
        near ? 7 : 4,
      );
      if (!forest) continue;
      r.link(mid, [0.109 * s, 1.914, 0.034], 0.019, 0.002, color, 3, 5);
      if (!near) continue;
      for (let j = 0; j < 7; j++) {
        const a = j * 0.48;
        const p = [s * (0.058 + 0.034 * j), 1.764 + Math.sin(a) * 0.062, 0.097 - 0.032 * j];
        const c = role === 'blight' ? 0xb36531 : 0x899648;
        r.quad(root, p, [p[0] + s * 0.034, p[1] + 0.066, p[2]], mid, tint(c, 0.78 + 0.17 * (j % 3)), 20);
      }
    }
  }
}

export function fan(r, p, side) {
  const edge = (angle, t) => [p[0] + side * Math.sin(angle) * t, p[1] + Math.cos(angle) * t, p[2] + t * 0.21];
  for (let j = 0; j < 12; j++) {
    const a = 0.25 * j - 1.11;
    r.quad(
      edge(a, 0.082),
      edge(a, 0.226),
      edge(a + 0.25, 0.226),
      edge(a + 0.25, 0.082),
      j % 2 ? 0xc14629 : 0x86221a,
      15,
    );
    r.tri(p, edge(a, 0.224), edge(a + 0.024, 0.224), 0xdeac61, 16);
  }
}
