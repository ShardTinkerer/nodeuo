import { tint } from './diorama-craft.js';
import { bone, at, rootJoint } from './diorama-skeleton.js';
import { bodyShape, mammalShapes } from './diorama-fauna.js';
import { winterCoat } from './diorama-field-anatomy.js';
import { footHeight } from './diorama-footing.js';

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
const across = [1, 0, 0];
// Build one continuous skin from the croup to the throat. The belly
// tucks up behind the ribcage on a cat and stays deep on a plantigrade.
function pelt(r, pelvis, chest, nape, w, hip, skull, c, bear, cat) {
  const spine = (u, rise) => [
    chest.p[0] * u,
    pelvis.p[1] + (chest.p[1] - pelvis.p[1]) * u + w * rise,
    pelvis.p[2] + (chest.p[2] - pelvis.p[2]) * u,
  ];
  r.sweep(
    [
      [at(pelvis, 0, -0.07 * hip, -1.32 * hip), 0],
      [at(pelvis, 0, 0, -0.88 * hip), hip * 0.79, hip * 0.91],
      [pelvis.p, hip, hip * 1.17],
      [spine(0.26, bear ? -0.14 : 0.043), w * (bear ? 1.04 : 0.85), w * (bear ? 1.27 : cat ? 0.94 : 1.02)],
      [spine(0.56, -0.079), w, w * (bear ? 1.29 : 1.21)],
      [spine(0.81, -0.035), w * 1.045, w * (bear ? 1.41 : 1.31)],
      [chest.p, w * 0.97, w * (bear ? 1.31 : 1.26)],
      [at(chest, 0, w * 0.07, w * 0.71), w * 0.736, w * 0.98],
      [at(chest, 0, w * 0.08, w * 1.12), 0],
    ],
    across,
    c,
    27,
    9,
  );
  r.sweep(
    [
      [at(chest, 0, 0, -w * 0.45), w, w * 1.164],
      [at(chest, 0, w * 0.248, w * 0.28), w * 0.97, w * 1.091],
      [at(nape, 0, -skull * 0.12, -skull * 0.27), skull * (cat ? 0.97 : 1.191), skull * 1.148],
      [at(nape, 0, -skull * 0.093, skull * 0.41), skull * 0.866, skull * 0.837],
    ],
    across,
    c,
    27,
    7,
  );
}

// Keep front and rear feet in separate tracks. The upper arm descends
// backwards, the thigh forwards, and the rear hock bends back again.
function pawLimb(r, root, elbow, ankle, paw, w, front, bear, c) {
  const shoulder = offset(root, 0, 1.49 * w, front ? -w * 0.49 : 0);
  const bulge = (t) => root.map((x, i) => x + (elbow[i] - x) * t);
  const pad = (t) => ankle.map((x, i) => x + (paw[i] - x) * t);
  const muscle = front ? 1.72 : 1.96;
  r.sweep(
    [
      [shoulder, 0],
      [bulge(0.058), w * muscle, w * 2.201],
      [bulge(0.47), w * (muscle - 0.139), w * (front ? 1.85 : 2.183)],
      [elbow, w * 1.242, w * (front ? 1.41 : 1.633)],
      [ankle, w * 0.862, w * (front ? 0.97 : 1.093)],
      [pad(0.62), w * (bear ? 0.931 : 0.752), w * 0.795],
      [paw, w * 0.793, w * 0.736],
    ],
    across,
    c,
    27,
    6,
  );
}

