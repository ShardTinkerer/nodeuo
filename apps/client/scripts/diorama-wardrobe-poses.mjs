// Deterministic poses for inspecting silhouette and articulation changes in WebGL.
// Run node apps/client/scripts/diorama-creatures-gallery.mjs --wardrobe [ensemble ...]
const knight = {
  1: { id: 0x13b9, name: 'sword' },
  2: { id: 0x1b72, name: 'shield' },
  3: { id: 0x170b, name: 'boots' },
  6: { id: 0x1412, name: 'plate helm' },
  7: { id: 0x1414, name: 'plate gloves' },
  10: { id: 0x1413, name: 'plate gorget' },
  13: { id: 0x1415, name: 'plate chest' },
  19: { id: 0x1410, name: 'plate arms' },
  20: { id: 0x1515, name: 'cloak', color: 0x972d27 },
  24: { id: 0x1411, name: 'plate legs' },
};
const mage = {
  1: { id: 0xefa, name: 'spellbook', color: 0x532c49 },
  2: { id: 0x256b, name: 'magic staff' },
  3: { id: 0x170b, name: 'boots' },
  6: { id: 0x1718, name: 'wizard hat', color: 0x324674 },
  8: { id: 0x108a, name: 'gold ring' },
  10: { id: 0x1088, name: 'gold necklace' },
  11: { id: 0x203c, name: 'long hair', color: 0x84442a },
  14: { id: 0x1086, name: 'bracelet' },
  18: { id: 0x1087, name: 'earrings' },
  20: { id: 0x1515, name: 'cloak', color: 0x42304f },
  22: { id: 0x1f03, name: 'robe', color: 0x334a6e },
};
const bard = {
  3: { id: 0x1711, name: 'thigh boots' },
  4: { id: 0x1539, name: 'long pants' },
  5: { id: 0x1517, name: 'shirt', color: 0xe6bf80 },
  11: { id: 0x203d, name: 'ponytail' },
  13: { id: 0x13cc, name: 'leather tunic' },
  16: { id: 0x203f, name: 'short beard' },
  20: { id: 0x1515, name: 'cloak', color: 0x375142 },
};
const view = (gear, kind) => ({
  actors: [],
  camera: [1.52, 2, -0.073],
  sunset: 0.21,
  hands: { gear, motion: kind ? { kind, t: 0.398 } : null },
});
export const outfits = {
  ensemble: {
    camera: [1.31, 2.38, -0.144],
    actors: [
      [400, -1.13, 0.14, 3, null, knight],
      [401, 0.03, 0.35, 4, null, mage],
      [400, 1.18, 0.08, 5, null, bard],
    ],
    sunset: 0.25,
  },
  plate: { camera: [1.36, 1.55, -0.176], actors: [[400, 0, 0, 4, null, knight]], sunset: 0.14 },
  wizard: { camera: [1.37, 1.63, -0.104], actors: [[401, 0, 0, 4, null, mage]], sunset: 0.225 },
  rider: {
    camera: [1.41, 2.76, -0.029],
    actors: [[400, 0, 0, 3, null, { ...knight, 25: { id: 0x3e9f, body: 200, name: 'horse' } }]],
    sunset: 0.46,
  },
  faces: {
    camera: [1.59, 0.537, 0],
    actors: [[401, 0, 0, 4, null, { 11: mage[11], 18: mage[18], 20: knight[20], 10: mage[10] }]],
    sunset: 0.17,
  },
  closeup: { camera: [1.58, 0.565, 0], actors: [[400, 0, 0, 4, null, bard]], sunset: 0.31 },
  woods: {
    camera: [1.27, 2.38, -0.144],
    actors: [
      [175, -1.2, 0.23, 3],
      [271, 0.14, 0.15, 4],
      [266, 1.15, 0.06, 5],
    ],
    sunset: 0.32,
  },
  dusk: {
    camera: [1.21, 2.26, -0.091],
    actors: [
      [247, -1, 0.17, 3],
      [1246, 0.08, 0.28, 4],
      [125, 1.18, 0.18, 5],
    ],
    sunset: 0.65,
  },
  chiefs: {
    camera: [1.32, 2.83, -0.129],
    actors: [
      [140, -1.4, 0.07, 3, null, null, 'an orc mage'],
      [138, 0.1, 0.24, 4, null, null, 'an orc lord'],
      [181, 1.46, 0, 5, 'attack', null, 'an orc scout'],
    ],
    sunset: 0.28,
  },
  brood: {
    camera: [1.14, 3.8, -0.091],
    actors: [
      [781, -1.4, 0.4, 3],
      [782, 0.07, -0.12, 4],
      [783, 1.65, 0.43, 5],
    ],
    land: 'dirt',
  },
  kin: {
    camera: [1.02, 3.25, -0.138],
    actors: [
      [242, -1.53, 0.39, 3, null, null, 'deathwatch beetle hatchling'],
      [242, 0.11, 0.08, 4, null, null, 'deathwatch beetle'],
      [242, 1.76, 0.17, 5, null, null, 'elder yamandon'],
    ],
  },
  wisps: {
    camera: [1.14, 2.38, -0.025],
    actors: [
      [58, -1.2, 0.23, 3, null, null, 'a crystal wisp'],
      [58, 0.07, 0.35, 4, null, null, 'a wisp'],
      [58, 1.25, 0.25, 5, null, null, 'an evil fairy wisp'],
    ],
    night: 0.7,
  },
  carrion: {
    camera: [0.69, 1.79, -0.157],
    actors: [
      [7, -0.85, 0.22, 3, null, null, 'a crow'],
      [6, 0.23, 0.27, 4, null, null, 'a phoenix'],
      [204, 1, 0.43, 5, null, null, 'a parrot'],
    ],
  },
  ice: {
    camera: [1.29, 4.84, 0.063],
    actors: [[197, -0.51, 0.09, 3, 'attack', null, 'an ice dragon']],
    haze: 0.35,
  },
  cast: view({ 8: mage[8], 14: mage[14], 22: mage[22] }, 'cast'),
  grip: view(knight),
  attack: view(knight, 'attack'),
  codex: view(mage),
  archery: view({ ...bard, 2: { id: 0x13b2, name: 'bow' } }, 'archery'),
};
