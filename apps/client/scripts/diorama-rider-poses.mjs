// Offline reference poses including the camera-space mount and a full saddle load.
const cloth = (id, name, color) => ({ id, name, color });
const mount = (body, color) => ({ body, color });
const guard = {
  3: cloth(0x1711, 'boots', 0x6c4231),
  4: cloth(0x1411, 'platemail legs', 0x737983),
  7: cloth(0x1414, 'platemail gloves', 0x898989),
  11: cloth(0x203b, 'short hair', 0x4c301c),
  13: cloth(0x1415, 'platemail', 0x9ca5a5),
  16: cloth(0x2041, 'moustache', 0x654032),
  19: cloth(0x1410, 'platemail arms', 0x8e989c),
  20: cloth(0x1515, 'cloak', 0x803031),
};
const druid = {
  5: cloth(0x1517, 'shirt', 0x26524e),
  8: cloth(0x108a, 'gold ring', 0xc3a563),
  11: cloth(0x203c, 'long hair', 0xb77942),
  18: cloth(0x1087, 'earrings', 0xe9b547),
  20: cloth(0x1515, 'cloak', 0x275a4d),
  24: cloth(0x152e, 'short pants', 0x403328),
};
const mare = mount(200, 0x8c4c30);
const still = { stride: 0, wildTick: 8, breath: 0.6 };
const running = { stride: 0.31, lift: -0.07, running: true };
const mage = {
  ...druid,
  1: cloth(0xefa, 'spellbook', 0x4b2d49),
  2: cloth(0xdf0, 'black staff', 0x653e23),
  22: cloth(0x1f03, 'robe', 0x275354),
};
const trees = { sunset: 0.315, night: 0.051, haze: 0.15 };
export const riders = {
  ...Object.fromEntries(
    ['magery', 'necromancy', 'mysticism', 'chivalry', 'spellweaving'].map((school, index) => [
      school,
      {
        ...trees,
        camera: [1.57, 2.43, -0.18],
        night: 0.44,
        hands: {
          gear: index === 3 ? guard : druid,
          motion: {
            school,
            kind: 'cast',
            t: 0.47,
            tint: [0x6febe8, 0x78ed6b, 0xb3a3fb, 0xffd069, 0x59d0a6][index],
          },
        },
        actors: [[606, 0, 0, 4, null, druid, '', still]],
      },
    ]),
  ),
  grimoire: {
    ...trees,
    camera: [1.57, 2.43, -0.18],
    hands: { gear: mage, motion: { kind: 'cast', t: 0.47, tint: 0x6febe8 } },
    actors: [[606, 0, 0, 4, 'cast', mage, '', { ...still, frame: 4, actionTint: 0x6febe8 }]],
  },
  reading: {
    ...trees,
    camera: [1.57, 2.43, -0.18],
    hands: { gear: mage },
    actors: [[606, 0, 0, 4, null, mage, '', { ...still, activity: 'reading' }]],
  },
  outrider: {
    ...trees,
    camera: [1.435, 2.43, -0.082],
    actors: [[400, -0.18, 0, 3, null, { ...guard, 25: mare }, '', still]],
  },
  caravan: {
    ...trees,
    camera: [1.445, 3.19, -0.067],
    actors: [
      [400, -1.43, -0.37, 3, null, { ...guard, 25: mare }, '', running],
      [606, 0.42, -0.54, 4, 'cast', { ...mage, 25: mount(122, 0xeee2c9) }, '', still],
      [401, 2.18, -1.1, 5, null, { ...druid, 25: mount(117, 0x524548) }, '', still],
    ],
  },
  meadow: {
    ...trees,
    camera: [1.32, 3.08, -0.144],
    actors: [
      [204, -1.34, 0, 3, null, null, '', { ...still, wildTick: 22 }],
      [200, 1.411, -0.21, 5, null, null, '', { ...still, wildTick: 77 }],
    ],
  },
  portrait: {
    ...trees,
    camera: [1.57, 0.61, -0.032],
    actors: [[606, 0, 0, 4, null, druid, '', { ...still, look: -0.38, talking: true, idle: -0.4 }]],
  },
  study: {
    ...trees,
    camera: [1.365, 1.15, -0.052],
    actors: [
      [606, -0.42, 0, 4, null, mage, '', { ...still, look: 0.4 }],
      [400, 0.45, 0, 4, null, guard, '', { ...still, look: -0.41 }],
    ],
  },
  mane: {
    ...trees,
    camera: [2.45, 2.65, -0.24],
    saddle: { ...mare, gear: guard },
    actors: [[400, 0.812, -1, 5, null, { ...guard, 25: mount(204) }, '', still]],
  },
};
