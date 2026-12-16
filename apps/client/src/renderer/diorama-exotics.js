import { tint } from './diorama-craft.js';
import { rootJoint, bone, at } from './diorama-skeleton.js';

const sides = [-1, 1];
const ivory = 0xc9bca1,
  iron = 0x57534a,
  brass = 0xb48c49;

function reptileEye(r, eye, s, c, low) {
  const [x, y, z] = eye;
  r.oval(x, y, z, 0.036, 0.042, 0.047, 0xce963c, 0, 5);
  if (low) return;
  r.link(
    [x + s * 0.033, y - 0.027, z + 0.017],
    [x + s * 0.032, y + 0.027, z + 0.017],
    0.009,
    0.008,
    0x211c13,
    0,
    5,
  );
  r.tri(
    [x + s * 0.041, y + 0.013, z + 0.012],
    [x + s * 0.042, y + 0.023, z + 0.019],
    [x + s * 0.042, y + 0.009, z + 0.024],
    0xffeaaf,
    1,
  );
  r.link(
    [x - s * 0.019, y + 0.07, z - 0.112],
    [x + s * 0.029, y + 0.022, z + 0.085],
    0.055,
    0.016,
    tint(c, 1.31),
    26,
    6,
  );
  r.link(
    [x - s * 0.019, y - 0.041, z - 0.062],
    [x + s * 0.012, y - 0.033, z + 0.054],
    0.018,
    0.011,
    tint(c, 0.63),
    26,
    5,
  );
}
const palette = {
  1285: 0x9a5c3a,
  1286: 0x597459,
  1287: 0x6a764a,
  1290: 0x87523b,
  1291: 0x5d6645,
  1292: 0x776038,
  1400: 0x614736,
  1415: 0x765540,
};

// The toes follow a common contact plane. The upper joint is ahead of
// the hip, the hock behind it, and each toe ends in a separate claw.
function legs(r, pose, low, coat, quad, h, z, width, fur = false) {
  const n = low ? 4 : 6;
  for (const s of sides)
    for (const d of quad ? sides : [-1]) {
      const x = s * width,
        f = s * d,
        step = f * pose.step * (quad ? 0.78 : 1);
      const lift = Math.max(0, f * pose.lift);
      const hip = [x * 0.81, h, d * z];
      const knee = [x * 1.14, 0.59 * h + lift * 0.5, d * z + (d > 0 && !fur ? -0.115 : 0.252) + step * 0.42];
      const hock = [x * 1.19, 0.32 * h + lift * 0.62, d * z - 0.108 + step * 0.77];
      const heel = [x * 1.24, 0.071 + lift, d * z + step];
      const mat = fur ? 27 : 26;
      if (!low && !fur) {
        const muscle = [x, 0.8 * h + lift * 0.27, (hip[2] + knee[2]) * 0.5];
        r.sweep(
          [
            [[hip[0], hip[1] + h * 0.24, hip[2]], 0],
            [hip, width * 0.761, width * 0.886],
            [muscle, width * 0.719, width * 0.79],
            [knee, width * 0.5, width * 0.57],
            [hock, width * 0.311, width * 0.381],
            [heel, 0.069, 0.064],
          ],
          [1, 0, 0],
          coat,
          mat,
          7,
        );
      } else {
        r.link(hip, knee, width * 0.84, width * 0.5, coat, mat, n);
        r.link(knee, hock, width * 0.49, width * 0.31, coat, mat, n);
        r.link(hock, heel, width * 0.31, width * 0.221, tint(coat, 0.81), mat, n);
        if (!low) {
          const k = width * 0.52;
          r.oval(...knee, k, k * 1.04, k, coat, mat, 6);
          r.oval(...hock, k * 0.621, k * 0.72, k * 0.672, tint(coat, 0.93), mat, 5);
        }
      }
      r.link(heel, [heel[0], heel[1] - 0.012, heel[2] + 0.18], 0.068, 0.052, coat, mat, n);
      if (!low)
        for (let j = -1; j < 2; j++) {
          const toe = [heel[0] + j * 0.057, heel[1] - 0.015, heel[2] + 0.137];
          r.link(
            toe,
            [toe[0] + j * 0.038, toe[1] - 0.038, toe[2] + 0.12 - 0.034 * Math.abs(j)],
            0.031,
            0.002,
            ivory,
            0,
            4,
          );
        }
    }
}