export function quadruped(r, m, pose, low, kind) {
  const { oval, link, tri, taper } = r,
    { attack, step, wave, recoil } = pose;
  const id = m.body,
    [h, girth, rump, neck, size, snout, boneWidth, base] = mammals[kind],
    [back, throat, face, reachNose, hips, posture] = bodyShape(mammalShapes, id);
  const width = girth * (1 + pose.stock + 0.024 * pose.breathe),
    haunch = rump * (hips + pose.stock * 0.6),
    skull = size * face,
    muzzle = snout * (reachNose - pose.stock);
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
  const predator = canine || feline || bear;
  const coat =
      m.color ?? (m.trait === 'ice' ? 0xb9c8cb : m.trait === 'ember' ? 0x4c3432 : (hides[id] ?? base)),
    shade = tint(coat, 0.687),
    light = tint(coat, 1.281),
    foot = hoof ? dark : tint(coat, 0.64);
  const infernal = id === 98 || id === 127,
    mane = id === 1426 || id === 251;
  const len = back * (rat ? 0.676 : rabbit ? 0.47 : bear || bull ? 1.103 : feline ? 0.929 : 0.816);
  const flex = step * (predator ? (bear ? 0.063 : 0.116) : 0.193),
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
  const rise = predator ? Math.abs(pose.lift) * (bear ? 0.159 : m.running ? 0.407 : 0.214) : 0;
  const study = canine && !low && !m.bindSkin && m.study;
  const pelvis = rootJoint(
    0,
    Math.max(h * 0.939, haunch + 0.024) + rise - (study ? (m.brace ?? 0) : 0),
    -len * 0.478,
  );
  const lower = pose.nuzzle * (deer ? 1.89 : rat || rabbit ? 0.42 : hoof ? 0.83 : 0.72);
  const chest = bone(
    pelvis,
    len,
    0.063 + Math.abs(flex) + 0.063 * recoil - 0.077 * attack + 0.011 * pose.breathe - 0.09 * pose.nuzzle,
    flex + pose.quiver * 0.05 + (study ? (m.bank ?? 0) : 0),
  );
  const nape = bone(
    chest,
    neck * throat,
    0.34 + pitch + posture + recoil * 0.468 - 0.37 * attack - lower + 0.17 * pose.alert,
    pose.look * 0.32 + (study ? (m.bank ?? 0) * 1.32 : 0),
  );
  // Extend the skull beyond the shoulder volume. Brows must clear
  // the mane from the side as well as a head-on camera at ground level.
  const reach = bear || bull || boar ? 1.48 : sheep || rat ? 1.311 : 1.053;
  const head = bone(
    nape,
    skull * reach,
    -pitch - (bull ? 0.242 : 0.498) + wave * 0.061 + 0.331 * attack + lower * (deer ? 0.52 : 0.22),
    wave * 0.098 + pose.look + pose.quiver * 0.225,
  );
  const nose = at(head, 0, -0.163 * skull, muzzle + skull * 0.311);
  const jaw = bone(
    head,
    muzzle + 0.037,
    -0.214 - (hoof ? 0.135 : 0.627) * attack - (canine ? 0.095 * (1 + wave) * pose.alert : 0),
  );
  if (study === 2) winterCoat(r, head, jaw, chest, skull, muzzle, coat, pose);
  const n = low ? 5 : study === 2 ? 10 : 7;
  if (predator && !low) pelt(r, pelvis, chest, nape, width, haunch, skull, coat, bear, feline);
  else {
    oval(...pelvis.p, haunch, haunch * 1.173, haunch * 1.314, coat, 27, n);
    link(pelvis.p, chest.p, haunch * 0.939, width, coat, 27, n + 1);
    oval(...chest.p, width, width * (bear ? 1.209 : 1.264), width * 1.106, coat, 27, n);
    link(chest.p, nape.p, width * 0.919, skull * 0.973, coat, 27, n);
  }
  if (rat || sheep || rabbit || bull || boar || (bear && low))
    oval(
      ...at(chest, 0, rat ? 0.04 : -0.053, -len * 0.442),
      width * 1.044,
      width * (rat ? 1.01 : 1.161),
      len * 0.683,
      coat,
      27,
      n + 1,
    );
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
  // The offline skin compiler needs constant topology across a bite.
  if ((attack > 0.09 || m.bindSkin) && !hoof)
    link(at(head, 0, -0.078, 0.013), at(jaw, 0, 0.005, -0.054), skull * 0.423, tip * 0.438, 0x783e3a, 17, 5);
  for (const s of sides) {
    const ear = at(head, skull * 0.637 * s, skull * 0.472, -skull * 0.148);
    const eye = at(
      head,
      skull * (feline ? 0.568 : 0.691) * s,
      skull * 0.197,
      skull * (feline ? 0.814 : 0.695),
    );
    oval(
      ...eye,
      skull * (feline ? 0.188 : 0.158),
      skull * (bear ? 0.107 : 0.139),
      skull * 0.128,
      infernal ? 0xff8125 : dark,
      infernal ? 1 : 0,
      4,
    );
    if (!low) {
      const brow = offset(eye, s * 0.011, 0.024, -0.007);
      link(brow, offset(brow, -0.052 * s, -0.013, 0.028), 0.021, 0.009, shade, 27, 4);
      if (predator) {
        const iris = at(
          head,
          s * skull * (feline ? 0.627 : 0.773),
          skull * 0.176,
          skull * (feline ? 0.92 : 0.789),
        );
        const irisColor = infernal ? 0xff982a : bear ? 0x915936 : feline ? 0xb9b768 : 0xe7a941;
        oval(...iris, skull * 0.109, skull * 0.101, skull * 0.078, irisColor, 16, 4);
        const pupil = offset(iris, s * skull * 0.049, 0.001, skull * 0.052);
        oval(...pupil, skull * (feline ? 0.043 : 0.063), skull * 0.078, skull * 0.042, 0x100f10, 16, 4);
        tri(
          offset(pupil, 0, skull * 0.017, skull * 0.056),
          offset(pupil, s * skull * 0.039, skull * 0.074, skull * 0.047),
          offset(pupil, -s * skull * 0.029, skull * 0.068, skull * 0.053),
          ivory,
          1,
        );
        const cheek = at(head, s * skull * 0.748, -skull * 0.151, skull * 0.349);
        oval(...cheek, skull * 0.36, skull * 0.518, skull * 0.591, coat, 27, 6);
        const pad = at(head, s * tip * 0.625, -skull * 0.309, muzzle + skull * 0.063);
        oval(...pad, tip * 0.85, tip * 0.727, tip * 1.16, light, 27, 7);
        const nostril = offset(nose, tip * 0.502 * s, tip * 0.071, tip * 0.424);
        link(nostril, offset(nostril, s * tip * 0.131, tip * 0.192, 0.002), tip * 0.16, 0, 0x100b09, 0, 4);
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
    if (!low && !predator) link(eye, offset(eye, 0.019 * s, 0.005, 0.021), 0.011, 0.007, ivory, 1, 4);
    if (rat || bear) {
      oval(
        ...offset(ear, 0.036 * s, bear ? 0.101 : 0.081, 0),
        skull * 0.421,
        skull * 0.41,
        skull * 0.174,
        rat ? 0xac7963 : shade,
        27,
        5,
      );
      if (bear && !low)
        oval(
          ...offset(ear, s * 0.036, 0.101, skull * 0.09),
          skull * 0.299,
          skull * 0.27,
          skull * 0.14,
          dark,
          27,
          4,
        );
    } else {
      const earTip = at(
        head,
        s * skull * ((hoof ? 1.787 : 1.034) + pose.quiver * 0.24),
        skull *
          ((rabbit ? 2.978 : id === 217 ? 0.082 : hoof ? 0.716 : mane ? 1.137 : feline ? 1.359 : 1.624) +
            0.27 * pose.alert -
            (predator ? 0.183 * attack - 0.061 * wave * s : 0) +
            (s === pose.side ? pose.stock * 1.9 : 0)),
        -skull *
          ((rabbit ? 0.857 : 0.612) +
            s * pose.quiver * 0.34 +
            pose.nuzzle * 0.24 +
            (predator ? 0.32 * attack : 0)),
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
    if ((id === 1416 || attack > 0.09 || m.bindSkin) && !hoof && !low) {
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
      const travel = predator
        ? Math.min(Math.abs(step), len * (bear ? 0.218 : 0.289)) * Math.sign(step)
        : step;
      const f = travel * s * d * (rabbit ? s : predator ? 1 : 0.87),
        lift = Math.max(pose.lift * s * d * (rabbit ? s : 1), 0);
      const root = at(anchor, (front ? width : haunch) * 0.598 * s, -0.024, 0);
      if (predator) {
        root[1] += lift * 0.196;
        root[2] += f * (front ? 0.273 : 0.126);
      }
      const elbow = [
        root[0] * 1.18,
        h * 0.541 + (predator ? lift * 0.367 : 0),
        root[2] - (front ? 0.119 : -0.126) + f * 0.411,
      ];
      const ankle = [
        elbow[0],
        h * 0.261 + lift * (predator ? 0.77 : 0.432),
        root[2] - (front ? 0.033 : 0.106) + f * 0.641,
      ];
      // The sniff and shake move the shoulders, never the planted toes.
      let ground = (m.grade ?? 0) * (d * 0.5 + f);
      const restZ = front ? len * (Math.cos(0.063) - 0.478) : -len * 0.478;
      const restX = (front ? girth * (1 + pose.stock) : haunch) * 0.598 * 1.18 * s;
      const paw = [
        predator ? restX + s * lift * 0.137 : step || pose.lift ? ankle[0] : restX,
        w * 0.81 + lift + ground,
        (!predator && (step || pose.lift) ? root[2] : restZ) + f + 0.022,
      ];
      if (study && m.footing) {
        const [x, y, z] = r.point(paw[0], 1, paw[2]);
        const scaleY = y - m.y;
        const support = footHeight(m, x - m.x, z - m.z, 0, ground * scaleY) / scaleY;
        paw[1] += support - ground;
        ground = support;
      }
      elbow[1] += ground * 0.41;
      ankle[1] += ground * 0.78;
      if (predator && !low) pawLimb(r, root, elbow, ankle, paw, w, front, bear, coat);
      else {
        link(root, elbow, w * (bear ? 1.836 : 2.031), w * 1.217, coat, 27, n - 1);
        if (!low) oval(...root, w * 1.916, w * 2.761, w * 2.163, coat, 27, 7);
        link(elbow, ankle, w * 1.222, w * 0.892, shade, 27, n - 1);
        link(ankle, paw, w * 0.902, w * 0.851, coat, 27, n - 1);
      }
      if (hoof)
        taper(
          paw[0],
          ground + lift,
          paw[2] + 0.021,
          w * 1.118,
          w * 1.376,
          w * 0.91,
          w * 1.016,
          w * 1.43,
          foot,
          0,
          5,
        );
      else oval(...offset(paw, 0, 0, w * 0.583), w * 1.119, w * 0.81, w * 1.631, foot, 27, low ? 4 : 5);
      if (!low && (bear || canine || feline))
        for (let j = -1; j < 2; j++) {
          const p = offset(paw, j * 0.542 * w, -w * 0.169, w * 1.173);
          link(p, offset(p, 0.011 * j, -0.398 * w, w * 1.253), 0.318 * w, 0, ivory, 0, 4);
        }
    }
    if (!low && predator && id !== 246) {
      // Short cheek guards and a longer throat ruff. Each lock lies back
      // with the coat, leaving the muzzle free to hinge during a bite.
      for (let i = 0; i < 4; i++) {
        const side = skull * s;
        const root = at(head, side * (0.887 - i * 0.091), skull * (0.052 - i * 0.191), skull * 0.163);
        const point = at(
          head,
          side * (1.287 - i * 0.092),
          skull * (-0.122 - i * 0.323),
          -skull * (feline ? 0.22 : 0.52),
        );
        link(root, point, skull * 0.257, 0, i < 1 ? shade : light, 27, 5);
      }
      if (canine || mane || bear)
        for (let i = 0; i < 4; i++) {
          const tuft = at(chest, s * width * (0.347 + i * 0.172), width * (0.998 - i * 0.112), -i * 0.043);
          link(
            tuft,
            offset(tuft, s * width * 0.279, width * (0.421 - i * 0.231), -width * 1.003),
            width * 0.266,
            0,
            i % 2 ? coat : shade,
            27,
            5,
          );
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
      tuft ? (id === 246 ? 0.245 : -0.832 + 0.33 * pose.alert + 0.21 * attack) : hoof ? -1.237 : -0.402,
      Math.PI + j * 0.29 - (id === 246 ? 0.58 : 0),
    );
    for (let i = 0; i < segments; i++) {
      const q = bone(
        tail,
        rat ? 0.181 : hoof ? 0.121 : 0.149,
        tuft ? 0.146 : rat ? (i < 3 ? -0.191 : 0.248) : feline ? 0.167 : 0.052,
        wave * 0.162 +
          step * 0.237 +
          pose.quiver * 0.073 +
          0.12 * pose.alert * Math.sin(i * 0.7 + pose.seethe * 6),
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
        id === 246 && !low ? 5 : n - 1,
      );
      tail = q;
    }
  }
}
// One slightly cambered vane, with the rachis above the membrane.
// The outer web is narrower than the trailing web on a primary.
function feather(r, base, tip, dx, dy, dz, c, mat) {
  const middle = base.map((v, k) => v * 0.39 + tip[k] * 0.61);
  const ridge = offset(middle, 0, 0.027, 0);
  const outer = offset(middle, dx * 0.68, dy * 0.68, dz * 0.68);
  const inner = offset(middle, -dx, -dy, -dz);
  const darkWeb = tint(c, 0.746);
  r.tri(base, outer, ridge, c, mat);
  r.tri(ridge, outer, tip, c, mat);
  r.tri(inner, base, ridge, darkWeb, mat);
  r.tri(inner, ridge, tip, darkWeb, mat);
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
  // Corvids walk with closed wings. Keep them grounded across each
  // zero crossing of a stride. Only a run opens both wings for flight.
  const hung = crow ? !!m.running : !chicken && (bat || m.body !== 254);
  const hop = crow && !hung ? 0.314 * pose.hop : 0;
  const peck = hung ? 0 : (crow ? 0.64 : 0.82) * pose.nuzzle;
  const chest = rootJoint(
    0,
    hung ? 1.32 + 0.139 * wave : (crow ? 0.664 : 0.839) + hop + Math.abs(step) * 0.16 - 0.26 * peck,
    0,
  );
  const neck = bone(
    chest,
    m.body === 254 ? 0.771 : chicken ? 0.414 : crow ? 0.303 : 0.219,
    (chicken ? 1.103 - attack * 0.741 : crow && !hung ? 0.913 - attack * 0.92 : 0.521 - attack * 0.31) -
      peck * (chicken ? 1.64 : 0.98),
  );
  const head = bone(
    neck,
    0.254,
    (crow && !hung ? -0.725 : -0.455) + 0.104 * wave - peck * 0.39,
    0.13 * turn + 1.21 * pose.look,
  );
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
  if (crow && !low) {
    r.sweep(
      [
        [at(chest, 0, -0.123, -0.585), 0],
        [at(chest, 0, -0.074, -0.346), 0.184, 0.192],
        [at(chest, 0, -0.036, -0.135), 0.258, 0.279],
        [at(chest, 0, 0.032, 0.093), 0.277, 0.326],
        [at(chest, 0, 0.099, 0.309), 0.227, 0.218],
        [at(chest, 0, 0.151, 0.453), 0],
      ],
      across,
      c,
      27,
      9,
    );
  } else oval(...chest.p, crow ? 0.27 : 0.312, crow ? 0.312 : 0.369, 0.539, c, 27, n);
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
  const bill = at(
    head,
    0,
    -0.034,
    (m.body === 254 ? 0.697 : bat ? 0.281 : crow ? 0.449 : 0.359) + pose.stock * 0.42,
  );
  if (crow && !low) {
    r.sweep(
      [
        [at(head, 0, 0.017, 0.102), 0.098, 0.061],
        [at(head, 0, 0.033, 0.213), 0.074, 0.053],
        [at(head, 0, 0.018, 0.352), 0.053, 0.037],
        [bill, 0],
      ],
      across,
      0x343744,
      16,
      7,
    );
    link(
      at(head, 0, -0.042, 0.117),
      at(head, 0, -0.041 - attack * 0.104, 0.423),
      0.065,
      0.013,
      0x10121a,
      16,
      6,
    );
  } else link(head.p, bill, 0.146, bat ? 0.076 : 0.031, bat ? edge : beak, 0, 6);
  if (!bat && !crow && m.body !== 254) link(bill, offset(bill, 0, -0.088, -0.03), 0.037, 0, beak, 0, 4);
  if (crow && !low) {
    for (const s of sides) {
      oval(...at(head, 0.143 * s, 0.049, 0.089), 0.033, 0.034, 0.033, 0x646d77, 0, 5);
      oval(...at(head, 0.16 * s, 0.049, 0.089), 0.027, 0.027, 0.027, 0x0d1117, 0, 5);
      oval(...at(head, 0.179 * s, 0.055, 0.101), 0.007, 0.008, 0.008, 0xb9cdd5, 1, 4);
      for (let i = 0; i < 5; i++) {
        const base = at(head, s * (0.067 + 0.017 * i), -0.122, 0.061 - i * 0.049);
        const tip = at(head, s * (0.051 + 0.031 * i), -0.378 + 0.023 * i, -i * 0.082);
        feather(r, base, tip, 0.044 * s, 0, 0.032, i % 2 ? c : tint(c, 1.4), 27);
      }
    }
  }
  if (chicken && m.body !== 716) {
    for (let i = 0; i < 4; i++)
      oval(...at(head, 0, 0.131, -0.139 + i * 0.073), 0.042, 0.171 - 0.012 * i, 0.051, 0x972d19, 17, 4);
    link(at(head, 0, -0.067, 0.157), at(head, 0, -0.286, 0.104), 0.075, 0.029, 0x9c3620, 17);
  }
  for (const s of sides) {
    const shoulder = rootJoint(...at(chest, 0.194 * s, 0.103, 0.155));
    const flap = hung ? 0.76 * wave - 0.367 * attack : -0.387 + 0.114 * wave + hop * 2.8 + pose.quiver * 0.38;
    const elbow = bone(shoulder, hung ? 0.575 : 0.291, flap, s * (hung ? 1.43 : crow ? 2.767 : 2.182));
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
      if (hung && !bat) {
        const long = Math.sin(u * Math.PI);
        const tip = 0.601 + u * 1.329;
        p[0] = s * (0.194 + (tip - 0.194) * Math.cos(flap * 0.79));
        p[2] = -0.777 + u * 0.712 - 0.133 * long + 0.07 * turn * u;
        p[1] = first[1] * (1 - u) + wrist.p[1] * u + 0.196 * long + (0.302 * turn + flap * 0.494) * u;
      } else if (hung) {
        p[0] = s * (0.604 + u * 1.294);
        p[2] = -0.912 + u * 0.779 + 0.182 * Math.sin(u * 3.14159);
        p[1] = wrist.p[1] - 0.241 + (0.347 * turn - 0.162) * u;
      } else if (crow) {
        p[0] = s * (0.178 + u * 0.098 + 0.043 * Math.sin(Math.PI * u));
        p[1] = chest.p[1] - 0.224 + 0.169 * u + 0.04 * wave;
        p[2] = -0.456 - u * 0.381;
      }
      const middle = offset(p, -0.066 * s, 0.054, 0.143);
      tri(wrist.p, previous, middle, macaw ? (i % 2 ? 0xf3b932 : 0x1d7b86) : i % 2 ? edge : c, bat ? 17 : 15);
      tri(previous, p, middle, phoenix ? beak : tint(c, 0.678 + (i % 3) * 0.093), mat);
      tri(middle, p, wrist.p, tint(c, 0.939 + (i % 2) * 0.16), 15);
      if (!low || bat) link(wrist.p, p, bat ? 0.022 : 0.033, 0.005, edge, bat ? 0 : 15, 4);
      if (!low && !bat) {
        const root = at(shoulder, s * 0.036, 0.047 - 0.109 * (1 - u), -0.096 * u);
        const base = hung ? offset(wrist.p, -s * (1 - u) * 0.64, 0.045, 0) : root;
        const tip = offset(p, s * (hung ? 0.106 * u : 0.023), 0.032, -0.132 + 0.043 * u);
        feather(
          r,
          base,
          tip,
          s * (hung ? 0.143 : 0.031),
          hung ? 0 : 0.034,
          0.071,
          tint(c, 1.013 + 0.164 * (i % 3)),
          mat,
        );
      }
      previous = p;
    }
    if (bat) {
      link(at(head, 0.098 * s, 0.094, -0.017), at(head, 0.18 * s, 0.323, -0.049), 0.09, 0, edge, 17, 5);
      link(at(head, 0.053 * s, -0.055, 0.231), at(head, 0.05 * s, -0.138, 0.231), 0.018, 0, ivory);
    }
    const eye = at(head, 0.117 * s, 0.036, 0.137);
    if (!crow || low)
      oval(...eye, 0.036, 0.033, 0.032, bat || phoenix ? 0xf27a24 : dark, bat || phoenix ? 1 : 0, 4);
    if (!crow && !bat && !low) oval(...offset(eye, s * 0.019, 0.009, 0.022), 0.009, 0.01, 0.01, ivory, 1, 4);
    const hip = at(chest, 0.124 * s, -0.212, 0),
      f = step * s;
    const heel = offset(hip, 0, crow && !hung ? -0.177 + 0.126 * peck : -0.281, -0.115 + f * 0.42),
      ankle = [
        hip[0],
        hung ? hip[1] - 0.391 : 0.058 + hop + (crow ? Math.max(0, pose.lift * s) : 0.447 * Math.max(0, f)),
        hung ? -0.294 : 0.057 + f,
      ];
    link(hip, heel, 0.09, 0.037, c, 27, 5);
    link(heel, ankle, 0.04, 0.027, bat ? dark : beak, 0, 5);
    if (crow) link(ankle, offset(ankle, 0, -0.058, -0.095), 0.024, 0, beak, 16, 4);
    for (let i = -1; i <= 1; i++)
      link(ankle, offset(ankle, 0.084 * i, -0.058, hung ? 0.113 : 0.156), 0.028, 0, bat ? ivory : beak, 0, 4);
  }
  if (!bat)
    for (let i = -4; i <= 4; i++) {
      const p = at(chest, 0.044 * i, 0, -0.302);
      const q = at(
        chest,
        (turkey ? 0.19 : crow && !hung ? 0.044 : 0.084) * i,
        chicken ? 0.841 - 0.026 * i * i : phoenix ? 0.201 * turn : crow ? -0.261 + 0.052 * wave : -0.17,
        -(phoenix ? 1.92 : chicken ? 0.711 : crow ? 1.189 : 1.074) + 0.012 * i * i,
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
