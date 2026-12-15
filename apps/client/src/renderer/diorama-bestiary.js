import { rig, tint } from './diorama-craft.js';
import { at, bone, motion, rootJoint } from './diorama-skeleton.js';

import { family } from './diorama-species.js';
import { amphibian, fowl, mammals, quadruped, scales } from './diorama-wildlife.js';
import { arthropod, shellScale } from './diorama-arthropods.js';
import { anomaly, revenant } from './diorama-haunts.js';
export { family as bestiaryKind };
const iv = 0xb6a78b,
  steel = 0x5c5a51,
  brass = 0xa97b3e,
  hide = 0x563526,
  ember = 0xfe842e;
const sides = [-1, 1];
const offset = (p, x, y, z) => [p[0] + x, p[1] + y, p[2] + z];
const edge = (a, b, t) => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];

function wings(r, base, shade, pose, scale, low) {
  const { link, tri } = r;
  const spar = tint(shade, 0.61);
  const flap = 0.168 * pose.wave + 0.46 * pose.attack + 0.24 * pose.step;
  for (const s of sides) {
    const shoulder = rootJoint(...offset(base, 0.184 * s, 0, 0));
    const arm = bone(shoulder, 0.792 * scale, 0.74 + flap, s * 1.94);
    const wrist = bone(arm, 0.823 * scale, -0.534, s * -0.286);
    link(shoulder.p, arm.p, 0.135 * scale, 0.078 * scale, spar, 0, 5);
    link(arm.p, wrist.p, 0.086 * scale, 0.051 * scale, spar, 0, 5);
    link(arm.p, at(arm, 0, 0.24 * scale, 0.109 * scale), 0.067 * scale, 0, iv);
    const heel = offset(base, 0.18 * s, -0.322 * scale, -0.38 * scale);
    const membrane = tint(shade, 0.82);
    tri(arm.p, shoulder.p, heel, membrane, 15);
    tri(arm.p, heel, wrist.p, tint(membrane, 1.116), 15);
    let previous = heel;
    // Finger bones share a pivot and rotate with the forelimb. Each panel
    // has an inset free edge and a separate corrugation toward the wrist.
    for (let i = 0; i < 5; i++) {
      const span = (1.68 - i * 0.107) * scale;
      const finger = bone(wrist, span, -0.43 - i * 0.043, s * (2.306 - i * 0.38));
      const point = finger.p;
      const dip = edge(edge(previous, point, 0.49), wrist.p, 0.13);
      const crest = edge(dip, wrist.p, 0.49);
      crest[1] += 0.08 * scale;
      const col = tint(shade, 0.765 + 0.176 * (i % 2));
      tri(wrist.p, previous, crest, col, 15);
      tri(previous, dip, crest, tint(col, 0.953), 15);
      tri(dip, point, crest, tint(col, 0.785), 15);
      tri(crest, point, wrist.p, tint(col, 0.89), 15);
      link(wrist.p, point, scale * 0.039, scale * 0.008, spar, 0, low ? 3 : 4);
      if (!low) link(point, at(finger, 0, -0.05 * scale, 0.134 * scale), 0.024 * scale, 0, iv, 0, 4);
      previous = point;
    }
  }
}
function horn(r, a, b, c, radius, col, n = 5) {
  r.link(a, b, radius, radius * 0.61, tint(col, 0.73), 0, n);
  r.link(b, c, radius * 0.614, 0, col, 0, n);
}
// Folded wings sit behind the cape while on foot. Use the same joint
// chain as large winged creatures, at the shorter player wingspan.
export function gargoyleFeatures(r, pose, skin, hornColor, near) {
  wings(r, [0, 1.325, -0.164], tint(skin, 0.804), pose, 0.424, true);
  for (const s of sides) {
    horn(
      r,
      [s * 0.06, 1.655, -0.006],
      [s * 0.14, 1.748, -0.062],
      [s * 0.102, 1.858, -0.142],
      0.043,
      hornColor,
    );
    if (!near) continue;
    r.tri(
      [s * 0.095, 1.63, 0.091],
      [s * 0.051, 1.535, 0.097],
      [s * 0.152, 1.555, -0.009],
      tint(skin, 0.887),
      17,
    );
    r.link([s * 0.041, 1.515, 0.113], [s * 0.043, 1.555, 0.131], 0.009, 0, iv, 0, 4);
  }
}
function dragon(r, m, pose, low) {
  const { link, oval, tri, quad } = r,
    { attack, step, wave, recoil } = pose;
  const scales =
    m.color ??
    {
      12: 0x897865,
      59: 0x71503d,
      60: 0x655943,
      61: 0x47604d,
      104: 0x847c63,
      106: 0x403844,
      180: 0xa8adac,
      197: 0x8c362c,
    }[m.body] ??
    0x405342;
  const ridge = tint(scales, 0.51),
    belly = 0x948267;
  const root = rootJoint(0, 1.045 + wave * 0.026 + Math.abs(step) * 0.17, 0);
  const chest = bone(root, 0.642, 0.327 + recoil * 0.35);
  const throat = bone(chest, 0.658, 0.71 - attack * 0.491);
  const brow = bone(throat, 0.584, -0.858 - attack * 0.094, 0.119 * wave);
  const skull = bone(brow, 0.175, -0.36 + recoil * 0.536);
  const muzzle = at(skull, 0, -0.017, 0.568);
  const chin = bone(skull, 0.547, -0.149 - attack * 0.418);
  link(root.p, chest.p, 0.468, 0.482, scales, 26, 8);
  oval(...root.p, 0.484, 0.443, 0.744, scales, 26, 7);
  link(chest.p, throat.p, 0.44, 0.279, scales, 26, 7);
  link(throat.p, brow.p, 0.295, 0.185, scales, 26, 6);
  oval(...skull.p, 0.298, 0.249, 0.373, scales, 26, 7);
  link(skull.p, muzzle, 0.208, 0.113, scales, 26, 7);
  link(at(skull, 0, -0.129, 0.024), at(chin, 0, -0.14, 0), 0.161, 0.069, ridge, 26, 6);
  if (!low) {
    // Each run of overlapping belly plates follows the lower normal
    // of its parent bone, including the throat when the neck arches.
    for (const [a, b, size, endSize] of [
      [root, chest, 0.476, 0.489],
      [chest, throat, 0.455, 0.289],
      [throat, brow, 0.3, 0.196],
    ]) {
      const length = Math.hypot(...b.p.map((q, i) => q - a.p[i]));
      for (let i = 0; i < 5; i++) {
        const point = (u, side) => {
          const radius = size + (endSize - size) * u;
          return at(b, side * radius * 0.701, -radius * (side ? 0.796 : 1.074), (u - 1) * length);
        };
        const t = i * 0.2;
        const cape = tint(belly, 0.81 + 0.12 * (i % 2));
        for (const s of sides) {
          const a0 = point(t, 0),
            b0 = point(t, s);
          const a1 = point(t + 0.198, 0),
            b1 = point(t + 0.198, s);
          quad(a0, b0, b1, a1, cape, 26);
          tri(a0, b0, offset(a0, 0, -0.013, 0.028), tint(cape, 0.64), 26);
        }
        const radius = size + (endSize - size) * t;
        const crest = at(b, 0, radius * 0.79, (t - 1) * length);
        const spike = at(b, 0, radius * 1.41 + 0.082, (t - 1) * length - 0.096);
        link(crest, spike, 0.066, 0, i % 2 ? tint(iv, 0.759) : iv, 0, 5);
      }
    }
    // A solid palate prevents holes when looking straight into a roar.
    link(at(skull, 0, -0.092, 0.176), at(chin, 0, -0.069, -0.041), 0.108, 0.049, 0x632923, 17, 6);
    link(at(skull, 0, 0.151, 0.231), at(skull, 0, 0.153, 0.501), 0.078, 0.041, tint(scales, 1.142), 26, 6);
    link(at(skull, 0, 0.121, 0.459), at(skull, 0, 0.241, 0.413), 0.036, 0, iv, 0, 5);
    oval(...throat.p, 0.289, 0.313, 0.294, scales, 26, 7);
    oval(...chest.p, 0.463, 0.384, 0.456, scales, 26, 7);
  }
  for (const s of sides) {
    horn(
      r,
      at(skull, s * 0.179, 0.112, -0.067),
      at(skull, s * 0.284, 0.297, -0.288),
      at(skull, s * 0.313, 0.517, -0.591),
      0.086,
      iv,
    );
    const eye = at(skull, s * 0.244, 0.051, 0.165);
    if (!low) {
      // A sweep of small horns and a cheek frill to frame the eyes.
      for (let i = 0; i < 3; i++) {
        const a = at(skull, s * 0.217, 0.06 - i * 0.064, 0.004 - i * 0.04);
        const b = at(skull, s * (0.42 + 0.034 * i), 0.176 - 0.121 * i, -0.309 - 0.057 * i);
        const d = at(skull, s * 0.284, -0.014 - 0.061 * i, -0.034);
        tri(a, b, d, tint(scales, 0.82 + i * 0.152), 26);
        link(a, b, 0.055 - i * 0.007, 0, i ? ridge : iv, i ? 26 : 0, 5);
      }
      const brow = at(skull, 0.267 * s, 0.12, 0.128);
      link(brow, at(skull, 0.183 * s, 0.068, 0.271), 0.052, 0.023, tint(scales, 1.26), 26, 5);
      tri(brow, at(skull, 0.237 * s, 0.21, -0.162), at(skull, 0.275 * s, 0.006, 0.02), ridge, 26);
      for (let j = 0; j < 3; j++) {
        const q = at(chin, s * (0.089 + 0.012 * j), -0.106, -0.047 - 0.072 * j);
        link(q, offset(q, -0.014 * s, 0.064, 0), 0.014, 0, iv, 0, 4);
      }
    }
    link(at(skull, s * 0.224, 0.003, 0.132), eye, 0.029, 0.041, ember, 1, 5);
    tri(
      at(skull, s * 0.237, 0.033, 0.223),
      at(skull, s * 0.275, 0.075, 0.106),
      at(skull, s * 0.239, 0.281, -0.28),
      ridge,
    );
    tri(
      at(skull, s * 0.076, 0.048, 0.565),
      at(skull, s * 0.116, 0.03, 0.521),
      at(skull, s * 0.089, 0.093, 0.481),
      0x241d17,
    );
    if (!low)
      for (let i = 0; i < 5; i++) {
        const p = at(skull, s * (0.168 - i * 0.011), -0.076, 0.205 + i * 0.076);
        link(p, offset(p, -0.016 * s, -(i === 3 ? 0.101 : 0.065), 0.016), 0.021, 0, iv, 0, 4);
      }
    for (const d of sides) {
      const f = s * d * step,
        front = d > 0;
      const hip = [0.274 * s, root.p[1], front ? 0.489 : -0.343];
      const knee = [s * 0.447, 0.691, d * 0.364 + 0.21 * (front ? -1 : 1) + f * 0.38];
      const foot = [s * 0.43, 0.115 + Math.max(0, f * 0.618), d * 0.587 + f];
      if (!low) {
        oval(...hip, front ? 0.219 : 0.274, front ? 0.247 : 0.305, front ? 0.193 : 0.239, scales, 26, 5);
        oval(...knee, 0.154, 0.151, 0.148, tint(scales, 0.84), 26, 5);
      }
      link(hip, knee, front ? 0.196 : 0.249, 0.147, scales, 26, low ? 4 : 6);
      link(knee, foot, 0.156, 0.096, ridge, 26, low ? 4 : 6);
      oval(...foot, 0.153, 0.115, 0.189, scales, 26, low ? 4 : 5);
      if (!low)
        for (let j = -1; j <= 1; j++) {
          const p = offset(foot, j * 0.092, -0.041, 0.07);
          link(p, offset(p, 0.055 * j, -0.074, 0.22 - 0.034 * Math.abs(j)), 0.053, 0, iv, 0, 4);
        }
    }
  }
  let last = bone(root, 0, 0.38, Math.PI);
  for (let i = 0; i < 9; i++) {
    const next = bone(last, 0.383, i < 4 ? -0.163 : 0.154, 0.113 + 0.125 * Math.sin(i * 0.72 + wave));
    const width = 0.353 - i * 0.037;
    link(last.p, next.p, width, Math.max(0.011, width - 0.037), scales, 26, low ? 4 : 6);
    if (!low)
      link(
        at(next, 0, width * 0.709, 0),
        at(next, 0, 0.065 + width * 1.437, 0.121),
        width * 0.27,
        0,
        iv,
        0,
        4,
      );
    last = next;
  }
  wings(r, chest.p, scales, pose, 1.139, low);
}
function skull(r, p, skin, low) {
  const { link, taper, tri } = r;
  const [x, y, z] = p;
  taper(x, y - 0.054, z, 0.114, 0.133, 0.125, 0.132, 0.11, skin, 0, 7);
  taper(x, y + 0.056, z, 0.125, 0.132, 0.078, 0.092, 0.057, skin, 0, 7);
  taper(x, y - 0.153, z + 0.056, 0.065, 0.054, 0.084, 0.093, 0.099, skin, 0, 6);
  for (const s of sides) {
    const a = offset(p, s * 0.017, 0.011, 0.134),
      b = offset(p, s * 0.09, 0.03, 0.099);
    tri(a, b, offset(p, 0.061 * s, -0.057, 0.128), 0x181513);
    tri(a, b, offset(p, 0.076 * s, 0.044, 0.126), 0x34261c);
    if (!low) {
      link(offset(p, s * 0.061, 0, 0.116), offset(p, s * 0.063, -0.021, 0.132), 0.012, 0.013, 0x71d2c0, 1, 4);
      for (let i = 0; i < 3; i++) {
        link(
          offset(p, s * (0.012 + i * 0.021), -0.093, 0.134),
          offset(p, s * (0.013 + i * 0.021), -0.123, 0.14 - i * 0.007),
          0.009,
          0.008,
          iv,
          0,
          4,
        );
      }
    }
    tri(
      offset(p, 0, -0.039, 0.146),
      offset(p, 0.021 * s, -0.079, 0.147),
      offset(p, 0, -0.081, 0.146),
      0x2b2218,
    );
  }
}

