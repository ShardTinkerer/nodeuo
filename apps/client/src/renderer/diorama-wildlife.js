import { tint } from './diorama-craft.js';
import { bone, at, rootJoint } from './diorama-skeleton.js';

const dark = 0x251d19,
  ivory = 0xdfcca3,
  sides = [-1, 1];
const offset = (p, x, y, z) => [p[0] + x, p[1] + y, p[2] + z];
// Anatomical proportions (standing shoulder, girth, pelvis, neck, skull,
// muzzle, pastern). Rat and bear share joints, not a rescaled silhouette.
export const mammals = {
  wolf: [0.819, 0.218, 0.193, 0.326, 0.153, 0.279, 0.057, 0x776a57],
  bear: [1.114, 0.374, 0.387, 0.302, 0.211, 0.242, 0.112, 0x583926],
  cat: [0.746, 0.207, 0.199, 0.221, 0.173, 0.147, 0.061, 0x876448],
  rat: [0.409, 0.267, 0.249, 0.144, 0.146, 0.204, 0.039, 0x705543],
  rabbit: [0.549, 0.265, 0.279, 0.151, 0.209, 0.118, 0.049, 0xac937b],
  deer: [1.062, 0.236, 0.234, 0.584, 0.127, 0.234, 0.043, 0xa46e43],
  goat: [0.873, 0.253, 0.227, 0.232, 0.137, 0.229, 0.054, 0x92816d],
  sheep: [0.814, 0.322, 0.314, 0.161, 0.136, 0.185, 0.057, 0xd1c4a4],
  bull: [1.194, 0.421, 0.376, 0.283, 0.192, 0.287, 0.086, 0x744c32],
  boar: [0.739, 0.367, 0.331, 0.222, 0.189, 0.289, 0.067, 0x6a4830],
};
export const scales = {
  23: 1.221,
  34: 0.96,
  98: 1.093,
  99: 0.81,
  217: 0.721,
  225: 0.934,
  246: 1.13,
  250: 1.191,
  1423: 0.801,
  211: 0.902,
  212: 1.288,
  213: 1.307,
  201: 0.386,
  127: 0.91,
  251: 1.24,
  1254: 1.11,
  1309: 0.926,
  1441: 0.617,
  1416: 1.321,
  1426: 1.224,
  205: 0.447,
  215: 0.78,
  238: 0.312,
  278: 0.351,
  279: 0.434,
  209: 0.879,
  207: 0.953,
  216: 0.903,
  234: 1.037,
  237: 0.896,
  715: 1.209,
  726: 0.892,
  5: 0.642,
  6: 0.268,
  7: 0.355,
  95: 0.683,
  204: 0.337,
  208: 0.481,
  317: 0.531,
  832: 1.21,
  1294: 1.371,
  1026: 1.34,
};
const hides = {
  23: 0x49453e,
  25: 0x817e75,
  34: 0xbcbdb6,
  98: 0x3f261c,
  99: 0x2d2726,
  64: 0xc2bdb2,
  127: 0x8e3724,
  201: 0xb19268,
  211: 0x3b342d,
  213: 0xd9d3bb,
  214: 0x35312e,
  216: 0xb6aca0,
  217: 0x825c3f,
  223: 0x998876,
  203: 0xcc8675,
  246: 0xb76830,
  251: 0x977347,
  1254: 0xd59649,
  1309: 0xc58546,
  1441: 0xb6ac98,
  1423: 0xc15e24,
  1426: 0xb6824c,
};
function rack(r, head, s, kind, body, mark) {
  const { link } = r;
  let p = at(head, s * 0.082, 0.096, 0);
  const antler = kind === 'deer',
    goat = kind === 'goat' || body === 1425;
  const points = antler
    ? [
        [0.12, 0.277, -0.051],
        [0.209, 0.402, -0.175],
        [0.269, 0.594, -0.353],
        [0.218, 0.725, -0.427],
      ]
    : goat
      ? [
          [0.144, 0.227, -0.038],
          [0.193, 0.276, -0.203],
          [0.197, 0.176, -0.301],
          [0.186, 0.066, -0.261],
        ]
      : [
          [0.263, 0.155, 0.018],
          [0.449, 0.173, 0.062],
          [0.495, 0.337, 0.184],
        ];
  for (let i = 0; i < points.length; i++) {
    const [x, y, z] = points[i],
      age = mark === 'young' ? 0.55 : mark === 'elder' || mark === 'giant' ? 1.21 : 1,
      q = at(head, s * x * age, y * age, z * age);
    const a = 1 - i / points.length,
      b = a - 1 / points.length;
    link(
      p,
      q,
      a * (antler ? 0.039 : 0.078),
      Math.max(0, b) * (antler ? 0.039 : 0.078),
      tint(ivory, 0.683 + i * 0.116),
      0,
      5,
    );
    if (antler && i < 3 && mark !== 'young') {
      const t = offset(q, s * (0.064 - 0.043 * i), 0.171 + i * 0.017, 0.169);
      link(q, t, 0.023, 0, ivory, 0, 5);
      if (i === 2)
        link(offset(t, s * 0.008, -0.099, -0.078), offset(t, s * 0.075, 0.03, -0.092), 0.016, 0, ivory, 0, 4);
    }
    p = q;
  }
}
export function quadruped(r, m, pose, low, kind) {
  const { oval, link, tri, taper } = r,
    { attack, step, wave, recoil } = pose;
  const id = m.body,
    [h, width, haunch, neck, skull, muzzle, boneWidth, base] = mammals[kind];
  const canine = kind === 'wolf',
    feline = kind === 'cat',
    bear = kind === 'bear',
    rat = kind === 'rat',
    rabbit = kind === 'rabbit',
    bull = kind === 'bull',
    deer = kind === 'deer',
    sheep = kind === 'sheep',
    boar = kind === 'boar';
  const hoof = bull || deer || sheep || boar || kind === 'goat';
  const coat =
      m.color ?? (m.trait === 'ice' ? 0xb9c8cb : m.trait === 'ember' ? 0x4c3432 : (hides[id] ?? base)),
    shade = tint(coat, 0.687),
    light = tint(coat, 1.281),
    foot = hoof ? dark : tint(coat, 0.64);
  const infernal = id === 98 || id === 127,
    mane = id === 1426 || id === 251;
  const len = rat ? 0.676 : rabbit ? 0.47 : bear || bull ? 1.103 : feline ? 0.929 : 0.816;
  const flex = step * 0.193,
    pitch = deer
      ? 1.208
      : bear
        ? 0.111
        : boar
          ? -0.337
          : bull
            ? -0.202
            : canine
              ? 0.412
              : rat
                ? 0.067
                : 0.617;
  const pelvis = rootJoint(0, Math.max(h * 0.939, haunch + 0.024), -len * 0.478);
  const chest = bone(pelvis, len, 0.063 + Math.abs(flex) + 0.063 * recoil - 0.077 * attack, flex);
  const nape = bone(chest, neck, 0.34 + pitch + recoil * 0.468 - 0.37 * attack);
  // Extend the skull beyond the shoulder volume. Brows must clear
  // the mane from the side as well as a head-on camera at ground level.
  const reach = bear || bull || boar ? 1.48 : sheep || rat ? 1.311 : 1.053;
  const head = bone(
    nape,
    skull * reach,
    -pitch - (bull ? 0.242 : 0.498) + wave * 0.061 + 0.331 * attack,
    wave * 0.098,
  );
  const nose = at(head, 0, -0.163 * skull, muzzle + skull * 0.311);
  const jaw = bone(head, muzzle + 0.037, -0.214 - (hoof ? 0.135 : 0.627) * attack);
  const n = low ? 5 : 7;
  oval(...pelvis.p, haunch, haunch * 1.173, haunch * 1.314, coat, 27, n);
  link(pelvis.p, chest.p, haunch * 0.939, width, coat, 27, n + 1);
  oval(...chest.p, width, width * (bear ? 1.209 : 1.264), width * 1.106, coat, 27, n);
  if (rat || sheep || rabbit || bull || boar || bear)
    oval(
      ...at(chest, 0, rat ? 0.04 : -0.053, -len * 0.442),
      width * 1.044,
      width * (rat ? 1.01 : 1.161),
      len * 0.683,
      coat,
      27,
      n + 1,
    );
  link(chest.p, nape.p, width * 0.919, skull * 0.973, coat, 27, n);
  link(nape.p, head.p, skull, skull * 0.913, coat, 27, n);
  oval(...head.p, skull, skull * 0.934, skull * 1.134, coat, 27, low ? n : 10);
  if (!low && (m.trait === 'ice' || m.trait === 'ember' || id === 719 || id === 199)) {
    const ice = m.trait === 'ice' || id === 199,
      dragon = id === 719;
    const glint = ice ? 0xb7e6fb : dragon ? 0x959049 : 0xf17b34;
    for (const s of sides) {
      const horn = at(head, s * skull * 0.54, skull * 0.61, 0);
      link(
        horn,
        offset(horn, s * 0.092, ice ? 0.309 : 0.124, ice ? -0.085 : -0.221),
        0.047,
        0,
        glint,
        dragon ? 26 : 18,
        6,
      );
      for (let i = 0; i < 5; i++) {
        const q = at(chest, width * 0.51 * s, width * 0.91, -0.17 * i);
        const t = offset(q, s * (dragon ? 0.31 : 0.075), 0.231 - 0.017 * i, -0.189);
        link(q, t, 0.069, 0, glint, dragon ? 26 : 18, 5);
        if (dragon) r.tri(q, t, offset(q, 0, -0.116, -0.191), shade, 26);
      }
    }
  }
  if (mane || bear) oval(...nape.p, skull * 1.535, skull * 1.44, skull * 1.336, mane ? shade : coat, 27, n);
  const tip = skull * (rat ? 0.181 : bull || boar ? 0.635 : canine ? 0.384 : 0.479);
  link(head.p, nose, skull * 0.788, tip, coat, 27, low ? n : 9);
  oval(
    ...nose,
    tip * 1.059,
    tip * (boar ? 0.847 : 0.631),
    tip * 0.538,
    boar ? 0xad7360 : dark,
    0,
    low ? 4 : 8,
  );
  const chin = at(jaw, 0, -0.042, -0.022);
  link(at(head, 0, -skull * 0.448, 0.035), chin, skull * 0.518, tip * 0.748, light, 27, n);
  if (!low) oval(...chin, tip * 0.758, tip * 0.512, tip * 0.621, light, 27, 5);
  if (attack > 0.09 && !hoof)
    link(at(head, 0, -0.078, 0.013), at(jaw, 0, 0.005, -0.054), skull * 0.423, tip * 0.438, 0x783e3a, 17, 5);
  for (const s of sides) {
    const ear = at(head, skull * 0.637 * s, skull * 0.472, -skull * 0.148);
    const eye = at(head, skull * 0.691 * s, skull * 0.197, skull * 0.695);
    oval(
      ...eye,
      skull * 0.158,
      skull * 0.139,
      skull * 0.128,
      infernal ? 0xff8125 : dark,
      infernal ? 1 : 0,
      4,
    );
    if (!low) {
      const brow = offset(eye, s * 0.011, 0.024, -0.007);
      link(brow, offset(brow, -0.052 * s, -0.013, 0.028), 0.021, 0.009, shade, 27, 4);
      if (canine || feline || bear) {
        const cheek = at(head, s * skull * 0.748, -skull * 0.151, skull * 0.349);
        oval(...cheek, skull * 0.36, skull * 0.518, skull * 0.591, coat, 27, 6);
        const pad = at(head, s * tip * 0.625, -skull * 0.309, muzzle + skull * 0.063);
        oval(...pad, tip * 0.85, tip * 0.727, tip * 1.16, light, 27, 7);
        const nostril = offset(nose, tip * 0.502 * s, tip * 0.071, tip * 0.424);
        oval(...nostril, tip * 0.197, tip * 0.186, tip * 0.116, 0x151312, 0, 4);
        const lip = offset(pad, s * tip * 0.157, -tip * 0.48, -tip * 0.291);
        link(lip, at(head, s * skull * 0.475, -skull * 0.484, muzzle * 0.627), 0.005, 0.011, dark, 0, 4);
      } else if (boar || bull) {
        const nostril = offset(nose, tip * s * 0.49, tip * 0.082, tip * 0.382);
        oval(...nostril, tip * 0.261, tip * 0.306, tip * 0.154, 0x49271e, 0, 6);
      }
      if (bull || bear || boar) {
        const p = at(head, s * skull * 0.386, 0.036, muzzle * 0.859);
        link(p, offset(p, 0.018 * s, -0.036, 0.084), 0.024, 0.017, shade, 27, 4);
      }
    }
    if (!low)
      link(
        eye,
        offset(eye, 0.019 * s, 0.005, 0.021),
        0.011,
        0.007,
        canine || feline ? 0xf9bd56 : ivory,
        1,
        4,
      );
    if (rat || bear)
      oval(
        ...offset(ear, 0.036 * s, bear ? 0.101 : 0.081, 0),
        skull * 0.421,
        skull * 0.41,
        skull * 0.174,
        rat ? 0xac7963 : shade,
        27,
        5,
      );
    else {
      const earTip = at(
        head,
        s * skull * (hoof ? 1.787 : 1.034),
        skull * (rabbit ? 2.978 : id === 217 ? 0.082 : hoof ? 0.716 : 1.624),
        -skull * (rabbit ? 0.857 : 0.612),
      );
      link(ear, earTip, skull * (rabbit ? 0.461 : 0.41), rabbit ? 0.036 : 0, shade, 27, low ? 5 : 7);
      tri(
        offset(ear, -0.042 * s, 0.021, 0.047),
        earTip,
        offset(ear, 0.048 * s, 0.011, 0.036),
        rabbit ? 0xc68a7b : light,
        27,
      );
    }
    if ((bull && id !== 216) || kind === 'goat' || id === 234) rack(r, head, s, kind, id, m.mark);
    if (boar && id !== 203) link(chin, offset(nose, 0.14 * s, 0.077, -0.029), 0.043, 0, ivory, 0, 5);
    if (kind === 'goat' && s > 0) link(chin, offset(chin, 0, -0.167, -0.055), 0.075, 0, shade, 27, 5);
    if ((id === 1416 || attack > 0.09) && !hoof && !low) {
      const fang = at(head, s * skull * 0.405, -skull * 0.441, muzzle * 0.874);
      link(fang, offset(fang, 0.009 * s, id === 1416 ? -0.212 : -0.057, 0.012), 0.018, 0, ivory, 0, 4);
    }
    if (rat || feline || rabbit)
      for (let i = -1; i <= 1; i++) {
        const p = at(head, s * skull * 0.33, -0.055, muzzle * 0.784);
        tri(
          p,
          offset(p, 0.012 * s, 0.009, 0.018),
          offset(p, s * skull * 0.99, 0.044 * i, 0.028 + i * 0.034),
          ivory,
        );
      }
    for (const d of sides) {
      const front = d > 0,
        w = boneWidth * (front ? 1 : 1.121),
        anchor = front ? chest : pelvis;
      const f = step * s * d * (rabbit ? s : 0.87),
        lift = Math.max(pose.lift * s * d * (rabbit ? s : 1), 0);
      const root = at(anchor, (front ? width : haunch) * 0.598 * s, -0.024, 0);
      const elbow = [root[0] * 1.18, h * 0.541, root[2] - (front ? 0.119 : -0.126) + f * 0.411];
      const ankle = [elbow[0], h * 0.261 + lift * 0.432, root[2] - (front ? 0.033 : 0.106) + f * 0.641];
      const paw = [ankle[0], w * 0.81 + lift, root[2] + f + 0.022];
      link(root, elbow, w * (bear ? 1.836 : 2.031), w * 1.217, coat, 27, n - 1);
      if (!low) oval(...root, w * 1.916, w * 2.761, w * 2.163, coat, 27, 7);
      link(elbow, ankle, w * 1.222, w * 0.892, shade, 27, n - 1);
      link(ankle, paw, w * 0.902, w * 0.851, coat, 27, n - 1);
      if (hoof)
        taper(paw[0], lift, paw[2] + 0.021, w * 1.118, w * 1.376, w * 0.91, w * 1.016, w * 1.43, foot, 0, 5);
      else oval(...offset(paw, 0, 0, w * 0.583), w * 1.119, w * 0.81, w * 1.631, foot, 27, low ? 4 : 5);
      if (!low && (bear || canine || feline))
        for (let j = -1; j < 2; j++) {
          const p = offset(paw, j * 0.542 * w, -w * 0.169, w * 1.173);
          link(p, offset(p, 0.011 * j, -0.398 * w, w * 1.253), 0.318 * w, 0, ivory, 0, 4);
        }
    }
    if (!low && (canine || bear || mane || bull))
      for (let i = 0; i < (mane ? 12 : 6); i++) {
        const p = at(nape, s * skull * (1.031 - 0.046 * i), skull * (0.736 - i * 0.193), -0.038 - i * 0.034);
        link(
          p,
          offset(p, s * (0.097 - i * 0.003), -0.063 - 0.017 * i, -0.133),
          skull * 0.441,
          0,
          i % 2 ? shade : coat,
          27,
          4,
        );
      }
    if (!low && (m.mark === 'feral' || m.mark === 'lean') && s === 1) {
      for (let j = 0; j < 3; j++) {
        const a = at(head, skull * 0.924, skull * (0.107 - 0.123 * j), skull * 0.404);
        tri(a, offset(a, 0.01, -0.014, 0.008), offset(a, 0.012, -0.062, -0.091), 0x6a372a, 17);
      }
    }
    if (!low && id === 1441) {
      for (let j = 0; j < 6; j++) {
        const rib = at(chest, s * width * 0.81, 0.139, -0.119 - j * 0.121);
        link(rib, offset(rib, s * 0.054, -0.224, -0.062), 0.018, 0.013, ivory, 0, 4);
      }
    }
    if (!low && (id === 1309 || id === 1254 || id === 64 || id === 216))
      for (let i = 0; i < 8; i++) {
        const p = at(chest, s * width * 0.943, 0.131, -len * (0.101 * i + 0.09));
        tri(p, offset(p, 0, 0.041, 0.067), offset(p, s * 0.028, -0.244 - (i % 3) * 0.037, -0.106), shade, 27);
      }
  }
  if (sheep && id !== 223 && !low)
    for (let i = 0; i < 15; i++)
      oval(
        0.227 * Math.sin(i * 2.46),
        h + 0.171 + 0.093 * Math.cos(i * 2.46),
        0.367 - 0.053 * i,
        0.19,
        0.207,
        0.174,
        light,
        27,
        5,
      );
  if (bear || rabbit) {
    oval(...at(pelvis, 0, 0.074, -haunch * 1.243), 0.109, 0.115, 0.118, light, 27, 5);
    return;
  }
  const tuft = canine || id === 278,
    segments = rat || feline ? 8 : 5;
  for (let j = 0; j < (id === 246 ? 5 : 1); j++) {
    let tail = bone(
      pelvis,
      0,
      tuft ? 0.245 : hoof ? -1.237 : -0.402,
      Math.PI + j * 0.29 - (id === 246 ? 0.58 : 0),
    );
    for (let i = 0; i < segments; i++) {
      const q = bone(
        tail,
        rat ? 0.181 : hoof ? 0.121 : 0.149,
        tuft ? 0.146 : rat ? (i < 3 ? -0.191 : 0.248) : feline ? 0.167 : 0.052,
        wave * 0.162 + step * 0.237,
      );
      // A trailing tail may graze the ground, never pass underneath.
      q.p[1] = Math.max(0.043, q.p[1]);
      const thick = tuft ? 0.062 + 0.041 * Math.sin(i * 0.781) : rat ? 0.039 - i * 0.004 : 0.041;
      link(
        tail.p,
        q.p,
        thick,
        i === segments - 1 ? 0.013 : thick,
        rat ? 0x9a6e5c : i > 2 && tuft ? light : shade,
        rat ? 17 : 27,
        n - 1,
      );
      tail = q;
    }
  }
}
// Flight is a chain from the keel through the wing elbow to a fan of
// primaries. Hens use the same feather fan folded against the flanks.
export function fowl(r, m, pose, low, kind) {
  const { link, oval, tri } = r,
    { attack, step, wave, turn } = pose;
  const bat = kind === 'bat',
    phoenix = m.body === 832 || m.trait === 'sunbird',
    chicken = kind === 'chicken',
    turkey = m.body === 95 || m.body === 1026;
  const crow = m.corvid && kind === 'bird';
  const hung = crow ? !!(step || attack) : !chicken && (bat || m.body !== 254);
  const chest = rootJoint(0, hung ? 1.32 + 0.142 * wave + step * 0.387 : 0.839 + Math.abs(step) * 0.16, 0);
  const neck = bone(
    chest,
    m.body === 254 ? 0.771 : chicken ? 0.414 : 0.219,
    chicken ? 1.103 - attack * 0.741 : 0.521 - attack * 0.31,
  );
  const head = bone(neck, 0.254, -0.455 + 0.104 * wave, 0.13 * turn);
  const macaw = m.body === 831 || m.trait === 'macaw' || m.body === 204;
  const c =
    m.color ??
    (macaw
      ? 0xb43d2e
      : crow
        ? 0x202433
        : bat
          ? 0x483a39
          : phoenix
            ? 0xaf4721
            : turkey
              ? 0x51483c
              : m.body === 6
                ? 0x816248
                : chicken
                  ? 0xd4c0a3
                  : 0x5c402c);
  const crown = bat ? c : turkey ? 0x664a4b : m.body === 5 || m.body === 254 ? 0xe2d6af : c;
  const edge = tint(c, 0.647),
    beak = crow ? 0x24212a : phoenix ? 0xffbe53 : 0xc38d3f,
    mat = phoenix ? 18 : 27;
  const n = low ? 5 : 7;
  oval(...chest.p, 0.312, 0.369, 0.539, c, 27, n);
  link(chest.p, neck.p, 0.227, 0.107, c, 27, n);
  link(neck.p, head.p, 0.149, 0.143, crown, 27, n);
  oval(...head.p, 0.179, 0.176, 0.197, crown, 27, n);
  if (!low && (macaw || m.trait === 'sunbird')) {
    for (let i = -3; i <= 3; i++) {
      const spread = i * 0.072;
      const shaft = at(chest, spread * 0.74, 0.028, -0.35);
      const tip = at(chest, spread * 2.15, 0.12 * wave - 0.169, -1.62 + Math.abs(spread) * 1.116);
      const col = macaw ? [0x235c85, 0x52a59e, 0xe6b953, 0x9d3020][Math.abs(i)] : i % 2 ? 0xe95719 : 0xfcad27;
      tri(shaft, tip, offset(shaft, 0.112, 0.052, 0.09), col, mat);
      link(shaft, tip, 0.032, 0.008, col, mat, 4);
      if (!macaw)
        link(
          at(head, spread * 0.39, 0.123, 0),
          at(head, spread, 0.403 - 0.49 * Math.abs(spread), -0.22),
          0.038,
          0,
          beak,
          18,
          5,
        );
    }
  }
  const bill = at(head, 0, -0.034, m.body === 254 ? 0.697 : bat ? 0.281 : 0.359);
  link(head.p, bill, 0.146, bat ? 0.076 : 0.031, bat ? edge : beak, 0, 6);
  if (!bat && !crow && m.body !== 254) link(bill, offset(bill, 0, -0.088, -0.03), 0.037, 0, beak, 0, 4);
  if (crow && !low) {
    for (const s of sides) {
      oval(...at(head, 0.143 * s, 0.049, 0.089), 0.033, 0.034, 0.033, 0x646d77, 0, 5);
      oval(...at(head, 0.16 * s, 0.049, 0.089), 0.027, 0.027, 0.027, 0x0d1117, 0, 5);
      tri(at(neck, 0.126 * s, 0.01, 0), at(neck, 0, -0.305, 0.104), at(neck, 0, 0.034, 0.162), 0x293449, 27);
    }
  }
  if (chicken && m.body !== 716) {
    for (let i = 0; i < 4; i++)
      oval(...at(head, 0, 0.131, -0.139 + i * 0.073), 0.042, 0.171 - 0.012 * i, 0.051, 0x972d19, 17, 4);
    link(at(head, 0, -0.067, 0.157), at(head, 0, -0.286, 0.104), 0.075, 0.029, 0x9c3620, 17);
  }
  for (const s of sides) {
    const shoulder = rootJoint(...at(chest, 0.194 * s, 0.103, 0.155));
    const flap = hung ? 0.76 * wave - 0.367 * attack : -0.387 + 0.114 * wave;
    const elbow = bone(shoulder, hung ? 0.575 : 0.291, flap, s * (hung ? 1.43 : 2.182));
    const wrist = bone(
      elbow,
      hung ? 0.558 : 0.254,
      hung ? -0.21 + turn * 0.35 : 0.32,
      s * (hung ? 0.482 : 0.524),
    );
    const first = at(chest, 0.167 * s, -0.113, -0.424);
    link(shoulder.p, elbow.p, 0.134, 0.083, edge, 27, n - 1);
    link(elbow.p, wrist.p, 0.093, 0.055, edge, 27, n - 1);
    tri(first, shoulder.p, elbow.p, c, 15);
    tri(first, elbow.p, wrist.p, c, 15);
    const feathers = low ? 6 : 11;
    let previous = first;
    for (let i = 0; i < feathers; i++) {
      const u = i / (feathers - 1),
        len = (hung ? 0.948 : 0.441) * (1 - 0.264 * u);
      const p = at(wrist, s * len * (u - 0.684), -0.123 - u * 0.105, -len * (1 - u * 0.842));
      if (hung) {
        p[0] = s * (0.604 + u * 1.294);
        p[2] = -0.912 + u * 0.779 + 0.182 * Math.sin(u * 3.14159);
        p[1] = wrist.p[1] - 0.241 + (0.347 * turn - 0.162) * u;
      }
      const middle = offset(p, -0.066 * s, 0.054, 0.143);
      tri(wrist.p, previous, middle, macaw ? (i % 2 ? 0xf3b932 : 0x1d7b86) : i % 2 ? edge : c, bat ? 17 : 15);
      tri(previous, p, middle, phoenix ? beak : tint(c, 0.678 + (i % 3) * 0.093), mat);
      tri(middle, p, wrist.p, tint(c, 0.939 + (i % 2) * 0.16), 15);
      if (!low || bat) link(wrist.p, p, bat ? 0.022 : 0.033, 0.005, edge, bat ? 0 : 15, 4);
      previous = p;
    }
    if (bat) {
      link(at(head, 0.098 * s, 0.094, -0.017), at(head, 0.18 * s, 0.323, -0.049), 0.09, 0, edge, 17, 5);
      link(at(head, 0.053 * s, -0.055, 0.231), at(head, 0.05 * s, -0.138, 0.231), 0.018, 0, ivory);
    }
    const eye = at(head, 0.117 * s, 0.036, 0.137);
    oval(...eye, 0.036, 0.033, 0.032, bat || phoenix ? 0xf27a24 : dark, bat || phoenix ? 1 : 0, 4);
    const hip = at(chest, 0.124 * s, -0.212, 0),
      f = step * s;
    const heel = offset(hip, 0, -0.281, -0.115 + f * 0.42),
      ankle = [hip[0], hung ? hip[1] - 0.391 : 0.058 + 0.447 * Math.max(0, f), hung ? -0.294 : 0.057 + f];
    link(hip, heel, 0.09, 0.037, c, 27, 5);
    link(heel, ankle, 0.04, 0.027, bat ? dark : beak, 0, 5);
    for (let i = -1; i <= 1; i++)
      link(ankle, offset(ankle, 0.084 * i, -0.058, hung ? 0.113 : 0.156), 0.028, 0, bat ? ivory : beak, 0, 4);
  }
  if (!bat)
    for (let i = -4; i <= 4; i++) {
      const p = at(chest, 0.044 * i, 0, -0.302);
      const q = at(
        chest,
        (turkey ? 0.19 : 0.084) * i,
        chicken ? 0.841 - 0.026 * i * i : phoenix ? 0.201 * turn : -0.17,
        -(phoenix ? 1.92 : chicken ? 0.711 : 1.074) + 0.012 * i * i,
      );
      tri(p, offset(q, -0.134, 0, 0), offset(q, 0.134, 0.027, 0.014), tint(c, 0.679 + 0.148 * (i % 3)), mat);
      link(p, q, 0.064, 0.023, i % 2 ? c : edge, mat, 4);
      if (phoenix || turkey)
        link(q, offset(q, 0.018 * i, 0.194, -0.155), 0.072, 0, phoenix ? beak : ivory, phoenix ? 18 : 0, 4);
    }
}
export function amphibian(r, m, pose, low, kind) {
  const { link, oval, tri } = r,
    { attack, step, wave } = pose;
  const walrus = kind === 'walrus',
    fish = kind === 'dolphin',
    frog = kind === 'toad',
    hydra = kind === 'hydra';
  const saur = m.body === 1290 || m.body === 730 || m.body === 716,
    trike = m.body === 1415;
  const mat = walrus ? 27 : fish || frog ? 17 : 26;
  const c = m.color ?? (walrus ? 0x785841 : fish ? 0x637177 : frog ? 0x727443 : trike ? 0x835837 : 0x536142);
  const shade = tint(c, 0.648),
    pearl = walrus || fish ? 0xb5b6a9 : 0xbea36b;
  const y = fish ? 0.392 + 0.207 * wave : saur ? 1.009 : hydra ? 0.805 : 0.416;
  const root = rootJoint(0, y, -0.272);
  const neck = bone(root, 0.655, saur ? 0.416 : hydra ? 0.486 : frog ? 0.237 : 0.043 + 0.116 * attack);
  const n = low ? 4 : 7;
  oval(...root.p, 0.352, 0.335, 0.638, c, mat, n);
  link(root.p, neck.p, 0.342, 0.288, c, mat, n);
  oval(...neck.p, 0.318, 0.266, 0.384, c, mat, n);
  if (fish) tri(at(root, 0, 0.254, 0.413), at(root, 0, 0.229, -0.347), at(root, 0, 0.741, -0.354), shade, 17);
  if (!frog && !walrus) {
    let base = bone(root, 0, saur ? 0.12 : -0.109, Math.PI);
    const segments = low ? 6 : 11;
    for (let i = 0; i < segments; i++) {
      const u = i / segments,
        next = bone(
          base,
          (saur ? 2.16 : 1.579) / segments,
          0.023,
          (0.936 * Math.sin(u * 6.28 + wave * 1.03 + step * 4.1)) / segments,
        );
      const width = 0.243 * (1 - u);
      link(base.p, next.p, width, Math.max(0.017, width - 0.243 / segments), c, mat, n);
      if (!fish)
        link(at(base, 0, width * 0.71, 0), at(base, 0, width * 1.44, 0.102), width * 0.27, 0, shade, mat, 4);
      base = next;
    }
    if (fish)
      for (const s of sides) tri(base.p, at(base, 0.56 * s, 0, 0.249), at(base, 0, 0.043, -0.283), shade, 17);
  }
  for (const s of sides) {
    if (walrus || fish) {
      const q = at(neck, 0.621 * s, -0.249, -0.452);
      link(neck.p, q, 0.137, 0.037, shade, mat, n);
      tri(q, at(neck, 0.173 * s, 0, -0.234), at(neck, 0.302 * s, -0.175, 0.017), shade, mat);
      if (walrus) link(root.p, at(root, s * 0.26, -0.27, -0.88), 0.199, 0.045, shade, mat, n);
    } else
      for (const d of sides) {
        const f = d * s * step,
          rear = d < 0;
        const hip = at(rear ? root : neck, 0.236 * s, -0.061, 0);
        const knee = offset(
          hip,
          s * (saur ? 0.082 : 0.271),
          saur ? -0.402 : -0.041,
          (rear ? 0.24 : -0.178) + f * 0.411,
        );
        const heel = offset(knee, -0.017 * s, saur ? -0.294 : -0.141, (rear ? -0.329 : 0.186) + 0.038 * f);
        const toe =
          saur && !rear
            ? offset(knee, 0.036 * s, 0.025, 0.184)
            : [heel[0], 0.066 + 0.42 * Math.max(f, 0), hip[2] + f + 0.183];
        const rad = saur && !rear ? 0.073 : rear ? 0.196 : 0.107;
        link(hip, knee, rad, rad * 0.685, c, mat, n);
        if (!saur || rear) link(knee, heel, rad * 0.724, rad * 0.44, shade, mat, n);
        link(saur && !rear ? knee : heel, toe, rad * 0.503, rad * 0.431, c, mat, n);
        for (let i = -1; i < 2; i++)
          link(toe, offset(toe, 0.08 * i, -0.066, 0.181), 0.033, 0, frog ? shade : ivory, 0, 4);
      }
  }
  const count = hydra ? 3 : 1;
  for (let i = 0; i < count; i++) {
    const turn = i - (count - 1) * 0.5;
    const base = bone(neck, hydra ? 0.74 : 0.093, hydra ? 0.716 + 0.141 * wave : 0.118, turn * 0.939);
    const head = bone(
      base,
      hydra ? 0.548 : 0.154,
      hydra ? -0.895 - 0.332 * attack + 0.197 * Math.sin(i + wave) : saur ? -0.658 : -0.121,
      -turn * 0.712 + 0.122 * wave,
    );
    const nose = at(head, 0, -0.044, frog ? 0.342 : walrus ? 0.328 : 0.632);
    if (hydra) {
      link(neck.p, base.p, 0.167, 0.131, shade, 26, n);
      link(base.p, head.p, 0.149, 0.144, c, 26, n);
    }
    oval(...head.p, frog ? 0.377 : 0.233, walrus ? 0.286 : 0.196, 0.308, c, mat, n);
    link(head.p, nose, frog ? 0.182 : 0.146, fish ? 0.036 : frog ? 0.017 : 0.117, c, mat, n);
    const jaw = bone(head, frog ? 0.288 : 0.561, -0.237 - 0.419 * attack);
    link(at(head, 0, -0.116, 0), at(jaw, 0, -0.065, 0), 0.142, fish ? 0.027 : 0.081, pearl, mat, n);
    if (frog) oval(...at(head, 0, -0.16, 0.101), 0.212, 0.139 + 0.049 * wave, 0.182, pearl, 17, 6);
    for (const s of sides) {
      const eye = at(head, s * (frog ? 0.25 : 0.164), frog ? 0.114 : 0.078, 0.161);
      if (frog) oval(...eye, 0.104, 0.126, 0.118, c, mat, n);
      oval(
        ...offset(eye, 0.029 * s, 0.033, frog ? 0.096 : 0.03),
        0.037,
        0.034,
        0.031,
        frog || saur || hydra ? 0xc49433 : dark,
        hydra ? 1 : 0,
        4,
      );
      if (walrus)
        link(at(head, 0.123 * s, -0.061, 0.22), at(head, 0.178 * s, -0.432, 0.328), 0.045, 0, ivory, 0, 5);
      if (trike || hydra) {
        tri(
          at(head, 0, 0.141, 0.04),
          at(head, s * 0.421, 0.474, -0.35),
          at(head, s * 0.229, -0.058, 0.01),
          shade,
          26,
        );
        link(at(head, s * 0.138, 0.153, 0.083), at(head, s * 0.266, 0.443, 0.427), 0.082, 0, ivory, 0, 5);
      }
      if (!low && !frog && !fish && !walrus)
        for (let j = 0; j < 7; j++) {
          const p = at(head, s * (0.158 - j * 0.011), -0.091, 0.248 + j * 0.052);
          link(p, offset(p, 0.012 * s, -0.064 - (j % 2) * 0.024, 0), 0.016, 0, ivory, 0, 4);
        }
    }
  }
}
