import { tint } from './diorama-craft.js';
import { auricle, orbit, skull } from './diorama-portrait-sculpt.js';
import { beardStyle, hairStyle } from './diorama-hair-styles.js';
import { faceStudy } from './diorama-face-study.js';

const irises = [0x395c63, 0x5c5131, 0x526755, 0x473326];

// Serial selects a restrained variation of the same skull. Position, gear
// and animation frames must never change identity or the fit of a helmet.
export function portraitShape(m, feminine) {
  const seed = Math.imul((m.serial & 0xffff) ^ ((m.body ?? 0) << 16), 0x9e3779b1) >>> 0;
  const feature = (n) => ((seed >>> n) & 31) / 31 - 0.5;
  // Decorrelate age and expression from consecutive NPC serials. Keep
  // existing iris colour and the signature used by saved portraits.
  const traits = Math.imul(seed ^ (seed >>> 17), 0x85ebca6b) >>> 0;
  const habit = (n) => ((traits >>> n) & 31) / 31 - 0.5;
  return {
    nose: (feminine ? 0.022 : 0.027) + 0.008 * feature(7),
    chin: (feminine ? 0.043 : 0.055) + 0.009 * feature(14),
    jaw: (feminine ? 0.065 : 0.078) + 0.012 * feature(20),
    mouth: 0.029 + 0.006 * feature(25),
    brow: feature(2) * 0.004,
    iris: irises[(seed >>> 18) % irises.length],
    pigment: seed,
    age: 0.045 + 0.68 * (habit(0) + 0.5) ** 2,
    cheeks: habit(5),
    spacing: habit(10) * 0.004,
    arch: habit(15) * 0.0036,
    smile: habit(20) * 0.0028,
    undertone: habit(25),
  };
}
const jawDrop = (m) =>
  m.lips != null
    ? 0.011 * m.lips
    : m.talking || m.activity === 'talking' || m.action === 'cast'
      ? 0.004 + (m.idle ?? 0) * 0.004
      : 0;
function features(r, m, skin, shape) {
  const { nose } = shape;
  const rows = [
    [1.546, 0.016, 0.005],
    [1.55, 0.021, 0.016],
    [1.555, 0.022, nose * 0.92],
    [1.561, 0.02, nose],
    [1.572, 0.017, nose * 0.79],
    [1.59, 0.016, 0.011],
    [1.609, 0.023, 0.006],
    [1.621, 0.026, 0.002],
  ];
  r.surface(
    rows.map(([y, w, h], j) => {
      const z = j < 2 ? 0.117 : 0.12;
      const flare = j === 1 || j === 2;
      return [
        [-w, y, z - 0.007],
        [-w * 0.71, y, z + (flare ? 0.008 : 0)],
        [-w * 0.38, y, z + h * 0.69],
        [0, y, z + h],
        [w * 0.38, y, z + h * 0.69],
        [w * 0.71, y, z + (flare ? 0.008 : 0)],
        [w, y, z - 0.007],
      ];
    }),
    skin,
  );
  for (const s of [-1, 1]) {
    const p = [s * 0.01, 1.552, 0.134];
    r.tri([s * 0.014, 1.551, 0.13], p, [s * 0.004, 1.55, 0.134], tint(skin, 0.34), 17);
    r.tri([s * 0.014, 1.551, 0.13], p, [s * 0.013, 1.554, 0.131], tint(skin, 0.57), 17);
  }
  const tension = m.action === 'hit' || m.action === 'attack' || m.warMode;
  const speech = jawDrop(m);
  const corner = (tension ? -0.003 : m.action === 'cast' ? 0.001 : 0.002) - (m.flinch ?? 0) * 0.004;
  const purse = m.round ?? 0,
    press = m.press ?? 0;
  const mouth = (dy, z, peak = 0) =>
    [-1, -0.65, -0.32, 0, 0.32, 0.65, 1].map((t) => [
      t * shape.mouth * (1 - 0.26 * purse + 0.087 * press),
      1.523 +
        dy * (1 - 0.85 * t * t) * (1 - press * 0.49) +
        corner * t * t +
        (Math.abs(t) === 0.32 ? peak : 0),
      z - 0.008 * t * t + purse * 0.0041,
    ]);
  const mouthTone = (tint(skin, 0.96) & 0xff0000) | (tint(skin, 0.76) & 0xff00) | (tint(skin, 0.85) & 0xff);
  r.surface([mouth(0.001, 0.123), mouth(0.003, 0.126), mouth(0.005, 0.119, 0.002)], tint(mouthTone, 0.91));
  r.surface(
    [mouth(-0.006 - speech, 0.117), mouth(-0.004 - speech, 0.124), mouth(-0.0007 - speech, 0.124)],
    mouthTone,
  );
  r.surface([mouth(-0.001 - speech, 0.125), mouth(0.0014, 0.125)], tint(skin, 0.38), 0);
}