function dinosaur(r, m, p, low) {
  const id = m.body,
    c = m.color ?? palette[id] ?? 0x6b6344;
  const trike = id === 1415,
    sail = id === 1285,
    long = id === 1291 || id === 1292;
  const quad = trike || sail || id === 1287 || id === 1291;
  const carnivore = id === 1400 || id === 1290;
  const h = quad ? 0.76 : 1.04;
  const dark = tint(c, 0.57),
    light = tint(c, 1.31);
  const n = low ? 5 : 8;
  const hip = rootJoint(0, h + Math.abs(p.step) * 0.17, -0.36);
  const spine = bone(hip, 0.86, (quad ? 0 : 0.21) - 0.125 * p.attack + p.recoil * 0.17, p.step * 0.27);
  if (low) {
    r.oval(...hip.p, 0.39, 0.436, 0.49, c, 26, n);
    r.link(hip.p, spine.p, 0.419, quad ? 0.409 : 0.29, c, 26, n + 1);
    r.oval(...spine.p, 0.362, 0.383, 0.389, c, 26, n);
  }
  r.link(at(hip, 0, -0.32), at(spine, 0, -0.259), 0.11, 0.135, light, 26, n);
  legs(r, p, low, c, quad, h, 0.357, quad ? 0.297 : 0.245);
  const neck = bone(
    spine,
    long ? 1.174 : 0.46,
    (long ? 1.12 : trike ? 0.209 : 0.291) - (quad ? 0.147 : 0.361) * p.attack,
    p.wave * 0.07 + p.look * 0.368,
  );
  const head = bone(neck, 0.25, (long ? -1.27 : quad ? -0.26 : -0.58) + 0.357 * p.attack);
  const skull = carnivore ? 0.293 : trike ? 0.275 : 0.192;
  if (low) {
    r.link(spine.p, neck.p, 0.29, skull * 0.769, c, 26, n);
    r.link(neck.p, head.p, skull * 0.792, skull, c, 26, n);
  } else {
    const chest = quad ? 0.406 : 0.34;
    r.sweep(
      [
        [at(hip, 0, 0, -0.509), 0],
        [at(hip, 0, -0.038, -0.269), 0.313, 0.328],
        [hip.p, 0.416, 0.455],
        [at(spine, 0, -0.045, -0.417), 0.412 + 0.023 * p.wave, 0.459],
        [spine.p, chest, chest * 1.06],
        [at(neck, 0, 0, long ? -0.747 : -0.211), 0.267, 0.291],
        [at(neck, 0, 0, long ? -0.287 : -0.098), skull * 0.813, skull * 0.872],
        [neck.p, skull * 0.748, skull * 0.809],
        [head.p, skull * 0.769, skull * 0.76],
      ],
      [1, 0, 0],
      c,
      26,
      m.bindSkin ? 12 : 8,
    );
  }
  r.oval(...head.p, skull, skull * 1.061, skull * 1.137, c, 26, n);
  const nose = at(head, 0, 0.013, skull * 1.98);
  const jaw = bone(head, skull * 1.91, -0.152 - (carnivore ? 0.432 : 0.103) * p.attack);
  r.oval(...nose, skull * 0.491, skull * 0.496, skull * 0.321, tint(c, 0.83), 26, n);
  r.oval(...at(jaw, 0, -0.073), skull * 0.341, skull * 0.336, skull * 0.239, tint(light, 0.87), 26, n);
  r.link(head.p, nose, skull * 0.876, skull * 0.491, c, 26, n);
  r.link(at(head, 0, -0.097), at(jaw, 0, -0.073), skull * 0.541, skull * 0.346, light, 26, n);
  if (!low && carnivore) {
    r.link(at(head, 0, -0.096, 0.103), at(jaw, 0, 0.012, -0.029), 0.108, 0.065, 0x793d37, 17, 7);
    for (let i = 0; i < 5; i++) {
      const a = i / 5;
      const width = skull * (0.446 - a * 0.142);
      for (const s of sides) {
        const tip = at(jaw, s * width, 0.012, -(1 - a) * skull * 1.15);
        r.link(tip, [tip[0], tip[1] + 0.061, tip[2] - 0.019], 0.015, 0, ivory, 0, 4);
      }
    }
  }
  for (const s of sides) {
    const eye = at(head, s * skull * 0.89, skull * 0.18, skull * 0.544);
    reptileEye(r, eye, s, c, low);
    if (!low) {
      r.oval(
        ...at(head, s * skull * 0.361, skull * 0.232, skull * 2.15),
        0.019,
        0.023,
        0.032,
        0x261815,
        0,
        5,
      );
      r.link(
        at(head, s * skull * 0.79, -skull * 0.153, skull * 0.524),
        at(head, s * skull * 0.378, -skull * 0.311, skull * 1.996),
        0.041,
        0.016,
        tint(c, 0.51),
        26,
        7,
      );
    }
    if (!quad) {
      const arm = at(spine, s * 0.286, 0.005, 0.041);
      const elbow = at(spine, s * 0.374, -0.311, -0.033);
      const wrist = at(spine, s * 0.35, -0.385, 0.245 + 0.337 * p.attack);
      r.link(arm, elbow, 0.098, 0.068, c, 26, n);
      r.link(elbow, wrist, 0.066, 0.04, c, 26, n);
      for (const j of sides)
        r.link(wrist, [wrist[0] + j * 0.045, wrist[1] - 0.087, wrist[2] + 0.082], 0.026, 0, ivory, 0, 4);
    }
    if (!low && carnivore)
      for (let i = 0; i < 6; i++) {
        const t = i / 6;
        const fang = at(head, s * skull * (0.62 - t * 0.262), -skull * 0.337, skull * (0.57 + t * 1.52));
        r.link(fang, [fang[0], fang[1] - 0.091, fang[2] - 0.017], 0.024, 0, ivory, 0, 4);
      }
    if (trike) {
      r.link(at(head, s * 0.156, 0.181), at(head, s * 0.223, 0.49, 0.721), 0.089, 0, ivory, 0, n);
      let prev = at(head, 0, 0.656, -0.261);
      for (let j = 1; j <= 6; j++) {
        const a = j * 0.36;
        const tip = at(head, 0.592 * s * Math.sin(a), 0.656 * Math.cos(a), -0.283);
        r.tri(head.p, prev, tip, tint(c, j % 2 ? 0.924 : 1.04), 15);
        if (!low)
          r.link(tip, [tip[0] * 1.087, tip[1] + 0.054, tip[2] - 0.077], 0.041, 0, tint(ivory, 0.633), 0, 5);
        r.link(prev, tip, 0.033, 0.033, dark, 26, 4);
        prev = tip;
      }
    }
  }
  if (trike) r.link(nose, at(head, 0, 0.286, 0.67), 0.079, 0, ivory, 0, n);
  if (id === 1286) r.link(at(head, 0, 0.096), at(head, 0, 0.47, -0.41), 0.094, 0.008, 0xa65031, 26, n);
  // Raised dorsal sail or alternating scutes along the spine.
  let last;
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const base = at(spine, 0, 0.315, -0.912 + t);
    const height = (0.062 + Math.sin(Math.PI * t) * 0.11) * (sail ? 4.7 : 1);
    const tip = [base[0], base[1] + height, base[2] - 0.084];
    r.link(base, tip, 0.069, sail ? 0.013 : 0, dark, 26, 4);
    if (last && sail) r.quad(last[0], base, tip, last[1], tint(c, i % 2 ? 1.27 : 1.01), 26);
    last = [base, tip];
  }
  let tail = bone(hip, 0, -0.31, Math.PI - p.step * 0.3);
  const rows = [[hip.p, 0.291, 0.301]];
  for (let i = 0; i < 7; i++) {
    const tip = bone(
      tail,
      quad ? 0.209 : 0.303,
      0.054,
      0.11 * (Math.sin(i * 0.82) * p.turn - Math.cos(i * 0.82) * p.wave) + 0.142 * p.step,
    );
    if (low) r.link(tail.p, tip.p, 0.286 - i * 0.039, 0.247 - i * 0.039, i % 2 ? c : tint(c, 0.874), 26, n);
    else rows.push([tip.p, i === 6 ? 0 : 0.247 - i * 0.039]);
    tail = tip;
  }
  if (!low) r.sweep(rows, [1, 0, 0], c, 26, m.bindSkin ? 11 : 7);
}