function brute(r, m, pose, low, kind) {
  const { link, oval, taper, tri, quad } = r,
    { attack, step, wave, recoil } = pose;
  const giant = kind === 'ogre' || kind === 'ettin',
    minotaur = kind === 'minotaur',
    rat = kind === 'ratman',
    lizard = kind === 'lizardman',
    golem = kind === 'golem',
    ape = kind === 'ape',
    harpy = kind === 'harpy',
    gargoyle = kind === 'gargoyle';
  const bones = kind === 'skeleton',
    demon = kind === 'demon',
    troll = kind === 'troll' || ape || giant || minotaur;
  const skin =
    m.color ??
    {
      goblin: 0x758245,
      minotaur: 0x744a37,
      ratman: 0x6a5246,
      lizardman: 0x617549,
      ogre: 0x987251,
      ettin: 0x836141,
      ape: 0x514138,
      golem: 0x696460,
      gargoyle: 0x6a6661,
      harpy: 0x9d764d,
    }[kind] ??
    (bones
      ? iv
      : demon
        ? m.body === 43
          ? 0x536477
          : 0x7e3327
        : troll
          ? m.body === 55
            ? 0x657077
            : 0x606244
          : 0x657147);
  const neckShade = tint(skin, 0.786),
    shadow = tint(skin, 0.616);
  const kneeHeight = troll ? 0.433 : 0.472;
  const base = rootJoint(0, troll ? 0.741 : 0.852, 0);
  const hips = bone(base, 0, 1.67 + recoil * 0.35);
  const waist = bone(hips, 0.264, -0.118);
  const spine = bone(waist, troll ? 0.358 : 0.312, troll ? -0.449 : -0.123 - attack * 0.22);
  const head = bone(spine, bones ? 0.224 : 0.183, troll ? -0.628 : -0.21 + wave * 0.081);
  const front = bone(head, 0, -1.237 + (troll ? 0.698 : 0.0));
  const width = bones ? 0.17 : troll ? 0.362 : demon ? 0.313 : 0.265;
  if (bones) {
    link(base.p, spine.p, 0.039, 0.037, iv, 0, 5);
    taper(0, base.p[1] - 0.041, 0, 0.139, 0.076, 0.155, 0.095, 0.102, neckShade, 0, 7);
    const count = low ? 3 : 6;
    for (let j = 0; j < count; j++) {
      const p = edge(waist.p, spine.p, j / (count - 1));
      const radius = 0.116 + 0.064 * Math.sin(0.28 + (j / count) * 2.88);
      for (const s of sides) {
        const q = offset(p, s * radius, -0.011, 0);
        link(p, q, 0.021, 0.015, skin, 0, low ? 3 : 4);
        link(q, offset(p, 0.012 * s, -0.035, 0.112), 0.017, 0.012, tint(skin, 0.93), 0, low ? 3 : 4);
      }
    }
    skull(r, head.p, skin, low);
  } else {
    link(base.p, waist.p, 0.188, 0.18, neckShade, 0, 7);
    link(waist.p, spine.p, 0.18, width * 0.892, skin, 0, 7);
    oval(...offset(spine.p, 0, -0.055, -0.065), width + 0.034, 0.203, 0.208, neckShade, 0, low ? 5 : 7);
    if (gargoyle || harpy) {
      wings(
        r,
        offset(spine.p, 0, 0.039, -0.149),
        harpy ? 0x805837 : 0x59534a,
        pose,
        harpy ? 0.641 : 0.513,
        true,
      );
      if (!low && harpy)
        for (const s of sides)
          for (let i = 0; i < 8; i++) {
            const p = offset(spine.p, 0.379 * s, 0.122, -0.214);
            const q = offset(
              p,
              s * (0.337 + i * 0.116),
              0.055 + i * 0.024 + wave * 0.082,
              -0.891 + 0.064 * i,
            );
            link(p, q, 0.064, 0.016, i % 2 ? neckShade : shadow, 27, 5);
          }
    }
    if (kind === 'ettin') {
      head.p[0] = -0.138;
      const other = offset(head.p, 0.294, -0.017, -0.089 + 0.043 * wave);
      oval(...other, 0.168, 0.184, 0.146, neckShade, 17, 6);
      oval(...offset(other, 0, -0.106, 0.102), 0.149, 0.101, 0.117, skin, 17, 5);
      link(spine.p, other, 0.098, 0.071, skin, 17, 5);
      for (const s of sides) {
        const eye = offset(other, 0.063 * s, 0.018, 0.116);
        link(eye, offset(eye, 0.037 * s, 0.018, 0.009), 0.021, 0.017, 0xcca150, 1, 4);
        link(offset(other, s * 0.124, 0.016, 0), offset(other, s * 0.214, 0.056, -0.056), 0.067, 0, skin, 17);
      }
    }
    if (kind === 'headless') {
      taper(spine.p[0], spine.p[1], spine.p[2], 0.133, 0.096, 0.088, 0.087, 0.07, neckShade, 17, 6);
    } else if (golem) {
      const p = head.p;
      taper(p[0], p[1] - 0.136, p[2], 0.174, 0.134, 0.184, 0.144, 0.288, skin, 4, 6);
      link(offset(p, -0.096, 0.037, 0.14), offset(p, 0.096, 0.037, 0.14), 0.022, 0.022, 0xf3922d, 1, 4);
      for (const s of sides)
        r.block(s * 0.287, spine.p[1] - 0.112, spine.p[2], 0.265, 0.28, 0.317, neckShade, 4);
      r.block(0, base.p[1] + 0.17, 0.071, 0.451, 0.322, 0.369, skin, 4);
      if (!low)
        for (let i = 0; i < 4; i++)
          r.block(0, base.p[1] + 0.212 + i * 0.07, 0.251, 0.277, 0.022, 0.021, 0xd78d3e, 1);
    } else {
      oval(...head.p, troll ? 0.178 : 0.15, 0.17, 0.146, skin, 0, 7);
      const jaw = at(front, 0, -0.094, 0.126);
      oval(...jaw, troll ? 0.173 : 0.127, 0.118, 0.123, neckShade, 0, 6);
      link(at(front, 0, 0.013, 0.114), at(front, 0, -0.063, troll ? 0.301 : 0.212), 0.042, 0.059, skin, 0, 5);
      if (rat || lizard || minotaur || harpy) {
        const nose = at(front, 0, -0.078, harpy ? 0.356 : lizard ? 0.427 : 0.369);
        const muzzle = harpy ? 0 : minotaur ? 0.099 : rat ? 0.029 : 0.056;
        link(head.p, nose, 0.156, muzzle, harpy ? brass : neckShade, lizard ? 26 : 27, 6);
        if (!harpy) oval(...nose, muzzle + 0.009, muzzle * 0.84 + 0.011, 0.048, shadow, 0, 4);
        if (rat || lizard) {
          let p = bone(base, 0, -0.881, Math.PI);
          for (let i = 0; i < 6; i++) {
            const q = bone(p, 0.267, 0.136, 0.204 + 0.083 * wave + 0.046 * step);
            const width = (lizard ? 0.165 : 0.061) * (1 - i / 6);
            link(
              p.p,
              q.p,
              width,
              Math.max(0.009, width - 0.026),
              rat ? 0x92674e : neckShade,
              lizard ? 26 : 17,
              low ? 4 : 6,
            );
            if (!low && lizard) link(p.p, at(q, 0, width + 0.087, 0.034), width * 0.476, 0, iv, 0, 4);
            p = q;
          }
        }
      }
      if (demon) wings(r, offset(spine.p, 0, 0.041, -0.173), 0x652921, pose, 0.716, low);
      for (const s of sides) {
        const a = at(front, 0.027 * s, 0.036, 0.142),
          b = at(front, 0.143 * s, 0.077, 0.081);
        tri(a, b, at(front, 0.083 * s, -0.013, 0.143), 0x201e18);
        link(a, b, 0.034, 0.023, neckShade, 0, 5);
        link(
          at(front, s * 0.057, 0.002, 0.147),
          at(front, s * 0.098, 0.022, 0.13),
          0.011,
          0.019,
          demon ? 0xf66b26 : 0xddbd56,
          1,
          4,
        );
        if (minotaur) {
          horn(
            r,
            at(front, 0.128 * s, 0.046, -0.036),
            at(front, 0.359 * s, 0.145, 0.041),
            at(front, 0.474 * s, 0.376, 0.129),
            0.092,
            iv,
          );
          if (!low)
            for (let i = 0; i < 5; i++) {
              const p = at(front, 0.143 * s, 0.103 - 0.041 * i, -0.039 - 0.049 * i);
              link(p, offset(p, 0.107 * s, -0.138, -0.171), 0.087, 0, shadow, 27);
            }
        } else if (rat) {
          oval(...at(front, 0.139 * s, 0.109, -0.067), 0.087, 0.077, 0.034, 0x9e775b, 17, low ? 4 : 5);
          if (!low)
            for (let i = -1; i < 2; i++) {
              const p = at(front, 0.067 * s, -0.094, 0.254);
              tri(p, offset(p, 0.014 * s, 0.011, 0.036), offset(p, 0.147 * s, 0.053 * i, 0.037), iv);
            }
        } else if (harpy || ape) {
          link(
            at(front, 0.085 * s, -0.038, 0.106),
            at(front, 0.117 * s, -0.141, 0.089),
            0.039,
            0,
            shadow,
            17,
            4,
          );
        } else if (demon || gargoyle)
          horn(
            r,
            at(front, 0.108 * s, 0.084, 0),
            at(front, 0.246 * s, 0.168, -0.112),
            at(front, 0.212 * s, 0.38, -0.293),
            0.068,
            iv,
          );
        else {
          link(
            at(front, 0.103 * s, -0.009, 0.008),
            at(front, 0.269 * s, 0.046, -0.113),
            0.063,
            0.009,
            skin,
            0,
            5,
          );
          const tooth = offset(jaw, 0.086 * s, -0.026, 0.082);
          link(tooth, offset(tooth, 0.023 * s, troll ? 0.096 : 0.135, 0.037), 0.031, 0, iv, 0, 5);
        }
      }
      if (!low && !ape && !giant) {
        for (let i = 0; i < 7; i++) {
          const c = offset(head.p, 0.018 * Math.sin(i), 0.135 - 0.008 * i * i, -0.028 * i);
          link(c, offset(c, 0, 0.093 + 0.021 * i, -0.11), 0.043, 0, demon ? iv : 0x302a1e, 0, 4);
        }
      }
    }
  }
  if (kind !== 'headless') link(spine.p, head.p, bones ? 0.043 : 0.127, bones ? 0.034 : 0.09, skin, 0, 5);
  if (giant || ape)
    oval(...offset(waist.p, 0, 0.03, 0.044), 0.309, 0.364, 0.241, skin, ape ? 27 : 17, low ? 5 : 7);
  if (!ape && !golem && (!bones || m.body === 57)) {
    taper(0, base.p[1] - 0.022, 0, 0.235, 0.184, 0.236, 0.181, 0.102, hide, 3, 7);
    for (let i = 0; i < 8; i++) {
      const point = (j, w, h) => [Math.sin(j * 0.7854) * w, base.p[1] + h, Math.cos(j * 0.7854) * w * 0.85];
      tri(
        point(i - 0.64, 0.216, 0.031),
        point(i + 0.64, 0.216, 0.031),
        point(i, 0.301, -0.222 + 0.027 * Math.sin(i * 15)),
        i % 2 ? hide : 0x3e2e22,
        15,
      );
    }
    if (!low) oval(0, base.p[1] + 0.027, 0.179, 0.061, 0.061, 0.03, brass, 16, 5);
  }
  for (const s of sides) {
    const hip = offset(base.p, 0.124 * s, 0, 0);
    const knee = [s * (troll ? 0.222 : 0.147), kneeHeight, 0.071 + s * step * 0.57];
    const ankle = [s * (troll ? 0.243 : 0.154), 0.105 + Math.max(0, step * s * 0.25), s * step];
    link(hip, knee, bones ? 0.032 : 0.129, bones ? 0.029 : 0.086, skin, 0, 5);
    link(knee, ankle, bones ? 0.028 : 0.099, bones ? 0.023 : 0.069, bones ? skin : neckShade, 0, 5);
    if (bones && !low)
      link(offset(knee, s * 0.046, -0.039, 0.009), offset(ankle, s * 0.028, 0, 0), 0.014, 0.011, iv, 0, 4);
    oval(
      ...offset(ankle, 0, -0.023, 0.061),
      bones ? 0.067 : 0.112,
      0.075,
      0.169,
      bones ? skin : shadow,
      0,
      5,
    );
    if (!low) oval(...knee, bones ? 0.046 : 0.093, 0.077, 0.084, bones ? skin : hide, 0, 5);
    const shoulder = rootJoint(...offset(spine.p, s * width, 0.026, 0));
    const forward = attack * (s === 1 ? 1.26 : 0.618) - step * s;
    const elbow = bone(shoulder, troll ? 0.481 : 0.365, -1.17 + forward, 0.711 * s);
    const fist = bone(elbow, troll ? 0.461 : 0.326, 0.417 + attack * 0.634, -0.756 * s);
    link(shoulder.p, elbow.p, bones ? 0.03 : 0.117, bones ? 0.022 : 0.093, skin, 0, low ? 4 : 6);
    link(
      elbow.p,
      fist.p,
      bones ? 0.027 : 0.126,
      bones ? 0.013 : 0.061,
      bones ? skin : neckShade,
      0,
      low ? 4 : 6,
    );
    if (golem) {
      oval(...fist.p, 0.159, 0.178, 0.184, skin, 4, 5);
      if (!low) link(elbow.p, fist.p, 0.161, 0.143, neckShade, 4, 4);
    }
    if (bones && !low) {
      link(offset(elbow.p, s * 0.04, 0, 0), offset(fist.p, s * 0.026, 0, 0), 0.018, 0.011, iv, 0, 4);
      link(spine.p, shoulder.p, 0.031, 0.042, iv, 0, 5);
    }
    const plated = (kind === 'orc' || m.body === 57 || demon || minotaur) && (!low || s > 0);
    if (plated) {
      const p = shoulder.p;
      oval(...p, 0.163, 0.119, 0.162, steel, 16, low ? 5 : 6);
      if (!low) {
        taper(p[0], p[1] - 0.059, p[2], 0.173, 0.169, 0.164, 0.163, 0.031, brass, 16, 7, 0, 0, 0);
        for (let i = 0; i < 3; i++) {
          const spike = offset(p, 0.063 * s, 0.054, 0.096 * (i - 1));
          link(spike, offset(spike, 0.093 * s, 0.116 + 0.047 * (i === 1), 0.072 * (i - 1)), 0.039, 0, iv);
        }
        link(
          edge(elbow.p, fist.p, 0.37),
          edge(elbow.p, fist.p, 0.89),
          bones ? 0.052 : 0.118,
          bones ? 0.031 : 0.094,
          hide,
          3,
          6,
        );
      }
    } else if (!bones) oval(...shoulder.p, 0.153, 0.143, 0.151, skin, 0, low ? 4 : 6);
    oval(...fist.p, bones ? 0.041 : 0.083, 0.077, 0.081, skin, 0, low ? 4 : 5);
    if (!low)
      for (let i = -1; i <= 1; i++)
        link(
          at(fist, 0.041 * i, 0, 0.028),
          at(fist, 0.047 * i, -0.053, 0.14),
          0.022,
          0.009,
          demon ? iv : neckShade,
          0,
          4,
        );
  }
  if (!low && kind === 'orc') {
    const a = offset(spine.p, -0.166, 0.164, 0.067);
    const b = offset(base.p, 0.149, 0.061, 0.157);
    quad(a, offset(a, -0.087, -0.037, 0), offset(b, -0.064, -0.037, 0.031), b, hide, 3);
  }
}
function elemental(r, m, pose, low) {
  const { link, oval, tri } = r;
  const kind = m.body,
    fire = kind === 15 || kind === 720 || kind === 131,
    fluid = [13, 16, 158, 159, 162, 164].includes(kind);
  const c =
    m.color ??
    {
      13: 0xa3b7c1,
      14: 0x766046,
      15: 0xef7924,
      16: 0x387997,
      131: 0xe98e3e,
      158: 0x668442,
      159: 0x8e3023,
      161: 0x92b2c1,
      162: 0x558043,
      163: 0xc2c9c1,
      164: 0x7971bb,
      166: 0xb28949,
      300: 0xb6adc0,
      720: 0xc34a27,
    }[kind] ??
    0x726856;
  const mat = fire ? 18 : fluid ? 16 : 4;
  const core = rootJoint(0, 1.143 + 0.075 * pose.wave, 0);
  const chest = bone(core, 0.445, 1.48 - pose.attack * 0.354);
  const head = bone(chest, 0.372, -0.245);
  link(core.p, chest.p, 0.263, 0.421, tint(c, 0.775), mat, 7);
  oval(...head.p, 0.227, 0.232, 0.223, c, mat, 6);
  const ring = low ? 8 : 16;
  for (let i = 0; i < ring; i++) {
    const h = i / ring;
    const a = 13 * h + pose.wave + 7 * pose.step;
    const u = Math.sin(a),
      v = Math.cos(a),
      r = 0.053 + h * 0.282;
    const p = [r * u, 0.15 + h * 1.21 + 0.047 * pose.turn, r * v];
    const t = tint(c, 0.718 + 0.344 * h);
    if (fluid || fire) {
      const q = offset(p, 0.381 * v, 0.279, -0.381 * u);
      tri(p, q, offset(p, -0.13 * u, 0.331, -0.13 * v), t, mat);
      tri(
        p,
        offset(q, -0.171 * u, -0.08, -0.171 * v),
        offset(p, -0.051 * u, -0.14, -0.051 * v),
        tint(t, 1.19),
        mat,
      );
      link(p, offset(q, -0.051 * u, 0.109, -0.051 * v), 0.069 + h * 0.073, 0, t, mat, 4);
    } else {
      const s = 0.068 + h * 0.119;
      link(offset(p, 0, -s, 0), offset(p, 0.25 * s, s * 0.69, 0.21 * s), s * 0.62, s, t, mat, 5);
      link(offset(p, 0.25 * s, s * 0.69, 0.21 * s), offset(p, 0, s, 0), s, 0, t, mat, 5);
    }
  }
  for (const s of sides) {
    const shoulder = rootJoint(...offset(chest.p, s * 0.457, 0, 0));
    const arm = bone(shoulder, 0.391, -0.91 + pose.attack, 0.41 * s);
    const hand = bone(arm, 0.413, 0.629 + pose.attack * 0.471, -0.53 * s);
    link(shoulder.p, arm.p, 0.172, 0.074, c, mat, 5);
    link(arm.p, hand.p, 0.131, 0.163, c, mat, 5);
    for (const p of [shoulder, hand]) oval(...p.p, 0.219, 0.228, 0.201, tint(c, 0.931), mat, low ? 4 : 6);
    link(
      offset(head.p, 0.036 * s, 0.017, 0.19),
      offset(head.p, 0.131 * s, 0.071, 0.139),
      0.027,
      0.025,
      fire ? 0xffdda0 : 0xe1eccc,
      1,
    );
  }
  for (let i = 0; i < (low ? 5 : 12); i++) {
    const x = i % 2 ? 1 : -1;
    const p = offset(chest.p, Math.sin(i * 7.911) * 0.344, 0.141, Math.cos(i * 7.911) * 0.241);
    const b = offset(p, x * 0.163, 0.291 + 0.116 * Math.sin(i + pose.wave), -0.113);
    link(p, b, 0.095, 0, tint(c, 0.87 + 0.294 * Math.sin(i)), mat, 4);
    if (!low && (fire || fluid)) link(b, offset(b, x * 0.05, 0.236, -0.116), 0.047, 0, c, mat, 4);
  }
}
function serpent(r, m, pose, low) {
  const { link, oval } = r;
  const skin = m.color ?? (m.body === 92 ? 0x8d9394 : 0x5c6645);
  let base = rootJoint(0.37, 0.061, -1.563);
  const segments = low ? 9 : 16;
  for (let i = 0; i < segments; i++) {
    const t = i / segments,
      angle = 6.28 * t + pose.wave * 0.31 + pose.step;
    const next = bone(base, 2.1 / segments, t > 0.641 ? 0.132 : 0, 0.281 * Math.sin(angle));
    link(base.p, next.p, 0.025 + 0.124 * t, 0.033 + 0.124 * t, tint(skin, 0.87 + (i % 2) * 0.13), 0, 6);
    base = next;
  }
  oval(...base.p, 0.142, 0.119, 0.204, skin, 0, 7);
  for (const s of sides) oval(...offset(base.p, s * 0.09, 0.061, 0.11), 0.021, 0.021, 0.022, ember, 1, 4);
}