// Forehead, cheeks, jaw and chin share the same meridians. The eye planes
// follow the curve of the sockets, under a narrow, separate upper lid.
export function face(r, m, skin, hair, elven, gargoyle, feminine, detail, premium = false, refine = false) {
  const { profile, link, tri, quad } = r;
  const shape = portraitShape(m, feminine);
  if (m.avatarLod && premium && detail && faceStudy) {
    const speech = jawDrop(m);
    if (elven) {
      shape.jaw *= 0.93;
      shape.chin *= 0.9;
      shape.nose *= 0.91;
    } else if (gargoyle) {
      shape.jaw *= 1.1;
      shape.chin *= 1.08;
      shape.nose *= 0.84;
    }
    faceStudy(r, m, shape, skin, hair, elven, gargoyle, feminine, speech);
    return;
  }
  const { chin, jaw } = shape;
  if (!detail) {
    profile(
      0,
      0,
      0,
      [
        [1.476, chin, 0.06, 0.05],
        [1.56, 0.096, 0.112, 0.016],
        [1.66, 0.094, 0.113, 0.006],
        [1.731, 0.046, 0.078],
      ],
      skin,
      17,
      8,
      3,
    );
  } else if (premium) {
    skull(r, skin, shape, feminine, refine, m.lips != null ? jawDrop(m) : 0);
  } else {
    profile(
      0,
      0,
      0,
      [
        [1.47, chin * 0.48, 0.042, 0.053],
        [1.476, chin * 0.72, 0.052, 0.054],
        [1.488, chin, 0.065, 0.052],
        [1.516, jaw, 0.086, 0.031],
        [1.536, jaw * 0.5 + 0.043, 0.094, 0.023],
        [1.55, 0.088, 0.103, 0.015],
        [1.565, 0.091, 0.11, 0.013],
        [1.578, 0.094, 0.112, 0.011],
        [1.597, 0.092, 0.11, 0.007],
        [1.612, 0.095, 0.117, 0.006],
        [1.627, 0.093, 0.119, 0.006],
        [1.671, 0.089, 0.111],
        [1.71, 0.067, 0.089, -0.007],
        [1.736, 0, 0, -0.014],
      ],
      skin,
      17,
      premium ? 20 : 12,
      2,
    );
  }
  if (detail) features(r, m, skin, shape);
  const shade = tint(skin, 0.69),
    glint = m.ghost || gargoyle;
  const iris = m.ghost ? 0xb7e1d3 : gargoyle ? 0xffaf47 : shape.iris;
  for (const s of [-1, 1]) {
    const arch =
      shape.brow +
      (m.flinch ?? 0) * (s === m.impactSide ? -0.0044 : 0.0029) +
      (m.action === 'hit' || m.action === 'attack' || m.warMode
        ? -0.004
        : m.talking
          ? (m.idle ?? 0) * 0.002 + 0.003
          : 0);
    if (detail && premium) {
      orbit(r, m, s, skin, hair, iris, glint, arch, feminine);
      auricle(r, s, skin, elven);
      continue;
    }
    const inner = [s * 0.017, 1.596, 0.119];
    const outer = [s * 0.054, 1.599, 0.102];
    if (detail) {
      const lid = (t) => {
        const d = Math.sin(Math.PI * t) * (m.blink ? 0.035 : 1);
        const x = 0.017 + t * 0.037,
          y = 1.596 + 0.003 * t;
        const z = 0.12 - 0.005 * t - 0.013 * t * t;
        return { upper: [s * x, y + 0.0058 * d, z], lower: [s * x, y - 0.0057 * d, z] };
      };
      const offset = ([x, y, z], h, dz) => [x, y + h, z + dz];
      const dark = tint(hair, 0.51);
      let prev = lid(0);
      for (let j = 1; j <= 6; j++) {
        const next = lid(j / 6);
        if (j === 1) tri(prev.upper, next.upper, next.lower, 0xaaa090);
        else if (j === 6) tri(prev.upper, next.upper, prev.lower, 0xa59a8a);
        else quad(prev.upper, next.upper, next.lower, prev.lower, 0xb7af9f);
        quad(prev.upper, next.upper, offset(next.upper, 0.0022, 0), offset(prev.upper, 0.0022, 0), dark);
        quad(
          prev.lower,
          next.lower,
          offset(next.lower, -0.0017, -0.001),
          offset(prev.lower, -0.0017, -0.001),
          shade,
        );
        quad(
          offset(prev.upper, 0.0022, 0),
          offset(next.upper, 0.0022, 0),
          offset(next.upper, 0.006, -0.003),
          offset(prev.upper, 0.006, -0.003),
          tint(skin, 0.88),
          17,
        );
        prev = next;
      }
      if (!m.blink) {
        const e = [s * 0.034, 1.5974, 0.12];
        let edge = [s * 0.0407, 1.5974, 0.116];
        for (let j = 1; j <= 10; j++) {
          const t = (j * Math.PI) / 5;
          const next = [
            s * (0.034 + 0.0067 * Math.cos(t)),
            1.5974 + 0.0056 * Math.sin(t),
            0.118 - 0.002 * Math.cos(t),
          ];
          tri(e, edge, next, iris, glint ? 1 : 0);
          edge = next;
        }
        quad(
          [s * 0.031, 1.599, 0.121],
          [s * 0.036, 1.6, 0.12],
          [s * 0.037, 1.596, 0.12],
          [s * 0.032, 1.595, 0.121],
          0x171312,
        );
        tri([s * 0.03, 1.599, 0.122], [s * 0.033, 1.6, 0.122], [s * 0.032, 1.598, 0.122], 0xf3eeeb, 1);
      }
      const brow = [
        [s * 0.014, 1.611 + arch, 0.123],
        [s * 0.026, 1.613 + arch * 0.87, 0.122],
        [s * 0.039, 1.616 + arch * 0.43, 0.117],
        [s * 0.05, 1.617 + arch * 0.19, 0.11],
        [s * 0.067, 1.614, 0.095],
      ];
      for (let i = 1; i < brow.length; i++) {
        const w = i === 4 ? 0.0004 : 0.0045;
        quad(
          brow[i - 1],
          brow[i],
          offset(brow[i], w, 0.001),
          offset(brow[i - 1], 0.0045, 0.001),
          tint(hair, 0.83),
        );
      }
      const ear = [s * 0.092, 1.56, 0.005];
      link(ear, [s * (elven ? 0.153 : 0.108), elven ? 1.664 : 1.602, -0.018], 0.02, 0.007, skin, 17, 5);
      tri(
        ear,
        [s * 0.105, 1.578, 0.013],
        [s * (elven ? 0.146 : 0.111), elven ? 1.651 : 1.598, -0.009],
        shade,
      );
    } else {
      tri(inner, outer, [s * 0.036, m.blink ? 1.598 : 1.603, 0.122], iris, glint ? 1 : 0);
      tri([s * 0.03, 1.526, 0.119], [0, 1.522, 0.12], [0, 1.528, 0.121], shade);
    }
    if (detail) continue;
    const root = [0, 1.609, 0.124],
      tip = [0, 1.558, feminine ? 0.139 : 0.144];
    const wing = [s * 0.014, 1.552, 0.123],
      bridge = [s * 0.011, 1.574, 0.124];
    tri(root, tip, bridge, tint(skin, 1.05), 17);
    tri(bridge, tip, wing, skin, 17);
    tri(wing, tip, [0, 1.547, 0.128], tint(skin, 0.82), 17);
    tri(wing, [s * 0.004, 1.552, 0.134], [s * 0.009, 1.55, 0.131], tint(skin, 0.4), 17);
  }
}