function shell(r, m, p, low) {
  const c = m.color ?? 0x546449,
    n = low ? 6 : 10;
  r.oval(0, 0.69, 0, 0.755, 0.571, 0.921, tint(c, 0.71), 26, n);
  r.oval(0, 0.506, 0, 0.825, 0.227, 0.991, 0x927547, 26, n);
  legs(r, p, low, c, true, 0.55, 0.539, 0.449);
  const head = [0, 0.658 + 0.107 * p.wave, 1.028 + 0.451 * p.attack];
  r.link([0, 0.509, 0.34], head, 0.267, 0.172, c, 26, n);
  r.oval(...head, 0.252, 0.193, 0.301, c, 26, n);
  for (const s of sides) {
    const eye = [0.185 * s, head[1] + 0.062, head[2] + 0.171];
    reptileEye(r, eye, s, c, low);
    r.link(head, [s * 0.292, head[1] + 0.27, head[2] - 0.27], 0.097, 0, ivory, 0, 5);
  }
  for (const x of [-1, 0, 1])
    for (let i = -2; i < 3; i++) {
      const y = 0.678 + 0.58 * Math.sqrt(1 - x * x * 0.246 - i * i * 0.104);
      const h = x === 0 ? 0.305 : 0.144;
      r.taper(
        x * 0.363,
        y - 0.112,
        i * 0.297,
        0.186,
        0.18,
        0.045,
        0.051,
        h,
        tint(c, i % 2 ? 1.19 : 0.986),
        26,
        6,
        0,
        -0.092,
        0,
      );
    }
}