const sizes = {
  dragon: 1.324,
  troll: 1.436,
  demon: 1.338,
  golem: 1.351,
  ogre: 1.532,
  ettin: 1.399,
  ape: 1.08,
  gargoyle: 1.061,
  goblin: 0.681,
  ratman: 0.917,
  minotaur: 1.306,
  lizardman: 1.144,
  hydra: 1.171,
};
const individual = {
  46: 1.481,
  52: 0.418,
  60: 0.926,
  61: 0.926,
  62: 0.891,
  74: 0.644,
  81: 0.369,
  82: 0.538,
  90: 1.22,
  129: 0.827,
  150: 1.392,
  180: 1.452,
  189: 1.284,
  192: 0.561,
  202: 0.816,
  206: 0.573,
  221: 1.361,
  287: 0.691,
  718: 0.479,
  732: 0.581,
  778: 0.58,
  1290: 1.584,
  1291: 1.229,
  1415: 1.335,
  1417: 0.935,
  1419: 0.935,
  1422: 0.935,
};
const shells = new Set(['spider', 'terathan', 'crab', 'scorpion', 'ant', 'beetle']);
const birds = new Set(['bird', 'bat', 'chicken']);
const reptiles = new Set(['reptile', 'hydra', 'toad', 'walrus', 'dolphin']);
const ghosts = new Set(['mummy', 'lich', 'wraith', 'zombie']);
const oddities = new Set(['mimic', 'gazer', 'tentacle', 'slime', 'treant']);
export function drawBestiary(g, m, low = false, kind = m.species ?? family(m.body)) {
  const scale =
    (shells.has(kind)
      ? shellScale[m.body]
      : mammals[kind] || birds.has(kind)
        ? scales[m.body]
        : individual[m.body]) ??
    sizes[kind] ??
    1;
  const r = rig(g, m.x, m.y, m.z, Math.PI - ((m.dir ?? 0) * Math.PI) / 4, scale, true);
  const pose = motion(m);
  if (mammals[kind]) quadruped(r, m, pose, low, kind);
  else if (birds.has(kind)) fowl(r, m, pose, low, kind);
  else if (reptiles.has(kind)) amphibian(r, m, pose, low, kind);
  else if (shells.has(kind)) arthropod(r, m, pose, low, kind);
  else if (ghosts.has(kind)) revenant(r, m, pose, low, kind, skull);
  else if (oddities.has(kind)) anomaly(r, m, pose, low, kind);
  else if (kind === 'dragon') dragon(r, m, pose, low);
  else if (kind === 'serpent') serpent(r, m, pose, low);
  else if (kind === 'elemental') elemental(r, m, pose, low);
  else if (kind === 'wisp' || !kind) {
    const c = m.color ?? (m.body === 165 ? 0x965ea9 : 0x89e2f1);
    const h = 1.169 + pose.wave * 0.137;
    r.oval(0, h, 0, 0.187, 0.246, 0.191, c, 18);
    for (let i = 0; i < 6; i++)
      r.oval(
        0.294 * Math.cos(i + pose.turn),
        h - 0.318 + i * 0.096,
        0.291 * Math.sin(i + pose.turn),
        0.038,
        0.052,
        0.038,
        0xdfffff,
        1,
        4,
      );
  } else brute(r, m, pose, low, kind);
  return true;
}