// A curved lock has a ridge that catches the key light. Reuse shared
// endpoints at the roots so there is no visible gap at the hairline.
export function templeLocks(r, hair, color, pose, fine) {
  const long = ['long', 'flower', 'pony', 'braid', 'pigtails'].includes(hairStyle(hair));
  const sway = pose.lockSway ?? 0;
  for (const s of [-1, 1]) {
    const n = fine ? 5 : 3;
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1);
      const a = [s * (0.092 - 0.017 * f), 1.661, 0.046 - 0.154 * f];
      const b = [s * (0.094 - 0.019 * f), 1.602, 0.051 - 0.163 * f];
      const c = [s * (0.093 - 0.014 * f) + sway * 0.108, 1.548 - 0.056 * f, 0.043 - 0.156 * f];
      const d = [
        s * 0.082 + sway * 0.409,
        long && i > 1 ? 1.371 : 1.552 - 0.117 * f,
        0.034 - 0.158 * f - (pose.drag ?? 0) * 0.043,
      ];
      r.sweep(
        [
          [a, 0.018, 0.019],
          [b, 0.013, 0.019],
          [c, 0.009, 0.014],
          [d, 0],
        ],
        [1, 0, 0],
        tint(color, 0.864 + 0.091 * (i % 3)),
        0,
        5,
      );
    }
  }
}