function flyer(r, m, p, low) {
  const c = m.color ?? 0x8c6042;
  const h = 1.41 + p.wave * 0.108 - 0.308 * p.attack;
  const neck = [0, h + 0.364, 0.389];
  r.oval(0, h, 0, 0.192, 0.214, 0.619, c, 26, 7);
  r.link([0, h, 0], neck, 0.168, 0.119, c, 26);
  r.link(neck, [0, h + 0.772, -0.057], 0.128, 0.012, 0x954931, 26);
  r.link(neck, [0, h + 0.298, 1.293], 0.098, 0.007, ivory);
  r.link([0, h + 0.273, 0.41], [0, h + 0.278 - p.attack * 0.212, 1.228], 0.056, 0.002, 0xb29972);
  for (const s of sides) {
    const arm = [s * 0.668, h + 0.136, 0.168];
    const wrist = [s * 1.216, h + 0.228 + p.wave * 0.378, 0.281];
    const tip = [
      s * (2.151 - 0.09 * p.attack),
      h + 0.297 + p.wave * 0.707 - 0.19 * p.turn,
      -0.397 - p.attack * 0.182,
    ];
    const claw = [s * 0.172, h - 0.174, -0.746];
    const root = [0, h, 0.218];
    for (const [a, b] of [
      [root, arm],
      [arm, wrist],
      [wrist, tip],
    ]) {
      r.link(a, b, 0.048, 0.032, c, 26);
      if (low) r.tri(a, b, claw, tint(c, 0.841), 15);
    }
    r.link(root, claw, 0.074, 0.019, c, 26);
    r.oval(s * 0.106, h + 0.391, 0.426, 0.024, 0.035, 0.041, 0xe0bb61, 18, 4);
    if (!low) {
      const panel = [];
      const trailing = [
        claw,
        [s * 0.661, h - 0.064 + p.wave * 0.17, -0.551],
        [s * 1.128, h + 0.062 + p.wave * 0.361, -0.418],
        tip,
      ];
      for (let j = 0; j <= 4; j++) {
        const t = j / 4;
        const row = [root, arm, wrist].map((point, i) => {
          const end = trailing[i];
          return [
            point[0] + t * (end[0] - point[0]),
            point[1] + t * (end[1] - point[1]) + 0.084 * Math.sin(t * Math.PI),
            point[2] + t * (end[2] - point[2]),
          ];
        });
        if (j) r.tri(panel[j - 1][2], row[2], tip, tint(c, 0.905), 15);
        panel.push(row);
      }
      r.surface(panel, tint(c, 0.847), 15);
      for (let k = 1; k < 3; k++) {
        r.sweep(
          panel.map((row, j) => [row[k], 0.027 - j * 0.004]),
          [1, 0, 0],
          tint(c, 0.691),
          26,
          5,
        );
      }
      r.link(wrist, [s * 1.249, wrist[1] + 0.12, wrist[2] + 0.115], 0.034, 0, ivory, 0, 5);
    }
  }
}

