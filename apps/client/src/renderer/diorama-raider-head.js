import { tint } from './diorama-craft.js';

const sides = [-1, 1];
const gold = 0xb58a45;
const tooth = 0xcbb585;
const soot = 0x1d1915;

// All ornaments share the head frame. Forward is +Z, the bridge of the
// nose is at eye level. Keep the eye slits and brow even at medium LOD.
export function raiderHead(r, style, pose) {
  const { skin, bone, corpse, goblin, troll, high, seed, rank } = style;
  const { profile, link, tri, oval } = r;
  const n = high ? 14 : 8;
  const dark = tint(skin, 0.56);
  const lip = tint(skin, 0.74);
  const light = tint(skin, 1.14);
  const y = -0.126 - pose.snarl * 0.031;
  const chin = bone ? 0.078 : goblin || corpse ? 0.088 : 0.127;
  const jaw = bone ? 0.149 : goblin || corpse ? 0.161 : 0.211;
  const material = bone ? 0 : 17;
  if (bone) {
    profile(
      0,
      0,
      0,
      [
        [y - 0.085, 0, 0, 0.07],
        [y - 0.067, 0.078, 0.067, 0.072],
        [y - 0.029, 0.093, 0.097, 0.048],
        [-0.104, 0.081, 0.101, 0.033],
        [-0.069, 0.106, 0.138, 0.009],
        [-0.038, 0.143, 0.164, -0.021],
        [0.006, 0.131, 0.159, -0.047],
        [0.051, 0.142, 0.173, -0.028],
        [0.102, 0.139, 0.163, -0.033],
        [0.142, 0.108, 0.137, -0.039],
        [0.169, 0.062, 0.091, -0.047],
        [0.178, 0, 0, -0.059],
      ],
      skin,
      0,
      n,
    );
  } else
    profile(
      0,
      0,
      0,
      [
        [y - 0.092, 0, 0, 0.07],
        [y - 0.073, chin * 0.81, 0.091, jaw - 0.096],
        [y - 0.035, chin, 0.121, jaw - 0.109],
        [y, chin + 0.008, 0.135, jaw - 0.132],
        [-0.074, 0.116, 0.133, 0.016],
        [-0.034, 0.146, 0.148, 0.001],
        [0.002, 0.142, 0.15, -0.009],
        [0.048, 0.149, 0.157, -0.013],
        [0.109, 0.127, 0.13, -0.035],
        [0.147, 0.082, 0.099, -0.042],
        [0.17, 0, 0, -0.052],
      ],
      skin,
      material,
      n,
    );
  const lipY = y + 0.004;
  const mouth = bone ? 0.076 : chin * 0.82;
  // Hollow nasal cavity and the gap between the two dental arches.
  if (bone) {
    for (const s of sides) {
      tri([0, -0.006, 0.15], [s * 0.031, -0.071, 0.156], [s * 0.005, -0.069, 0.162], soot);
      link([s * 0.025, -0.057, 0.141], [s * 0.126, -0.042, 0.071], 0.017, 0.026, skin, 0, 6);
      link([s * 0.094, -0.061, 0.075], [s * 0.064, y - 0.046, 0.088], 0.019, 0.016, skin, 0, 5);
    }
    for (let i = -3; i <= 3; i++) {
      const z = jaw + 0.012 - 0.0032 * i * i;
      link(
        [0.019 * i, -0.084, z - 0.019],
        [0.019 * i, -0.119 + Math.abs(i) * 0.004, z],
        0.012,
        0.008,
        tint(skin, 1.08),
        0,
        4,
      );
      if (high && i !== 2)
        link([0.019 * i, lipY - 0.026, z - 0.007], [0.019 * i, lipY + 0.002, z], 0.012, 0.007, skin, 0, 4);
    }
  } else {
    const nose = goblin ? 0.265 : troll ? 0.237 : corpse ? 0.198 : 0.218;
    const width = goblin || corpse ? 0.036 : troll ? 0.071 : 0.053;
    profile(
      0,
      0,
      0,
      [
        [goblin ? -0.14 : -0.105, 0, 0, nose - 0.024],
        [goblin ? -0.107 : -0.083, width * 0.82, 0.03, nose - 0.03],
        [-0.061, width, 0.043, nose - 0.042],
        [-0.022, 0.033, 0.035, 0.149],
        [0.024, 0.025, 0.027, 0.143],
        [0.047, 0.019, 0.021, 0.126],
      ],
      light,
      17,
      high ? 10 : 6,
    );
    for (const s of sides) {
      oval(0.56 * width * s, -0.077, nose - 0.018, 0.011, 0.006, 0.008, soot, 0, 6);
      // The inner ear lies in the shadow of a folded, backswept pinna.
      if (!corpse) {
        const far = goblin ? 0.387 : troll ? 0.218 : 0.271;
        const tip = [s * far, (goblin ? 0.124 : 0.075) + s * 0.012, -0.134];
        const fold = [s * 0.166, 0.013, 0.016];
        const root = [s * 0.124, -0.079, -0.019];
        const base = [s * 0.126, 0.042, -0.04];
        tri(base, tip, fold, light, 17);
        tri(fold, tip, root, dark, 17);
        tri(base, root, fold, skin, 17);
        tri(root, tip, base, skin, 17);
        link(base, tip, 0.022, 0, skin, 17, 5);
        if (high) {
          link(root, [s * 0.194, -0.018, -0.038], 0.013, 0.011, skin, 17, 5);
          if (!troll && (seed & 1) === +(s === 1)) {
            for (let i = 0; i < 7; i++) {
              const point = (k) => [
                s * (0.154 + 0.017 * Math.cos((k * 2 * Math.PI) / 7)),
                -0.076 + 0.024 * Math.sin((k * 2 * Math.PI) / 7),
                -0.016,
              ];
              link(point(i), point(i + 1), 0.004, 0.004, gold, 16, 4);
            }
          }
        }
      }
      // Malar plane curves into a nasolabial fold, separate from the brow.
      const plane = [
        [
          [0.033 * s, -0.096, 0.154],
          [0.064 * s, -0.098, 0.146],
          [0.094 * s, -0.103, 0.119],
          [0.116 * s, -0.109, 0.071],
        ],
        [
          [0.034 * s, -0.063, 0.144],
          [0.067 * s, -0.066, 0.138],
          [0.101 * s, -0.061, 0.108],
          [0.131 * s, -0.044, 0.049],
        ],
        [
          [0.026 * s, -0.041, 0.147],
          [0.063 * s, -0.039, 0.143],
          [0.107 * s, -0.032, 0.114],
          [0.139 * s, -0.021, 0.041],
        ],
        [
          [0.027 * s, -0.017, 0.143],
          [0.061 * s, -0.02, 0.131],
          [0.107 * s, -0.009, 0.104],
          [0.133 * s, 0.015, 0.031],
        ],
      ];
      if (s < 0) plane.forEach((row) => row.reverse());
      r.surface(plane, skin, 17);
      if (high) {
        link([width * s, -0.076, nose - 0.061], [s * mouth, -0.123, jaw - 0.029], 0.003, 0, lip, 17, 5);
        link([0.063 * s, -0.026, 0.137], [0.113 * s, -0.018, 0.103], 0.0016, 0, lip, 17, 4);
        if (!corpse && !troll && !goblin) {
          // A narrow line of ochre under each eye is kept below the
          // sockets and follows the cheek planes even through a snarl.
          const ochre = rank === 'seer' ? 0x39464d : 0x643a2b;
          r.quad(
            [0.067 * s, -0.031, 0.142],
            [0.073 * s, -0.034, 0.141],
            [0.107 * s, -0.067, 0.105],
            [0.098 * s, -0.066, 0.118],
            ochre,
            15,
          );
          r.tri(
            [0.077 * s, -0.029, 0.137],
            [0.085 * s, -0.026, 0.129],
            [0.114 * s, -0.057, 0.092],
            ochre,
            15,
          );
        }
      }
    }
    if (!corpse) {
      oval(0, -0.104, jaw - 0.039, mouth, 0.029, 0.043, skin, 17, high ? 13 : 7);
      oval(0, lipY - 0.021, jaw - 0.029, mouth * 0.832, 0.016, 0.041, lip, 17, high ? 12 : 7);
    }
  }
  for (const s of sides) {
    const socket = bone ? 0.045 : corpse ? 0.032 : 0.018;
    const eye = [s * 0.06, 0.001, 0.131];
    const temple = [s * 0.108, 0.016, 0.104];
    const snarl = pose.snarl * 0.006;
    r.sweep(
      [
        [[s * 0.019, -0.002, 0.142], 0],
        [[s * 0.059, 0.001, 0.134], socket * 0.841, socket * 0.76],
        [temple, 0],
      ],
      [0, 1, 0],
      soot,
      0,
      6,
    );
    if (bone) {
      oval(...eye, 0.051, 0.047, 0.018, soot, 0, 10);
      r.sweep(
        [
          [[s * 0.009, 0.009, 0.148], 0.009],
          [[s * 0.052, 0.043, 0.139], 0.017],
          [[s * 0.102, 0.039, 0.113], 0.014],
          [[s * 0.132, -0.028, 0.069], 0.012],
        ],
        [0, 1, 0],
        skin,
        0,
        6,
      );
      link([s * 0.095, -0.035, 0.131], [s * 0.033, -0.047, 0.155], 0.011, 0.006, skin, 0, 6);
    } else {
      r.sweep(
        [
          [[0, 0.017 - snarl, 0.133], 0.009],
          [[s * 0.019, 0.016 - snarl, 0.146], 0.017, 0.021],
          [[s * 0.061, 0.029, 0.131], 0.023, 0.029],
          [[s * 0.098, 0.036, 0.101], 0.024, 0.026],
          [[s * 0.131, 0.031, 0.069], 0.012],
          [[s * 0.136, 0.023, 0.046], 0],
        ],
        [0, 1, 0],
        skin,
        17,
        high ? 9 : 5,
      );
    }
    const iris = bone ? 0xb44924 : corpse ? 0xb2b998 : rank === 'seer' ? 0x95c1a8 : 0xe6a348;
    const aperture = 1 - 0.88 * pose.lid;
    oval(
      s * 0.061,
      0.001,
      bone ? 0.149 : 0.145,
      bone ? 0.006 : 0.017,
      (bone ? 0.006 : 0.009) * aperture,
      0.006,
      iris,
      0,
      high ? 8 : 5,
    );
    if (corpse) {
      oval(0.066 * s, -0.003, 0.131, 0.038, 0.025, 0.015, dark, 17, 7);
      link([0.048 * s, -0.008, 0.151], [0.076 * s, -0.001, 0.142], 0.009, 0.006, iris, 17, 5);
      link([0.032 * s, -0.073, 0.158], [0.094 * s, -0.143, 0.086], 0.006, 0.002, dark, 17, 4);
    }
    if (high && !bone) {
      oval(s * 0.058, 0.001, 0.151, 0.004, 0.008 * aperture, 0.002, soot, 0, 5);
      link([s * 0.056, 0.004, 0.153], [s * 0.054, 0.005, 0.153], 0.0015, 0.001, tint(iris, 1.29), 0, 4);
    }
    if (!bone && !corpse) {
      const root = [s * chin * 0.565, y - 0.039, jaw - 0.014];
      const bend = [s * chin * 0.656, y - 0.006, jaw + 0.027];
      const length = (goblin ? 0.022 : troll ? 0.046 : 0.079) * (seed & 4 && s === 1 ? 0.77 : 1);
      const tip = [s * chin * 0.714, y + length, jaw + 0.026];
      link(root, bend, 0.019, 0.014, tooth, 0, 7);
      link(bend, tip, 0.014, 0, tooth, 0, 7);
      if (high && rank === 'regent')
        link(bend, [bend[0], bend[1] + 0.016, bend[2]], 0.016, 0.013, gold, 16, 6);
    }
  }
  const gap = bone ? 0.019 : 0.005 + pose.snarl * 0.008;
  r.sweep(
    [
      [[-mouth, y - 0.008, jaw - 0.041], 0],
      [[-mouth * 0.514, y + 0.002, jaw - 0.004], gap * 0.71, 0.007],
      [[0, lipY, jaw + 0.008], gap, 0.006],
      [[mouth * 0.514, y + 0.002, jaw - 0.004], gap * 0.71, 0.007],
      [[mouth, y - 0.008, jaw - 0.041], 0],
    ],
    [0, 1, 0],
    soot,
    0,
    7,
  );
  if (bone) return;
  if (corpse) {
    for (let i = -2; i <= 2; i++) {
      if (i === -1) continue;
      const z = jaw + 0.008 - 0.004 * i * i;
      link([0.016 * i, y + 0.013, z], [0.016 * i, y - 0.007, z + 0.008], 0.008, 0.004, tooth, 0, 4);
    }
  }
  if (troll) {
    for (let i = -3; i <= 3; i++) {
      const x = 0.024 * i;
      const z = jaw - 0.025 - 0.006 * Math.abs(i);
      link(
        [x, y - 0.044, z],
        [x * 1.25, y - 0.112 - 0.072 * Math.cos(i * 0.609), z - 0.052],
        0.027,
        0,
        0x483a2d,
        0,
        6,
      );
    }
    for (let i = 0; i < 3; i++) {
      link(
        [-0.058, 0.055 + 0.016 * i, 0.135 - i * 0.007],
        [0.058, 0.055 + 0.016 * i, 0.135 - i * 0.007],
        0.004,
        0.003,
        lip,
        17,
        6,
      );
    }
  }
  if (high && !corpse && seed & 2) {
    // A healed diagonal mark rides the cheek and never crosses the eye.
    for (let i = 0; i < 2; i++)
      link(
        [-0.127 + i * 0.011, -0.047, 0.095],
        [-0.091 + i * 0.011, -0.092, 0.151],
        0.004,
        0.0008,
        lip,
        17,
        4,
      );
  }
  if (rank === 'guard' || rank === 'regent' || rank === 'scout') {
    const helm = rank === 'scout' ? 0x40382e : 0x514f48;
    const edge = rank === 'regent' ? gold : 0x837767;
    profile(
      0,
      0,
      -0.032,
      [
        [0.044, 0.166, 0.176],
        [0.069, 0.168, 0.18],
        [0.142, 0.139, 0.144],
        [0.202, 0.082, 0.113],
        [0.232, 0, 0],
      ],
      helm,
      rank === 'scout' ? 37 : 16,
      n,
    );
    profile(
      0,
      0,
      -0.032,
      [
        [0.043, 0.171, 0.185],
        [0.063, 0.171, 0.185],
      ],
      edge,
      16,
      n,
    );
    for (const s of sides) {
      link([s * 0.129, 0.054, 0.081], [s * 0.123, -0.103, 0.047], 0.034, 0.022, helm, 16, 5);
      if (rank === 'regent')
        link([s * 0.103, 0.119, -0.056], [s * 0.211, 0.263, -0.132], 0.045, 0, gold, 16, 6);
    }
    return;
  }
  const hair = corpse ? 0x514537 : troll ? 0x403831 : 0x251e19;
  const locks = high ? 11 : 6;
  for (let i = 0; i < locks; i++) {
    const a = 2.16 * (i / (locks - 1) - 0.5);
    const u = Math.sin(a),
      v = Math.cos(a);
    const p = [u * 0.132, 0.071, -0.039 - v * 0.096];
    const q = [u * 0.16, 0.014, -0.059 - v * 0.125];
    const end = [u * 0.163 + pose.sway, -0.178 + 0.075 * Math.sin(i * 17), -0.061 - v * 0.137];
    link(p, q, 0.044, 0.038, hair, 0, 5);
    link(q, end, 0.038, 0, tint(hair, 0.78 + 0.07 * (i % 4)), 0, 5);
  }
  if (!corpse && !troll) {
    const top = [0, 0.164, -0.034];
    const knot = [0, 0.237, -0.079];
    link([0, 0.117, -0.024], top, 0.093, 0.042, hair, 0, 8);
    link(top, knot, 0.031, 0.028, rank === 'seer' ? gold : 0x7d4230, rank === 'seer' ? 16 : 37, 6);
    link(knot, [pose.sway, 0.282, -0.148], 0.042, 0.051, hair, 0, 7);
    link([pose.sway, 0.282, -0.148], [pose.sway * 2, 0.113, -0.298], 0.051, 0, hair, 0, 6);
  }
}
