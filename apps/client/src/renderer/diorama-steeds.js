import { mountInfoForItem } from '../shared/mount-data.js';
import { rig, tint } from './diorama-craft.js';
import { at, bone, motion, rootJoint } from './diorama-skeleton.js';

const bridle = 0x493024,
  trim = 0xa5834d,
  ivory = 0xd6c696;
const kinds = new Map();
for (const [kind, bodies] of Object.entries({
  horse: [118, 119, 144, 200, 204, 226, 228, 291, 1408, 1410],
  nightmare: [116, 117, 120, 121, 190, 284, 793],
  unicorn: [122, 132, 257],
  llama: [220, 292],
  ostard: [210, 218, 219, 1440],
  scaled: [187, 188, 243, 276, 794, 799],
  beetle: [169, 791],
  hound: [277],
}))
  for (const body of bodies) kinds.set(body, kind);
export function mountKind(body) {
  return kinds.get(body);
}
// Keep the saddle at rider height. Sturdier pack and draft breeds have
// a deeper barrel. Ground clearance and body offsets remain with the rig.
const breeds = {
  118: [1.18, 1.05, 1.1],
  119: [1.09, 1.09, 1.03],
  144: [0.94, 1.06, 1.24],
  190: [1.16, 1.12, 1.08],
  1408: [0.96, 1.04, 1.02],
  1410: [0.88, 1.13, 1.12],
  1440: [1.19, 1.17, 0.93],
  116: [1.13, 1.07, 1.04],
  117: [1.04, 1.08, 1.06],
  120: [0.9, 1, 1.09],
  121: [1.12, 0.93, 0.94],
  132: [0.87, 0.96, 1.09],
  169: [1.12, 1.1, 1.14],
  188: [1.16, 0.96, 1.06],
  204: [0.94, 1.05, 1.08],
  218: [0.89, 1.12, 1.09],
  219: [1.11, 0.93, 0.97],
  226: [1.17, 1.06, 1.12],
  228: [1.09, 0.97, 1.02],
  243: [0.96, 1.06, 1.18],
  257: [1.15, 1.13, 1.08],
  276: [0.91, 1.16, 0.96],
  284: [1.22, 0.96, 1.12],
  291: [1.14, 0.92, 1.04],
  292: [1.09, 0.94, 1.02],
  793: [0.94, 1.08, 1.12],
  794: [1.19, 1.06, 1.15],
  799: [1.25, 0.88, 1.02],
};
export function mountBuild(id, ride) {
  const b = breeds[id];
  return ride && b ? [b[0], 1, b[2]] : b;
}
export function mountBody(item) {
  return item?.body || mountInfoForItem(item?.id)?.body || 200;
}
const tintByBody = {
  118: 0x735446,
  119: 0x413739,
  144: 0x517f87,
  190: 0x933f21,
  1408: 0xc79559,
  1410: 0xc8d7dc,
  1440: 0x644843,
  116: 0x282728,
  117: 0x282728,
  120: 0x352826,
  121: 0x322427,
  122: 0xd9cfaf,
  132: 0xc9a763,
  169: 0x7d3522,
  187: 0x9b6949,
  188: 0x856445,
  204: 0x948b79,
  210: 0xb1854a,
  218: 0x953e2f,
  219: 0x51683c,
  220: 0xbaa98c,
  226: 0x412d23,
  228: 0xbe9b71,
  243: 0x64826c,
  276: 0x855a48,
  277: 0x636e4c,
  284: 0x5d5252,
  791: 0x384950,
  793: 0x382622,
  794: 0x52654d,
  799: 0x4e5e47,
};
export function mountColour(body) {
  return tintByBody[body] ?? 0x795039;
}
export function crest(r, body, near = false) {
  const kind = mountKind(body);
  if (kind === 'unicorn') {
    const root = rootJoint(0, 1.843, 0.962);
    const horn = bone(root, near ? 0.21 : 0.469, 1.134);
    r.link(root.p, horn.p, 0.061, 0, ivory, 16, 6);
    for (let i = 0; i < 4; i++) {
      const h = i * 0.046,
        n = 0.067 - i * 0.006;
      r.link(at(root, 0, h, 0.44 * h), at(root, 0, h + 0.016, 0.44 * h), n, n - 0.011, trim, 16, 5);
    }
    for (const s of [-1, 1])
      r.link([s * 0.152, 1.774, 0.904], [s * 0.093, 1.796, 1.027], 0.018, 0.016, 0xb7e6c6, 1, 4);
  } else if (kind === 'nightmare') {
    for (let i = 0; i < 7; i++) {
      const u = i / 7;
      r.link(
        [0, 1.43 + 0.447 * u, 0.34 + 0.422 * u],
        [0, 1.61 + 0.366 * u, 0.264 + 0.421 * u],
        0.057,
        0,
        0xec6b27,
        18,
        4,
      );
    }
    for (const s of [-1, 1])
      r.link([s * 0.146, 1.756, 0.96], [s * 0.143, 1.759, 1], 0.021, 0.009, 0xff9638, 1, 4);
  }
}
function saddle(r, coat) {
  const { taper, quad, link } = r;
  taper(0, 1.104, -0.041, 0.409, 0.426, 0.297, 0.31, 0.217, bridle, 3, 7);
  for (const s of [-1, 1]) {
    const a = [s * 0.288, 1.263, 0.203],
      b = [s * 0.463, 0.822, 0.241],
      c = [s * 0.459, 0.831, -0.356],
      d = [s * 0.299, 1.216, -0.352];
    quad(a, b, c, d, tint(coat, 0.715), 15);
    link(b, c, 0.026, 0.027, trim, 16, 5);
    link(a, b, 0.021, 0.024, bridle, 3, 4);
  }
}
function chitin(r, c, m, view) {
  const { oval, link, tri } = r,
    d = tint(c, 0.6),
    b = tint(c, 1.35);
  if (!view) oval(0, 0.847, -0.196, 0.536, 0.427, 0.807, c, 16, 8);
  oval(0, 1.037, 0.518, 0.39, 0.39, 0.411, b, 16, 7);
  for (const s of [-1, 1]) {
    if (!view) {
      oval(s * 0.247, 0.929, -0.31, 0.308, 0.32, 0.678, tint(c, 0.81), 16, 7);
      for (let j = 0; j < 3; j++) {
        const step = (m.stride ?? 0) * (j % 2 ? 1 : -1) * s;
        const root = [s * 0.29, 0.829, j * 0.403 - 0.469],
          k = [s * 0.756, 0.754, j * 0.565 - 0.58 + step],
          toe = [s * 0.854, Math.max(0, step * 0.374), j * 0.655 - 0.642 + step];
        link(root, k, 0.095, 0.081, d, 16, 5);
        link(k, toe, 0.081, 0, c, 16, 5);
      }
    }
    const tip = [s * 0.261, 1.786, 0.94];
    link([s * 0.209, 1.18, 0.562], tip, 0.041, 0.016, d, 16, 4);
    oval(...tip, 0.039, 0.046, 0.039, 0xdd8b41, 1, 4);
    link([s * 0.129, 0.903, 0.751], [s * 0.291, 0.853, 1.136], 0.072, 0.043, d, 0, 6);
    link([s * 0.291, 0.853, 1.136], [s * 0.114, 0.958, 1.302], 0.045, 0, ivory, 0, 5);
    tri([s * 0.266, 1.254, 0.748], [s * 0.329, 1.156, 0.747], [s * 0.122, 1.223, 0.856], 0xfeb451, 1);
  }
}
// Long-legged birds, pack animals and reptilian mounts use one connected
// chain with species-specific neck lengths, joints and crown silhouettes.
export function drawSteed(r, m, body, c, ride, view = false) {
  const kind = mountKind(body);
  if (!kind || ['horse', 'unicorn', 'nightmare'].includes(kind)) return false;
  const { link, oval, tri, taper } = r;
  const coat = kind === 'scaled' ? 26 : 27;
  const pose = motion(m);
  const bird = kind === 'ostard',
    llama = kind === 'llama',
    dog = kind === 'hound';
  const shade = tint(c, 0.65),
    highlight = tint(c, 1.18);
  if (kind === 'beetle') {
    chitin(r, c, m, view);
    if (!view && ride) saddle(r, c);
    return true;
  }
  const bodyY = bird ? 1.042 : 0.942;
  if (!view) {
    oval(0, bodyY, -0.091, 0.378, bird ? 0.311 : 0.391, 0.76, c, coat, 8);
    if (ride) saddle(r, c);
    for (const s of [-1, 1]) {
      for (const d of bird ? [0] : [-1, 1]) {
        const f = s * (d || 1) * pose.step;
        const hip = [0.165 * s, bodyY, 0.444 * d - 0.065],
          knee = [0.199 * s, 0.563, 0.361 * d + (bird ? 0.172 : 0) + f * 0.42];
        const hock = [0.185 * s, 0.288, 0.507 * d - (bird ? 0.206 : 0) + f * 0.58];
        const toe = [0.179 * s, 0.093 + Math.max(0, f * 0.39), d * 0.465 + 0.032 + f];
        link(hip, knee, bird ? 0.184 : 0.13, 0.082, c, coat, 6);
        link(knee, hock, 0.086, 0.051, shade, coat, 5);
        link(hock, toe, 0.056, 0.049, shade, coat, 5);
        taper(toe[0], toe[1] - 0.091, toe[2] + 0.021, 0.081, 0.132, 0.069, 0.077, 0.111, shade, coat, 6);
        if (bird)
          for (let j = -1; j < 2; j++)
            link(
              toe,
              [toe[0] + j * 0.118, toe[1] - 0.068, toe[2] + 0.214 - 0.026 * Math.abs(j)],
              0.029,
              0,
              ivory,
            );
      }
      if (bird) {
        for (let i = 0; i < 5; i++) {
          const a = [s * (0.166 + 0.036 * i), 1.159, 0.287 - 0.096 * i];
          const b = [s * (0.313 + 0.024 * i), 1.013, -0.092 - 0.091 * i];
          tri(a, b, [s * 0.377, 0.836, -0.614 - 0.078 * i], i % 2 ? shade : highlight, 15);
          link(
            [s * 0.089, 1.106, -0.531],
            [s * (0.181 + i * 0.071), 1.373 - 0.126 * i, -1.265 + 0.098 * i],
            0.111,
            0,
            i % 2 ? shade : c,
            coat,
            4,
          );
        }
      } else if (!llama && s === 1) {
        let pivot = bone(rootJoint(0, 1.046, -0.622), 0, -0.496, Math.PI);
        for (let i = 0; i < 5; i++) {
          const next = bone(pivot, dog ? 0.193 : 0.257, 0.137, 0.121 + pose.step * 0.33);
          link(pivot.p, next.p, 0.171 - 0.028 * i, 0.142 - 0.028 * i, shade, coat, 5);
          pivot = next;
        }
      }
    }
  }
  const stem = rootJoint(0, bodyY + 0.098, 0.417);
  const rise = llama || bird;
  const neck = bone(stem, rise ? 0.536 : 0.392, (rise ? 1.134 : 0.827) + 0.113 * pose.step);
  const head = bone(
    neck,
    rise ? 0.435 : 0.363,
    (bird ? -0.192 : 0.188) + pose.wave * 0.035 - pose.attack * 0.49,
  );
  const gaze = bone(head, 0, rise ? -1.253 : -1.19);
  const muzzle = at(gaze, 0, -0.055, 0.277);
  link(stem.p, neck.p, llama ? 0.184 : 0.251, bird ? 0.096 : 0.159, c, coat, 7);
  link(neck.p, head.p, bird ? 0.103 : 0.166, bird ? 0.081 : 0.133, c, coat, 6);
  oval(...head.p, bird ? 0.137 : 0.177, 0.164, 0.191, c, coat, 7);
  link(at(gaze, 0, -0.019, 0.059), muzzle, 0.128, bird ? 0.018 : 0.081, bird ? 0xb58a46 : shade, coat, 6);
  for (const s of [-1, 1]) {
    if (!view)
      oval(...at(gaze, s * (bird ? 0.113 : 0.147), 0.054, 0.093), 0.028, 0.024, 0.021, 0x211c13, 0, 4);
    if (bird) {
      for (let j = 0; j < 4; j++) {
        const p = at(gaze, s * 0.039, 0.129, -0.047 * j);
        const q = at(gaze, s * (0.092 + 0.015 * j), 0.298 - 0.047 * j, -0.28 - 0.041 * j);
        link(p, q, 0.049, 0, j % 2 ? shade : highlight, coat, 4);
      }
    } else if (llama || dog) {
      link(
        at(gaze, 0.101 * s, 0.082, -0.049),
        at(gaze, s * (dog ? 0.219 : 0.167), dog ? 0.293 : 0.313, -0.107),
        0.068,
        0.011,
        shade,
        coat,
        6,
      );
    } else {
      link(at(gaze, 0.122 * s, 0.059, -0.041), at(gaze, s * 0.349, 0.342, -0.284), 0.074, 0, ivory, 0, 6);
      for (let i = 0; i < 5; i++) {
        const u = i / 5;
        link(
          at(head, s * 0.094, 0, -u * 0.66),
          at(head, s * (0.299 - u * 0.043), 0.047, -u * 0.661 - 0.168),
          0.074,
          0,
          highlight,
          coat,
          4,
        );
      }
    }
    if (ride) {
      const p = at(gaze, 0.176 * s, -0.021, 0.044);
      link(at(gaze, 0.127 * s, 0.131, -0.014), p, 0.015, 0.017, bridle, 3, 4);
      link(p, [s * 0.306, 1.498, 0.454], 0.014, 0.011, bridle, 3, 4);
      if (!view) link([s * 0.306, 1.498, 0.454], [s * 0.174, 1.896, 0.369], 0.012, 0.013, bridle, 3, 4);
    }
  }
  return true;
}
export function cameraSteed(g, item, tick, c, actor) {
  const body = mountBody(item),
    kind = mountKind(body);
  if (!kind || ['horse', 'nightmare', 'unicorn'].includes(kind)) return false;
  const phase = tick * (actor?.running ? 0.015 : 0.011);
  const p = motion(actor ?? {});
  const y =
    (kind === 'beetle' ? -2.199 : kind === 'scaled' || kind === 'hound' ? -2.373 : -2.625) +
    Math.sin(phase) * 0.018 +
    Math.abs(p.lift) * 0.25 -
    p.recoil * 0.043;
  const r = rig(
    g,
    Math.sin(phase * 0.5) * 0.021 + p.step * 0.034 - p.attack * 0.053,
    y,
    -0.294,
    Math.PI,
    1.067,
    true,
  );
  return drawSteed(r, { stride: 0.16 * Math.sin(phase), frame: 0 }, body, c, true, true);
}
