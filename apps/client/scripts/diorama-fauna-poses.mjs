// Authored camera studies. Use the same articulated actor paths as in play.
const near = (body, x, z, dir, wildTick = 0, name) => [
  body,
  x,
  z,
  dir,
  null,
  null,
  name,
  { stride: 0, lift: 0, wildTick },
];
export const fauna = {
  wolfpack: {
    camera: [0.85, 2.98, -0.035],
    actors: [near(23, -0.21, 0.06, 4, 17), near(34, 1.67, -0.379, 5, 65), near(99, -1.67, -0.403, 3, 10)],
    sunset: 0.415,
    haze: 0.472,
  },
  rookery: {
    camera: [0.32, 0.748, -0.197],
    actors: [near(6, -0.27, 0, 3, 17, 'a crow'), near(6, 0.35, -0.18, 5, 48, 'a raven')],
    land: 'stone',
    sunset: 0.27,
  },
  sovereign: {
    camera: [1.26, 6.84, 0.14],
    actors: [near(46, -1.02, -0.98, 3, 3)],
    land: 'stone',
    sunset: 0.71,
    haze: 0.4,
    stock: [
      [0x19ab, 0, 'fire', -2.91, 1.715],
      [0x19ab, 0, 'fire', 2.591, 1.671],
    ],
  },
  elements: {
    camera: [1.18, 3.74, 0.069],
    actors: [near(14, -2.11, 0, 3, 27), near(15, 0, -0.025, 4, 21), near(16, 2.07, 0, 5, 36)],
    land: 'stone',
    sunset: 0.41,
    night: 0.57,
  },
  brood: {
    camera: [0.815, 4.57, -0.01],
    actors: [near(173, 0.12, -0.46, 4, 57), near(20, -1.73, 0.775, 3, 21), near(736, 1.855, 1.107, 5, 36)],
    land: 'stone',
    night: 0.267,
    haze: 0.64,
  },
  coven: {
    camera: [1.11, 3.96, 0.064],
    actors: [near(26, -1.66, -0.11, 3, 48), near(24, 0.05, 0.13, 4, 3), near(155, 1.79, 0, 5, 22)],
    land: 'stone',
    night: 0.501,
    haze: 0.413,
  },
  abyss: {
    camera: [1.23, 3.93, 0.062],
    actors: [near(40, 0, 0, 4, 11)],
    land: 'stone',
    sunset: 0.76,
    night: 0.39,
    stock: [
      [0x19ab, 0, 'fire', -1.763, 1.43],
      [0x19ab, 0, 'fire', 1.577, 1.628],
    ],
  },
};