export function locks(r, hair, color, pose, detail, premium = false, refine = false) {
  const long = ['long', 'flower', 'mullet', 'medium'].includes(hairStyle(hair));
  const { profile, link, tri, quad } = r;
  profile(
    0,
    0,
    0,
    [
      [1.62, 0.105, 0.114, -0.013],
      [1.676, 0.108, 0.142, -0.006],
      [1.724, 0.085, 0.109, -0.008],
      [1.752, 0.034, 0.057, -0.016, -0.023],
      [1.755, 0, 0, -0.02, -0.029],
    ],
    color,
    0,
    premium ? 17 : detail ? 12 : 7,
    2,
  );
  profile(
    0,
    0,
    0,
    [
      [
        long ? 1.316 : 1.5,
        0.062,
        0.029,
        -0.091 - Math.abs(pose.step) * 0.142 - (pose.drag ?? 0) * 0.071,
        pose.step * 0.105 + (pose.lockSway ?? 0),
      ],
      ...(premium ? [[long ? 1.433 : 1.524, 0.093, 0.046, -0.092]] : []),
      [1.59, 0.114, 0.072, -0.084],
      ...(premium ? [[1.65, 0.112, 0.079, -0.066]] : []),
      [1.683, 0.103, 0.079, -0.055],
    ],
    tint(color, 0.81),
    0,
    premium ? 13 : detail ? 9 : 6,
    3,
  );
  for (const s of [-1, 1]) {
    const p = [s * 0.056, 1.704, 0.039],
      mid = [s * 0.096, 1.594, 0.042];
    if (!detail) {
      link(p, mid, 0.045, 0.023, color, 0, 6);
      link(mid, [s * 0.093, long ? 1.4 : 1.544, long ? 0.08 : 0.055], 0.026, 0.004, color, 0, 5);
      continue;
    }
    const strand = (x, y, z) => [x * s, y, z];
    const section = [
      [p, 0.043, 0.033],
      [strand(0.089, 1.665, 0.044), 0.041, 0.03],
      [mid, 0.027, 0.019],
      [
        strand(
          0.094 + pose.step * 0.037 + s * (pose.lockSway ?? 0) * 0.35,
          long ? 1.453 : 1.55,
          0.072 + pose.lift * 0.284,
        ),
        0,
      ],
    ];
    r.sweep(section, [0, 0, 1], color, 0, 7);
    for (let i = 0; i < 5; i++) {
      const n = i * 0.2,
        dark = tint(color, 0.78 + ((i * 3) % 5) * 0.117);
      const x = s * (0.015 + 0.075 * n) - 0.014;
      const a = [x, 1.728 - 0.025 * n, 0.096 - 0.046 * n];
      const b = [x + 0.019 * s, 1.716 - 0.025 * n, 0.091 - 0.046 * n];
      const q = [s * (0.029 + 0.067 * n) - 0.009, 1.675 - 0.021 * n, 0.146 - 0.068 * n * n];
      const t = [q[0] + s * (0.029 - 0.014 * n), q[1] - 0.005, q[2] - 0.009];
      const tip = [s * (0.046 + 0.074 * n), 1.626 - 0.065 * n + 0.009 * s, 0.122 - 0.071 * n];
      if (premium) {
        // Sweep from the part across the forehead, keeping the roots
        // inside the crown and letting the ends curl towards the temple.
        const curl = Math.sin(i * 2.7 + s) * 0.008;
        const section = [
          [[s * (0.003 + 0.049 * n) - 0.02, 1.744 - 0.017 * n, 0.023], 0.014, 0.012],
          [[x + 0.013, 1.728 - 0.025 * n, 0.088 - 0.039 * n], 0.021, 0.016],
          [[q[0] + 0.017, q[1] + 0.01, q[2] - 0.019], 0.022, 0.014],
          [[tip[0] - s * 0.012, tip[1] + 0.024 + curl, tip[2] - 0.002], 0.014, 0.01],
          [[tip[0] + s * 0.004, tip[1] + 0.007 + curl, tip[2] - 0.013], 0],
        ];
        r.sweep(section, [1, 0, 0], tint(color, 0.86 + ((i * 3) % 5) * 0.066), 0, 5);
      } else {
        quad(a, b, t, q, dark);
        tri(q, t, tip, tint(dark, 1.12));
        tri(q, [q[0] + 0.006 * s, q[1], q[2] + 0.002], tip, tint(color, 1.47));
      }
      if (long && i < 4) {
        const phase = i * 1.7 + s;
        const root = 0.058 - 0.052 * i,
          tail = 0.094 - 0.083 * i;
        const x = 0.101 + 0.009 * Math.sin(phase);
        const sweep =
          pose.step * 0.14 -
          pose.lift * 0.092 -
          Math.abs(pose.step) * 0.069 +
          pose.breath * (0.008 + i * 0.0012) -
          pose.recoil * 0.066 -
          (pose.drag ?? 0) * 0.089;
        const strandRows = [
          [strand(0.076, 1.677, root * 0.8), 0.023, 0.025],
          [strand(x, 1.612, root), 0.032, 0.018],
          [strand(x + 0.008, 1.533, root + 0.009), 0.036, 0.021],
          [strand(x - 0.002, 1.449, tail + sweep * 0.52), 0.026, 0.017],
          [
            strand(x + Math.sin(phase) * 0.024, 1.362 + 0.029 * Math.cos(phase), tail + 0.034 + sweep),
            0.019,
            0.01,
          ],
          [
            strand(
              x - 0.028 + s * (pose.lockSway ?? 0),
              1.309 + 0.025 * Math.cos(phase),
              tail + 0.055 + sweep,
            ),
            0,
          ],
        ];
        r.sweep(strandRows, [0, 0, 1], dark, 0, refine ? 7 : 5);
        if (refine) {
          for (let j = 1; j < strandRows.length; j++) {
            const [a, ra] = strandRows[j - 1],
              [b, rb] = strandRows[j];
            const point = (p, r, w) => [p[0] + s * r * 0.51, p[1], p[2] + r * 0.61 + w];
            r.quad(
              point(a, ra, 0),
              point(a, ra, 0.003),
              point(b, rb, 0.002),
              point(b, rb, 0),
              tint(dark, 1.32),
              0,
            );
          }
        }
      }
    }
  }
}

