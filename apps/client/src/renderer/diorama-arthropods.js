import { tint } from './diorama-craft.js';
import { bone, at, rootJoint } from './diorama-skeleton.js';
import { bodyShape, shellShapes } from './diorama-fauna.js';

const sides = [-1, 1],
  ivory = 0xd6c6a9;
const offset = (p, x, y, z) => [p[0] + x, p[1] + y, p[2] + z];
const colours = {
  11: 0x342928,
  20: 0x829da8,
  28: 0x56352a,
  48: 0x694736,
  157: 0x302b2f,
  244: 0x3e5855,
  714: 0x665f50,
  717: 0x936b36,
  735: 0x643a37,
  736: 0x59412e,
  737: 0x35312d,
  738: 0xa94e24,
  805: 0x392c23,
  806: 0x302927,
  807: 0x272324,
  1511: 0x98603c,
};
export const shellScale = {
  11: 1.101,
  20: 1.073,
  48: 0.812,
  70: 0.911,
  71: 0.864,
  72: 1.116,
  152: 1.161,
  157: 0.938,
  173: 1.234,
  244: 0.985,
  302: 0.528,
  308: 0.458,
  735: 1.599,
  736: 0.736,
  737: 1.056,
  781: 0.712,
  782: 0.84,
  783: 1.199,
  805: 0.734,
  806: 0.866,
  807: 1.153,
  1424: 0.468,
  1511: 0.577,
};
function stinger(r, root, c, pose, low, mat) {
  const { link, oval } = r;
  let p = bone(root, 0, 0.257, Math.PI + 0.103 * pose.wave);
  for (let i = 0; i < 7; i++) {
    const q = bone(
      p,
      0.242 - 0.006 * i,
      0.48 + 0.065 * pose.attack + 0.013 * Math.sin(i + pose.wave),
      pose.step * 0.093,
    );
    const a = 0.132 - 0.011 * i;
    link(p.p, q.p, a * 0.791, a * 0.962, c, mat, low ? 5 : 7);
    if (!low || i % 2 === 0) oval(...q.p, a, a * 0.992, a, tint(c, 0.73 + i * 0.036), mat, low ? 4 : 5);
    p = q;
  }
  const gland = bone(p, 0.218, 0.193);
  link(p.p, gland.p, 0.071, 0.062, c, mat, 6);
  oval(...gland.p, 0.091, 0.113, 0.138, tint(c, 0.523), mat, low ? 4 : 6);
  const barb = bone(gland, 0.216, 0.494);
  link(gland.p, barb.p, 0.058, 0, ivory, 0, 6);
  if (!low) link(barb.p, offset(barb.p, 0, -0.041, 0), 0.014, 0, 0xacc46b, 18, 4);
}
function crusher(r, base, s, c, pose, low, mat) {
  const { link, oval, tri } = r;
  const arm = rootJoint(...at(base, s * 0.184, -0.068, 0.183));
  const elbow = bone(arm, 0.486, 0.013 + 0.141 * pose.wave + pose.attack * 0.571, s * 1.249);
  const claw = bone(elbow, 0.469, 0.223 - 0.219 * pose.attack, -s * 1.679);
  const inside = bone(claw, 0.306, -0.283, -0.457 * s);
  const upper = bone(claw, 0.326, 0.202 + 0.498 * (1 - pose.attack), -0.337 * s);
  link(arm.p, elbow.p, 0.076, 0.099, c, mat, 5);
  link(elbow.p, claw.p, 0.116, 0.135, c, mat, low ? 5 : 7);
  oval(...claw.p, 0.133, 0.178, 0.177, tint(c, 1.173), mat, low ? 4 : 6);
  for (const tip of [upper, inside]) {
    link(claw.p, tip.p, 0.108, 0.038, tint(c, 1.077), mat, low ? 4 : 6);
    link(tip.p, at(tip, 0, tip === upper ? -0.089 : 0.069, 0.065), 0.041, 0, tint(c, 0.414), mat, 5);
    if (!low)
      for (let i = 0; i < 3; i++) {
        const a = at(tip, -0.031 * s, tip === upper ? -0.058 : 0.066, -0.057 - i * 0.056);
        tri(a, offset(a, 0, 0, 0.042), offset(a, 0, tip === upper ? -0.059 : 0.046, 0.017), ivory);
      }
  }
}
function broodTorso(r, base, shade, c, pose, low) {
  const { link, oval, tri } = r;
  const waist = bone(base, 0.332, 1.465 + 0.262 * pose.recoil);
  const chest = bone(waist, 0.522, -0.27 * pose.attack);
  const head = bone(chest, 0.281, -0.416 + pose.wave * 0.191);
  link(waist.p, chest.p, 0.124, 0.247, c, 26, 6);
  link(chest.p, head.p, 0.136, 0.107, shade, 26, 5);
  oval(...head.p, 0.146, 0.161, 0.167, c, 26, 5);
  for (const s of sides) {
    const eye = offset(head.p, 0.076 * s, 0.026, 0.13);
    link(eye, offset(eye, 0.047 * s, 0.059, -0.023), 0.019, 0.009, 0xe99d3f, 1, 4);
    tri(eye, offset(head.p, 0.21 * s, 0.185, -0.11), offset(head.p, 0.07 * s, -0.053, 0.111), shade, 26);
    const shoulder = rootJoint(...offset(chest.p, 0.216 * s, -0.043, 0));
    const elbow = bone(shoulder, 0.326, -0.946 + 0.442 * pose.attack, s * 0.829);
    const palm = bone(elbow, 0.414, 0.746 + pose.attack * 0.68, -s * 1.014);
    link(shoulder.p, elbow.p, 0.091, 0.056, c, 26, 5);
    link(elbow.p, palm.p, 0.085, 0.051, shade, 26, 5);
    for (const j of sides) link(palm.p, at(palm, j * 0.061, 0.125, 0.18), 0.038, 0, ivory, 0, 4);
    if (!low)
      for (let i = 0; i < 4; i++) {
        const p = at(chest, 0.044 * s, -0.179, -0.099 * i);
        link(p, offset(p, 0.14 * s, 0.023, -0.082), 0.042, 0.016, tint(c, 1.307), 26, 5);
      }
  }
}
export function arthropod(r, m, pose, low, kind) {
  const { link, oval, tri } = r;
  const scorpion = kind === 'scorpion',
    crab = kind === 'crab',
    ant = kind === 'ant',
    beetle = kind === 'beetle',
    terathan = kind === 'terathan';
  const spider = kind === 'spider' || terathan;
  const { step, wave, attack } = pose;
  const [reach, arch, spread, radius, jaw] = bodyShape(shellShapes, m.body);
  const clockwork = m.body === 717 || m.body === 714;
  const mat = clockwork ? 16 : spider ? 27 : 0;
  const c = m.color ?? colours[m.body] ?? (ant ? 0x833f27 : beetle ? 0x414742 : 0x663739);
  const shade = tint(c, 0.547),
    crest = tint(c, 1.367);
  const base = rootJoint(0, (ant ? 0.435 : 0.351) + 0.021 * wave + Math.abs(step) * 0.198, 0);
  const head = bone(
    base,
    ant ? 0.487 : 0.319,
    0.051 + 0.353 * attack + pose.recoil * 0.267 - 0.19 * pose.nuzzle,
    step * 0.241 + 0.47 * pose.look,
  );
  const belly = bone(base, crab ? 0.119 : 0.431, 0.128 + wave * 0.073, Math.PI - 0.217 * step);
  const n = low ? 5 : 7;
  oval(...base.p, crab ? 0.532 : 0.291, crab ? 0.264 : 0.228, crab ? 0.49 : 0.363, c, mat, n);
  const scout = m.mark === 'stalker';
  const queen = !scout && ([70, 783, 807, 1404, 173, 735].includes(m.body) || m.mark === 'elder');
  const soldier = !scout && [782, 806, 1403, 152].includes(m.body);
  if (scout)
    for (const s of sides) {
      const tip = at(head, 0.489 * s, 0.22 + pose.wave * 0.116, 0.558);
      link(at(head, 0.104 * s, 0.083, 0.177), tip, 0.028, 0.009, crest, mat, 4);
      oval(...tip, 0.029, 0.045, 0.029, crest, mat, 4);
    }
  const thick =
    (beetle ? 0.492 : scorpion ? 0.262 : queen ? 0.506 : soldier ? 0.289 : 0.369) *
    (radius + pose.stock + 0.02 * pose.breathe);
  if (!low && (queen || soldier || beetle || m.trait === 'ice')) {
    for (const s of sides) {
      if (queen || m.body === 308) {
        const joint = at(base, 0.159 * s, 0.109, -0.016);
        const tip = at(belly, 1.08 * s, 0.832 + wave * 0.226, -0.736);
        const arc = at(belly, 0.71 * s, 0.63 + wave * 0.168, -0.939);
        tri(joint, tip, arc, crest, 16);
        link(joint, tip, 0.034, 0.008, shade, 16, 5);
        link(joint, arc, 0.036, 0.011, crest, 16, 5);
      }
      if (soldier || beetle) {
        const a = at(head, 0.119 * s, 0.016, 0.147),
          b = at(head, 0.227 * s, 0.053, 0.379 + attack * 0.105);
        link(a, b, 0.076, 0.049, shade, mat, 6);
        link(b, at(head, 0.09 * s, 0.171, 0.462), 0.05, 0, crest, mat, 6);
      }
      for (let i = 0; i < 5; i++) {
        const t = i * 0.478 - 1;
        const q = at(belly, s * thick * 0.669, thick * (0.66 - 0.347 * t * t), thick * t);
        link(
          q,
          offset(q, s * 0.156, 0.167 + 0.078 * Math.cos(4 * t), -0.136),
          0.063,
          0,
          m.trait === 'ice' ? 0x9bd5ed : crest,
          mat,
          6,
        );
      }
    }
  }
  oval(...belly.p, thick, thick * 0.933, crab ? 0.254 : thick * 1.283, c, mat, n + 1);
  if (terathan) broodTorso(r, base, shade, c, pose, low);
  if (scorpion) stinger(r, belly, c, pose, low, mat);
  if (!crab) {
    link(base.p, head.p, 0.116, 0.152, shade, mat, n);
    oval(...head.p, ant ? 0.299 : 0.238, ant ? 0.258 : 0.19, 0.251, c, mat, n);
  }
  for (const s of sides) {
    const mandible = at(head, 0.112 * s, -0.066, 0.168);
    const tip = offset(mandible, (0.058 + pose.alert * 0.073) * s, -0.057, 0.128 * jaw + 0.111 * attack);
    link(mandible, tip, 0.059, 0.046, shade, mat, 5);
    link(
      tip,
      offset(tip, -s * 0.081, -(ant ? 0.014 : 0.113), 0.037),
      0.035,
      0,
      clockwork ? crest : ivory,
      0,
      5,
    );
    const eye = at(head, 0.097 * s, 0.055, 0.207);
    if (crab) {
      link(eye, offset(eye, 0.059 * s, 0.227, -0.038), 0.047, 0.031, shade, 0, 5);
      oval(...offset(eye, 0.059 * s, 0.227, -0.038), 0.046, 0.058, 0.055, 0x241d19, 0, 4);
    } else {
      oval(...eye, 0.045, 0.044, 0.044, 0xdf702c, 1, 4);
      if (!low && spider)
        for (let j = 0; j < 3; j++)
          oval(
            ...offset(eye, s * 0.034 * (j + 1), 0.06 - 0.025 * j, -0.041 * (j + 1)),
            0.021,
            0.021,
            0.022,
            0xf3b250,
            1,
            4,
          );
    }
    if (scorpion || crab) crusher(r, head, s, c, pose, low, mat);
    if (ant || beetle) {
      const root = rootJoint(...at(head, 0.139 * s, 0.134, 0.097));
      const stem = bone(root, 0.316, 0.933 + 0.175 * wave, 0.881 * s);
      link(root.p, stem.p, 0.023, 0.013, shade);
      link(stem.p, at(stem, 0.068 * s, -0.195, 0.318), 0.011, 0.008, shade);
    }
    const legs = ant || beetle ? 3 : 4;
    // Alternating tripods / tetrapods. A planted foot remains at ground
    // elevation and only the swinging leg lifts. Two carapace segments
    // rotate between the coxa and the foot on each half-stride.
    for (let j = 0; j < legs; j++) {
      const u = j / (legs - 1) - 0.5,
        f = step * (j % 2 ? 1 : -1) * s;
      const root = at(base, 0.112 * s, -0.055, 0.588 * u);
      // Probe with one leg at a time, keeping the other contacts fixed.
      const tap = pose.seethe
        ? Math.max(0, Math.cos(pose.seethe * 1.53 + 0.7854 * (j + (s > 0 ? 4 : 0)))) ** 38
        : 0;
      const knee = offset(
        root,
        (0.533 - 0.192 * Math.abs(u)) * s * reach,
        (crab ? 0.134 : 0.357) * arch + 0.077 * Math.cos(j) + 0.081 * f + 0.068 * tap,
        u * 0.567 * spread + f * 0.251,
      );
      const heel = offset(knee, (0.226 + 0.081 * Math.sin(j)) * s, -0.346, u * 0.207 + f * 0.564);
      const toe = [
        s * ((1.087 - 0.376 * Math.abs(u)) * reach - 0.037 * tap),
        Math.max(0, 0.587 * f) + 0.102 * tap,
        u * 1.672 * spread + f,
      ];
      const width = clockwork ? 0.066 : ant ? 0.041 : 0.054;
      link(root, knee, width * 1.257, width, c, mat, low ? 4 : 6);
      link(knee, heel, width * 1.087, width * 0.674, shade, mat, low ? 4 : 5);
      link(heel, toe, width * 0.704, 0, c, mat, low ? 3 : 5);
      if (!low) {
        oval(...knee, width * 1.205, width * 1.183, width * 1.264, clockwork ? 0xb48548 : crest, mat, 4);
        if (spider)
          for (let i = 0; i < 3; i++) {
            const point = offset(knee, s * (0.092 + 0.048 * i), -0.086 - 0.053 * i, 0.063 * u);
            tri(
              point,
              offset(point, -0.074 * s, 0.042, 0),
              offset(point, 0.094 * s, 0.072, 0.036),
              shade,
              27,
            );
          }
      }
    }
    if (!low && spider) {
      const a = offset(belly.p, 0, 0.343, 0);
      for (let i = -1; i <= 1; i++)
        tri(
          offset(a, 0, 0.024, 0.047 * i),
          offset(a, 0.227 * s, -0.037, 0.181 * i),
          offset(a, 0.093 * s, 0.02, 0.094 * i),
          i ? 0x983020 : crest,
          27,
        );
    }
    if (beetle)
      oval(
        ...offset(belly.p, 0.187 * s, 0.147, 0.089),
        0.293,
        0.261,
        0.522,
        tint(c, s > 0 ? 1.272 : 1.131),
        16,
        n,
      );
  }
}
