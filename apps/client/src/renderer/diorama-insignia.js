import { tint } from './diorama-craft.js';
// Names can disambiguate shared body IDs on a standard shard. Only the
// recognized trait reaches a render key. Never key a cache by a player name.
const orders = new Set([
  'orc',
  'goblin',
  'ratman',
  'lizardman',
  'skeleton',
  'ogre',
  'minotaur',
  'gargoyle',
  'troll',
  'demon',
  'lich',
  'wraith',
]);
const ranks = [
  [/\b(mage|magus|shaman|magi|priest|sorcerer|alchemist|druid|wizard|warlock|witch)\b/i, 'seer'],
  [/\b(lord|king|queen|chief|overseer|elder|prince|duke|emperor|leader)\b/i, 'regent'],
  [/\b(captain|knight|guardian|guard|warden|warrior|enforcer|sentinel|paladin)\b/i, 'guard'],
  [/\b(scout|ranger|thief|rogue|infiltrator|assassin|archer)\b/i, 'scout'],
  [/\b(brute|destroyer|berserker|chopper|impaler|juggernaut)\b/i, 'brute'],
];
const minerals = /\b(frost|snow|ice|frozen|cold|arctic|glacial)\b/i;
const burning = /\b(flame|flaming|fire|lava|hell|hellhound|infernal|blazing|fiery|hellfire)\b/i;
const magic = /\b(crystal|lightning|energy|arcane|enchanted|magic)\b/i;
export function visualTrait(species, name) {
  if (!name || !species || species === 'humanoid') return;
  if (orders.has(species)) for (const [test, mark] of ranks) if (test.test(name)) return mark;
  if (species === 'bird') {
    if (/phoenix/i.test(name)) return 'sunbird';
    if (/macaw|parrot/i.test(name)) return 'macaw';
  }
  // Shards reuse the same wire body for different creatures. Keys and
  // ordinary English names share these tests. A bare ID keeps its old rig.
  if (species === 'serpent') {
    if (/\bparasitic eel\b/i.test(name)) return 'lamprey';
    if (/\bcoral snake\b/i.test(name)) return 'coral';
    if (/\bdeath adder\b/i.test(name)) return 'adder';
  }
  if (species === 'slime') {
    if (/\bacid slug\b/i.test(name)) return 'slug';
    if (/\bnature(?:['’]?s)? fury\b/i.test(name)) return 'swarm';
    if (/\bmaggots\b/i.test(name)) return 'maggots';
    if (/^(?:khaldun )?blood$/i.test(name)) return 'blood';
  }
  if (species === 'beetle') {
    if (/\brock mite\b/i.test(name)) return 'mite';
    if (/\blarge flies\b/i.test(name)) return 'flies';
  }
  if (
    species === 'dragon' ||
    species === 'wolf' ||
    species === 'cat' ||
    species === 'elemental' ||
    species === 'spider'
  ) {
    if (minerals.test(name)) return 'ice';
    if (burning.test(name)) return 'ember';
    if (magic.test(name)) return 'crystal';
  }
}
const ornaments = {
  seer: [0x503b66, 0xe2be76],
  regent: [0x722e30, 0xd3a04b],
  guard: [0x424e57, 0xbe9652],
  scout: [0x3c513c, 0x896142],
  brute: [0x53261d, 0xc0ad8e],
};
const symbols = {
  orc: {
    138: 'regent',
    140: 'seer',
    181: 'scout',
    182: 'brute',
    189: 'brute',
    245: 'guard',
    253: 'seer',
    255: 'regent',
    764: 'guard',
    765: 'seer',
    766: 'regent',
    770: 'seer',
    772: 'regent',
    773: 'guard',
  },
  ogre: { 83: 'regent', 135: 'regent', 241: 'seer', 256: 'brute' },
  goblin: { 334: 'guard', 723: 'seer', 1485: 'scout' },
  skeleton: { 18: 'seer', 57: 'guard', 78: 'regent', 146: 'brute', 637: 'guard' },
  gargoyle: { 754: 'guard', 755: 'brute' },
  minotaur: { 263: 'regent', 280: 'guard', 281: 'scout' },
  lizardman: { 87: 'seer', 738: 'brute' },
  demon: { 40: 'regent', 149: 'guard', 174: 'regent', 784: 'seer' },
  lich: { 79: 'regent', 830: 'seer' },
  wraith: { 311: 'guard', 316: 'scout' },
};
export function regalia(m, kind) {
  return m.trait ?? symbols[kind]?.[m.body];
}
export function insignia(r, m, kind, head, spine, waist, width, pose) {
  const fallback = symbols[kind]?.[m.body];
  const role = m.trait ?? fallback;
  if (!ornaments[role]) return;
  const [color, trim] = ornaments[role];
  const [x, y, z] = head;
  const { link, taper, oval, tri } = r;
  const large = kind === 'ogre' || kind === 'minotaur' || kind === 'troll';
  const w = large ? 0.214 : kind === 'lich' || kind === 'wraith' ? 0.2 : 0.177;
  // Named officers carry a pair of tall standards behind the mantle.
  if (m.trait && fallback === m.trait)
    for (const s of [-1, 1]) {
      const root = [spine[0] + s * width * 0.68, spine[1], spine[2] - 0.18];
      const tip = [root[0] + s * 0.123, root[1] + 0.62, root[2] - 0.116];
      link(root, tip, 0.023, 0.014, trim, 16, 5);
      tri(
        tip,
        [tip[0] + s * 0.188, tip[1] - 0.053, tip[2] - 0.086 + 0.035 * pose.wave],
        [tip[0] - s * 0.039, tip[1] - 0.18, tip[2] + 0.032],
        color,
        15,
      );
    }
  if (role === 'regent') {
    taper(x, y + 0.094, z, w, w * 0.88, w * 0.95, w * 0.85, 0.073, trim, 16, 10);
    for (let i = 0; i < 9; i++) {
      const a = (i * 2 * Math.PI) / 9;
      const p = [x + w * 0.94 * Math.sin(a), y + 0.148, z + w * 0.807 * Math.cos(a)];
      link(
        p,
        [p[0] * 1.18, y + (i === 0 ? 0.346 : i % 2 ? 0.236 : 0.287), p[2] + 0.034 * Math.cos(a)],
        0.033,
        0,
        trim,
        16,
        5,
      );
    }
    oval(x, y + 0.143, z + w * 0.91, 0.041, 0.052, 0.02, 0xb53128, 18, 6);
  } else if (role === 'guard') {
    taper(x, y + 0.057, z, w * 1.04, w, w * 0.85, w * 0.85, 0.139, color, 16, 9);
    taper(x, y + 0.056, z, w * 1.09, w * 1.05, w * 1.09, w * 1.05, 0.026, trim, 16, 10);
    for (let i = -3; i <= 3; i++) {
      link(
        [x, y + 0.172, z + i * 0.034],
        [x + 0.01 * pose.step, y + 0.34 - i * i * 0.009, z + i * 0.059 - 0.037],
        0.032,
        0.012,
        0x792924,
        27,
        5,
      );
    }
  } else if (role === 'seer' || role === 'scout') {
    const tall = role === 'seer';
    taper(x, y + 0.026, z, w * 1.084, w * 1.064, w * 0.94, w * 0.936, 0.143, color, 15, 9);
    taper(x, y + 0.166, z, w * 0.945, w * 0.938, 0, 0, tall ? 0.287 : 0.092, color, 15, 9, 0.049, -0.151);
    taper(x, y + 0.045, z, w * 1.117, w * 1.07, w * 1.09, w * 1.06, 0.021, trim, 16, 9);
    if (tall) oval(x, y + 0.067, z + w * 1.09, 0.047, 0.049, 0.026, 0x70c9ac, 18, 6);
  }
  for (const s of [-1, 1]) {
    const p = [spine[0] + width * s, spine[1] + 0.054, spine[2] - 0.01];
    if (role === 'brute') {
      oval(...p, 0.181, 0.148, 0.192, color, 15, 7);
      for (let j = 0; j < 3; j++)
        link(
          [p[0], p[1] + 0.112, p[2] + 0.076 * (j - 1)],
          [p[0] + s * (0.14 + j * 0.027), p[1] + 0.231, p[2] + 0.152 * (j - 1)],
          0.053,
          0,
          trim,
          16,
          5,
        );
      continue;
    }
    const a = [spine[0] + s * 0.048, spine[1], spine[2] - 0.215];
    const b = [
      waist[0] + width * 1.25 * s,
      waist[1] - 0.32 - 0.082 * s * pose.step,
      waist[2] - 0.318 + 0.052 * pose.wave,
    ];
    const q = [waist[0], waist[1] - 0.373, waist[2] - 0.38];
    tri(a, p, b, color, 15);
    tri(a, b, q, tint(color, 0.82), 15);
    tri(a, q, [spine[0], spine[1] + 0.026, spine[2] - 0.226], color, 15);
    link(b, q, 0.014, 0.014, trim, 16, 4);
    link(p, [spine[0], spine[1] - 0.064, spine[2] + 0.26], 0.041, 0.018, trim, 16, 5);
  }
}