export function facialHair(r, beard, color, stone, detail) {
  const style = beardStyle(beard);
  const long = stone || style === 'long' || style === 'full';
  const moustache = style === 'moustache';
  const goatee = style === 'goatee' || style === 'vandyke';
  const c = beard?.color ?? color;
  for (const s of [-1, 1]) {
    if (stone || moustache || ['trimmed', 'full', 'vandyke'].includes(style)) {
      r.sweep(
        [
          [[s * 0.002, 1.54, 0.121], 0.005],
          [[s * 0.019, 1.536, 0.124], 0.009],
          [[s * 0.037, 1.523, 0.12], 0.008],
          [[s * 0.051, 1.503, 0.111], 0],
        ],
        [0, 1, 0],
        c,
        0,
        detail ? 6 : 4,
      );
    }
    if (!goatee && !moustache) {
      r.sweep(
        [
          [[s * 0.081, 1.596, 0.04], 0.009],
          [[s * 0.082, 1.549, 0.049], 0.024],
          [[s * 0.058, 1.504, 0.075], 0.041],
          [[s * 0.025, 1.47, 0.092], 0.036],
          [[0, 1.45, 0.101], 0],
        ],
        [0, 0, 1],
        c,
        0,
        detail ? 7 : 4,
      );
    }
  }
  if (moustache) return;
  const h = long ? 1.343 : 1.427;
  r.profile(
    0,
    0,
    0,
    [
      [h, 0, 0, 0.126],
      [h + 0.041, 0.043, 0.031, 0.112],
      [1.497, 0.056, 0.042, 0.09],
      [1.515, 0.033, 0.023, 0.097],
    ],
    c,
    0,
    detail ? 9 : 5,
    1,
  );
  if (!detail) return;
  for (let i = -3; i <= 3; i++) {
    const x = i * 0.013;
    const start = [x, 1.496 - 0.003 * Math.abs(i), 0.132 - 0.0016 * i * i];
    const stop = [x * 0.71, h + 0.006 * Math.abs(i), 0.138 - 0.0018 * i * i];
    const tone = tint(c, 1.13 + 0.13 * Math.sin(i * 2.7));
    r.tri([x - 0.006, start[1], start[2]], stop, [x + 0.006, start[1], start[2]], tone);
  }
}