function sphinx(r, m, p, low) {
  const c = m.color ?? 0xab7646;
  legs(r, p, low, c, true, 0.826, 0.53, 0.257, true);
  r.link([0, 0.887, -0.597], [0, 0.989, 0.605], 0.334, 0.419, c, 27, 9);
  r.oval(0, 0.886, -0.509, 0.357, 0.383, 0.406, c, 27, 8);
  const chin = [0, 1.522 - p.attack * 0.284, 0.713 + 0.279 * p.attack];
  r.link([0, 1, 0.503], chin, 0.333, 0.196, c, 27, 8);
  r.oval(...chin, 0.207, 0.269, 0.246, 0xc38953, 17, 9);
  const [x, y, z] = chin;
  r.link([x, y, z + 0.198], [x, y - 0.051, z + 0.284], 0.043, 0.028, c, 17, 5);
  r.link([x, y - 0.166, z + 0.109], [x, y - 0.412, z + 0.271], 0.078, 0.044, 0x20404a, 15, 6);
  if (!low) {
    r.link([0, y + 0.063, z + 0.218], [0, y - 0.052, z + 0.287], 0.036, 0.029, 0xbb8257, 17, 7);
    r.link([0, y + 0.191, z + 0.162], [0, y + 0.349, z + 0.103], 0.029, 0.061, brass, 16, 6);
    r.oval(0, y + 0.316, z + 0.151, 0.037, 0.048, 0.021, 0x407983, 31, 6);
    for (let i = 0; i < 5; i++) {
      const h = y - 0.198 - i * 0.045;
      const d = z + 0.125 + i * 0.027;
      r.link([0, h, d], [0, h - 0.014, d + 0.008], 0.079 - i * 0.005, 0.076 - i * 0.005, brass, 16, 6);
    }
  }
  for (const s of sides) {
    r.oval(s * 0.077, y + 0.012, z + 0.225, 0.046, 0.015, 0.023, 0x142728, 0, 5);
    if (!low) {
      r.link(
        [s * 0.029, y + 0.052, z + 0.243],
        [s * 0.146, y + 0.072, z + 0.176],
        0.021,
        0.008,
        0x412714,
        0,
        5,
      );
      r.oval(s * 0.067, y + 0.011, z + 0.244, 0.015, 0.012, 0.01, brass, 16, 4);
      r.link([0, y - 0.096, z + 0.218], [s * 0.052, y - 0.094, z + 0.202], 0.009, 0.005, 0x6a2a19, 17, 4);
      r.link(
        [s * 0.286, y + 0.178, z + 0.079],
        [s * 0.116, y + 0.187, z + 0.161],
        0.035,
        0.034,
        brass,
        16,
        6,
      );
    }
    r.link([s * 0.087, y + 0.209, z], [s * 0.382, y + 0.238, z - 0.04], 0.101, 0.053, brass, 16, 6);
    for (let i = 0; i < 8; i++) {
      const a = [s * (0.241 + i * 0.021), y + 0.222 - 0.087 * i, z - 0.026];
      r.link(a, [a[0], a[1] - 0.102, a[2]], 0.136, 0.151, i % 2 ? 0x234a55 : brass, i % 2 ? 15 : 16, 5);
    }
    for (let i = 0; i < (low ? 5 : 10); i++) {
      const base = [s * 0.228, 1.081, 0.232 - i * 0.044];
      const tip = [s * (0.83 + i * 0.057), 2.284 - i * 0.127, -0.471 - i * 0.115];
      r.link(base, tip, 0.136, 0.014, i % 2 ? brass : 0x244855, 16, 5);
    }
  }
  const tail = [p.wave * 0.386, 0.591, -1.408];
  r.link([0, 1.011, -0.774], tail, 0.067, 0.037, c, 27);
  r.link(tail, [tail[0] + 0.167, 0.249, -1.547], 0.094, 0.011, 0x4b3324, 27);
}

