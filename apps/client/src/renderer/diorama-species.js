import { canRenderWearables, isDeadBody } from '../shared/bodies.js';
import { mountKind } from './diorama-steeds.js';

// Standard clients receive a body and sometimes a name. An optional
// negotiated definition key distinguishes bodies shared by several NPCs.
// Do not import server code or use an untrusted key as a resource path.
export function visualLabel(name, visualKey) {
  return typeof visualKey === 'string' && /^[a-z0-9][a-z0-9-]{0,95}$/.test(visualKey)
    ? visualKey.replaceAll('-', ' ')
    : name;
}
export const bodyFamilies = {
  blades: [574, 692],
  larva: [1293],
  dinosaur: [1285, 1286, 1287, 1290, 1291, 1292, 1400, 1415],
  pterosaur: [1294],
  turtle: [1288],
  sphinx: [788],
  jackbox: [1428],
  dragon: [12, 46, 59, 60, 61, 62, 103, 104, 106, 172, 180, 197, 718, 826, 1417, 1419, 1422],
  demon: [9, 10, 38, 40, 43, 74, 149, 174, 293, 308, 318, 713, 746, 784, 785, 792, 1071, 1484],
  troll: [53, 54, 55, 267, 305, 306, 314, 315],
  orc: [7, 17, 18, 138, 140, 181, 182, 189, 245, 253, 255, 764, 765, 766, 767, 770, 771, 772, 773],
  skeleton: [50, 56, 57, 78, 146, 147, 148, 309, 637],
  elemental: [
    13, 14, 15, 16, 107, 108, 109, 110, 111, 112, 113, 131, 158, 159, 161, 162, 163, 164, 166, 260, 300, 720,
    790,
  ],
  serpent: [21, 52, 89, 90, 92, 150, 192, 287, 732, 734],
  golem: [76, 86, 705, 731, 752, 756, 757, 763, 768, 829, 1248, 1405, 1406],
  ogre: [1, 75, 83, 135, 193, 241, 256, 259, 304],
  ettin: [2],
  ape: [29, 1308],
  gargoyle: [4, 67, 130, 722, 753, 754, 755],
  goblin: [270, 307, 334, 723, 724, 733, 776, 779, 1485],
  ratman: [42, 142, 143],
  minotaur: [262, 263, 280, 281],
  lizardman: [33, 35, 36, 85, 87, 738],
  harpy: [30, 73, 123],
  headless: [31],
  humanoid: [41, 124, 125, 136, 175, 176, 184, 247, 258, 264, 266, 271, 758, 777, 1246, 1247],
  centaur: [101],
  wisp: [58, 128, 165, 273],
  wraith: [26, 252, 310, 311, 316, 740, 747, 748, 970],
  lich: [24, 79, 749, 830, 1479],
  zombie: [3, 153, 155],
  mummy: [154],
  spider: [11, 20, 28, 157, 173, 728, 735, 736, 737, 1424],
  terathan: [70, 71, 72, 152],
  scorpion: [48, 717],
  crab: [1510, 1511],
  ant: [781, 782, 783, 805, 806, 807, 808, 1402, 1403, 1404],
  beetle: [242, 244, 302, 714, 787],
  wolf: [23, 25, 34, 98, 99, 100, 199, 217, 225, 246, 250, 719, 739, 1423],
  bear: [167, 211, 212, 213],
  cat: [63, 64, 127, 201, 214, 251, 1254, 1309, 1416, 1426, 1441],
  rat: [215, 238, 278, 279],
  rabbit: [205],
  bull: [216, 232, 233, 248, 715, 726],
  goat: [88, 209, 1425],
  deer: [234, 237],
  sheep: [207, 223],
  boar: [203, 290],
  chicken: [95, 208, 1026],
  bird: [5, 6, 254, 282, 831, 832],
  bat: [39, 317],
  reptile: [202, 206, 716, 730, 1289, 1407],
  toad: [80, 81, 82, 196, 240],
  walrus: [221],
  dolphin: [151],
  hydra: [249, 265],
  gazer: [22, 778],
  tentacle: [8, 66, 77, 129, 303, 312, 313, 721, 741, 1068, 1244, 1245],
  slime: [51, 94, 261, 319, 775, 789],
  treant: [45, 47, 285, 301, 780],
  mimic: [729],
};
const groups = new Map();
for (const [kind, ids] of Object.entries(bodyFamilies)) for (const id of ids) groups.set(id, kind);

// Ambiguous server variants. Only consult the name for IDs where it is
// informative. Do not retain arbitrary NPC or player names in the stream.
const overrides = {
  2: [[/juka|guard/i, 'humanoid']],
  3: [[/shaman/i, 'humanoid']],
  4: [[/golem|molten stone/i, 'golem']],
  7: [[/crow/i, 'bird']],
  18: [
    [/bone/i, 'skeleton'],
    [/\bettin\b/i, 'ettin'],
  ],
  51: [[/dragon/i, 'scaled']],
  53: [[/cobra/i, 'serpent']],
  54: [[/rat|chitter|scratch/i, 'ratman']],
  86: [[/\bophidian\b/i, 'lizardman']],
  89: [[/dragonkin/i, 'dragon']],
  127: [[/pixie/i, 'wisp']],
  147: [[/tentacle/i, 'tentacle']],
  149: [
    [/octopus/i, 'tentacle'],
    [/piranha/i, 'dolphin'],
  ],
  154: [[/banshee/i, 'wraith']],
  157: [
    [/rot|eater|bile|toxin|mutation|putref|plague|rifter/i, 'slime'],
    [/tendrils/i, 'tentacle'],
  ],
  204: [
    [/parrot/i, 'bird'],
    [/automaton/i, 'golem'],
  ],
  205: [
    [/tree|tangle/i, 'treant'],
    [/quagmire/i, 'slime'],
  ],
  208: [
    [/crocodile/i, 'reptile'],
    [/drake/i, 'dragon'],
  ],
  243: [[/yeti/i, 'ape']],
  308: [[/flies/i, 'beetle']],
  728: [[/medusa/i, 'lizardman']],
  730: [[/gargoyle/i, 'gargoyle']],
  738: [[/ant\b/i, 'ant']],
  1289: [[/serpent/i, 'serpent']],
  1294: [[/turtle/i, 'turtle']],
};
export function family(body, name, visualKey) {
  const label = visualLabel(name, visualKey);
  if (label && overrides[body]) for (const [rx, key] of overrides[body]) if (rx.test(label)) return key;
  if (canRenderWearables(body) || isDeadBody(body)) return 'person';
  return groups.get(body) ?? mountKind(body);
}