function toy(r, m, p) {
  const c = m.color ?? 0x732f24;
  r.block(0, 0.034, 0, 0.657, 0.565, 0.662, c, 3);
  r.block(0, 0.529, 0, 0.692, 0.082, 0.711, brass, 16);
  r.block(0, 0.634, -0.329, 0.665, 0.506, 0.054, c, 3);
  r.block(0, 0.52, 0.326, 0.101, 0.147, 0.042, brass, 16);
  r.block(0, 0.24, 0.335, 0.014, 0.027, 0.012, iron, 16);
  for (const s of sides) r.block(s * 0.29, 0.066, 0.329, 0.023, 0.45, 0.013, brass, 16);
  let prev = [0, 0.559, 0];
  const h = 1.227 + p.wave * 0.167 + p.attack * 0.194;
  for (let i = 1; i <= 27; i++) {
    const t = i / 27;
    const q = [0.083 * Math.sin(i), 0.579 + t * (h - 0.579), 0.078 * Math.cos(i) + t * p.attack * 0.452];
    r.link(prev, q, 0.029, 0.029, iron, 16, 4);
    prev = q;
  }
  const z = prev[2];
  r.oval(0, h, z, 0.211, 0.228, 0.212, ivory, 17, 8);
  r.oval(0, h, z + 0.211, 0.068, 0.067, 0.066, c, 15, 5);
  for (const s of sides) {
    r.oval(s * 0.087, h + 0.069, z + 0.166, 0.033, 0.052, 0.024, 0x261e1b, 0, 5);
    r.link([0, h - 0.119, z + 0.179], [s * 0.122, h - 0.063, z + 0.17], 0.017, 0.006, 0x51231c, 15, 5);
    r.link([0, h + 0.122, z], [s * 0.324, h + 0.368, z], 0.147, 0.028, s > 0 ? c : 0x2b484d, 15);
    r.oval(s * 0.324, h + 0.36, z, 0.064, 0.071, 0.065, brass, 16, 5);
  }
}
function larva(r, m, p) {
  const c = m.color ?? 0xb79962;
  for (let i = 0; i < 9; i++) {
    const x = Math.sin(i * 0.7 + p.wave) * 0.109;
    const h = 0.186 + 0.054 * Math.sin(i * 1.4 + p.step * 4) + Math.max(0, i - 5) * p.attack * 0.104;
    r.oval(x, h, -0.619 + i * 0.15, 0.208, 0.186, 0.152, i === 8 ? iron : tint(c, i % 2 ? 1 : 0.873), 26, 6);
    if (i === 8)
      for (const s of sides)
        r.link([x + 0.13 * s, h, 0.661], [x + 0.089 * s, h + 0.148, 0.929], 0.041, 0, ivory);
  }
}
function blades(r, m, p) {
  const count = m.body === 574 ? 5 : 1;
  for (let i = 0; i < count; i++) {
    const a = (2 * Math.PI * i) / count + p.turn;
    const x = count === 1 ? 0 : 0.41 * Math.cos(a),
      z = count === 1 ? 0 : 0.41 * Math.sin(a);
    const h = 0.772 + p.wave * 0.186;
    const tip = [
      x + 0.461 * Math.cos(a),
      h + 0.919 - 0.453 * p.attack,
      z + 0.422 * Math.sin(a) + 0.706 * p.attack,
    ];
    r.link([x, h - 0.284, z], [x, h, z], 0.036, 0.031, iron, 16, 6);
    r.link([x - 0.133, h, z], [x + 0.133, h, z], 0.043, 0.044, brass, 16, 5);
    if (count === 1)
      for (const side of sides)
        r.link(
          [x + side * 0.127, h, z],
          [x + side * 0.167, h + 0.137, z - 0.041],
          0.041,
          0.008,
          brass,
          16,
          5,
        );
    r.link([x, h, z], tip, 0.096, 0.004, m.color ?? 0x95afb5, 16, 6);
    r.oval(x, h - 0.276, z, 0.054, 0.069, 0.052, 0x9eddeb, 18, 5);
  }
}
export const exotics = { dinosaur, turtle: shell, pterosaur: flyer, sphinx, jackbox: toy, larva, blades };
