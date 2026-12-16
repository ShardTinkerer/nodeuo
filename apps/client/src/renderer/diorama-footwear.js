import { tint } from './diorama-craft.js';
import { LEATHER, wearSurface } from './diorama-outfit.js';
import { metalFinish } from './diorama-couture.js';
import { jointFolds } from './diorama-folds.js';

const along = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// The sole is tied to the gait's contact plane. Greaves and cloth run up
// the moving shin rather than staying vertical when the knee advances.
export function legWear(
  r,
  hip,
  knee,
  ankle,
  eq,
  skin,
  pants,
  boots,
  hide,
  hoof,
  refine = false,
  portrait = false,
) {
  const label = eq[3]?.name ?? '';
  const trouser = (eq[24] ?? eq[4])?.name ?? '';
  const short = /short/.test(trouser);
  const tall = /thigh|tall/.test(label);
  const fur = /fur|holiday/.test(label);
  const sandal = /sandal|waraji/.test(label);
  const low = (refine && !eq[3]) || sandal || /shoes|jest/.test(label);
  const plate = /plate|metal|chain|ringmail|greaves|haidate|dragon|scale/.test(trouser);
  const layer = eq[24] ?? eq[4];
  const finish = wearSurface(layer, plate ? 16 : 15);
  const material = refine ? metalFinish(layer, finish) : finish;
  const detail = portrait ? 20 : refine ? 10 : 7;
  const thigh = along(hip, knee, 0.32);
  const calf = along(knee, ankle, 0.37);
  const hose = short ? skin : pants;
  const line = [1, 0, 0];
  const upper = [
    [hip, 0.104, 0.12],
    [thigh, 0.106, 0.111],
  ];
  if (short && refine) {
    upper.push([along(hip, knee, 0.58), 0.101, 0.103], [along(hip, knee, 0.65), 0.103, 0.105]);
    r.sweep(
      [
        [along(hip, knee, 0.58), 0.093, 0.096],
        [along(hip, knee, 0.822), 0.083, 0.084],
        [knee, 0.081, 0.088],
        [along(knee, ankle, 0.178), 0.074, 0.078],
      ],
      line,
      skin,
      17,
      detail,
    );
    r.link(
      along(hip, knee, 0.617),
      along(hip, knee, 0.655),
      0.105,
      0.106,
      tint(pants, 1.33),
      material,
      detail,
    );
  } else upper.push([knee, 0.081, 0.087], [calf, 0.074]);
  let folded = false;
  if (refine && !short && !tall && !hoof && !plate && layer && (material === 15 || material === LEATHER)) {
    const leg = (t) => along(hip, knee, t);
    const sign = hip[0] > 0 ? 1 : -1;
    const folds = [
      upper[0],
      upper[1],
      [leg(0.55), 0.097, 0.104],
      [leg(0.63), 0.092, 0.098, -0.003, 0.015 * sign],
      [leg(0.69), 0.091, 0.097, 0.007, 0.017 * sign],
      [leg(0.74), 0.089, 0.096, -0.004, 0.008 * sign],
      [leg(0.81), 0.088, 0.094, 0.006, -0.006 * sign],
      [leg(0.86), 0.086, 0.093, -0.002, -0.011 * sign],
      [leg(0.92), 0.085, 0.091, 0.004, -0.009 * sign],
      upper[2],
      upper[3],
    ];
    folded = jointFolds(r, folds, 9, pants, material, detail);
  }
  if (!folded) r.sweep(upper, line, pants, material, detail);
  if (short && !refine) r.link(along(hip, knee, 0.66), knee, 0.104, 0.091, skin, 17, 8);
  const color = low || hoof ? hose : boots;
  const cloth = low || hoof ? (short ? 17 : material) : wearSurface(eq[3], eq[3] ? LEATHER : 3);
  const top = tall ? along(knee, hip, 0.27) : knee;
  if (plate && refine && !hoof) {
    const trim = tint(pants, 1.284);
    const rows = [
      [0, 0.089, 0.092],
      [0.107, 0.097, 0.099],
      [0.235, 0.097, 0.11],
      [0.414, 0.088, 0.101],
      [0.726, 0.066, 0.08],
      [0.891, 0.065, 0.077],
      [0.98, 0.067, 0.067],
    ];
    const shin = (t) => along(knee, ankle, t);
    r.sweep(
      rows.map(([t, a, b]) => [shin(t), a, b]),
      line,
      pants,
      material,
      detail,
    );
    for (const [t, w] of [
      [0.165, 0.101],
      [0.746, 0.074],
      [0.861, 0.071],
    ]) {
      r.sweep(
        [
          [shin(t), w, w + 0.011],
          [shin(t + 0.031), w - 0.001, w + 0.01],
        ],
        line,
        trim,
        16,
        detail,
      );
    }
    const n = portrait ? 17 : 9;
    const cap = (u, v) => {
      const theta = u * 1.41;
      const high = 0.087 * v * (1 - 0.38 * Math.abs(u));
      const front = (1 - 0.31 * v * v) * 0.113 * Math.cos(theta);
      return [knee[0] + 0.087 * Math.sin(theta), knee[1] + high, knee[2] + front + 0.021];
    };
    const row = (v, d = 0) =>
      Array.from({ length: n }, (_, i) => {
        const p = cap((2 * i) / (n - 1) - 1, v);
        p[2] += d;
        return p;
      });
    r.surface(
      [-1, -0.67, -0.4, -0.17, 0, 0.17, 0.4, 0.67, 1].map((t) => row(t)),
      pants,
      16,
    );
    r.surface([row(0.817, 0.002), row(0.926, 0.002)], trim, 16);
    r.surface([row(-0.817, 0.002), row(-0.926, 0.002)], trim, 16);
    for (const s of [-1, 1]) {
      const bearing = cap(s * 0.625, 0);
      r.oval(...bearing, 0.009, 0.011, 0.01, 0xc79954, 16, 8);
    }
    if (portrait) r.surface([row(-0.035, 0.001), row(0.035, 0.001)], 0xcdab69, 16);
    return;
  }
  r.sweep(
    [
      [top, 0.094, 0.099],
      [calf, 0.087, 0.092],
      [along(knee, ankle, 0.81), 0.056, 0.06],
      [ankle, 0.056, 0.058],
    ],
    line,
    color,
    cloth,
    detail,
  );
  if (!low && !hoof) {
    const band = fur ? 0xb39c77 : tall ? tint(boots, 1.34) : hide;
    if (refine) {
      // Share the boot's ring direction, so a turn never alternates
      // leather and trouser wedges across the binding.
      const length = fur ? 0.229 : 0.13;
      const material = wearSurface(eq[3], fur ? 15 : eq[3] ? LEATHER : 3);
      const radius = fur ? 0.119 : 0.109;
      const shade = fur || tall || !eq[3]?.hue ? band : tint(boots, 0.68);
      if (portrait && eq[3]) {
        const leg = (t) => along(knee, ankle, t);
        const rows = [
          [0.48, 0.083],
          [0.529, 0.088],
          [0.557, 0.09],
          [0.596, 0.076],
          [0.644, 0.081],
          [0.676, 0.073],
          [0.702, 0.076],
          [0.762, 0.067],
          [0.858, 0.061],
          [0.924, 0.068],
        ];
        r.sweep(
          rows.map(([t, radius]) => [leg(t), radius, radius + 0.007]),
          line,
          boots,
          material,
          18,
        );
        r.sweep(
          [
            [leg(0.806), 0.072, 0.081],
            [leg(0.827), 0.074, 0.081],
            [leg(0.871), 0.072, 0.081],
          ],
          line,
          tint(boots, 1.34),
          material,
          18,
        );
        const p = leg(0.843);
        r.oval(p[0] + Math.sign(ankle[0]) * 0.055, p[1], p[2] + 0.046, 0.018, 0.016, 0.009, 0xc99953, 16, 9);
        for (let i = 0; i < 17; i++) {
          const a = along(top, ankle, 0.084 + i * 0.025),
            b = along(top, ankle, 0.095 + i * 0.025);
          const stitch = ([x, y, z]) => [x + Math.sign(ankle[0]) * (0.099 - (0.017 * i) / 16), y, z + 0.024];
          r.link(stitch(a), stitch(b), 0.0014, 0.0014, tint(boots, 1.78), 40, 4);
        }
      }
      r.sweep(
        [
          [along(top, ankle, -0.016), radius * 0.911],
          [top, radius],
          [along(top, ankle, length), radius * 0.958],
          [along(top, ankle, length + 0.022), radius * 0.875],
        ],
        line,
        shade,
        material,
        10,
      );
      if (!fur)
        r.sweep(
          [
            [along(top, ankle, 0.019), radius * 1.013],
            [along(top, ankle, 0.043), radius * 1.012],
          ],
          line,
          tint(shade, 1.51),
          material,
          10,
        );
    } else
      r.link(
        top,
        along(top, ankle, fur ? 0.229 : 0.13),
        fur ? 0.113 : 0.098,
        fur ? 0.108 : 0.095,
        band,
        wearSurface(eq[3], fur ? 15 : eq[3] ? LEATHER : 3),
        8,
      );
  }
  if (eq[4] || eq[24]) {
    const trim = tint(pants, 1.29);
    if (refine)
      r.sweep(
        [
          [along(hip, knee, 0.43), 0.112],
          [along(hip, knee, 0.485), 0.111],
        ],
        line,
        trim,
        material,
        10,
      );
    else r.link(along(hip, knee, 0.41), along(hip, knee, 0.49), 0.11, 0.108, trim, material, 8);
  }
  if (plate) r.oval(knee[0], knee[1], knee[2] + 0.069, 0.085, 0.097, 0.043, pants, material, 6);
}

export function shoes(r, ankle, eq, boots, skin, hoof, portrait = false) {
  const x = ankle[0],
    y = ankle[1] - 0.115,
    z = ankle[2];
  if (hoof) {
    for (const s of [-1, 1]) {
      r.profile(
        x + 0.036 * s,
        y,
        z,
        [
          [0, 0.043, 0.114, 0.041],
          [0.061, 0.041, 0.103, 0.028],
          [0.143, 0.025, 0.05, 0, -0.009 * s],
        ],
        0x302821,
        3,
        7,
        3,
      );
    }
    return;
  }
  const name = eq[3]?.name ?? '';
  const sandal = /sandal|waraji/.test(name);
  const finish = wearSurface(eq[3], eq[3] ? LEATHER : 3);
  const sole = tint(boots, 0.51);
  if (portrait && eq[3] && !sandal && !/jest/.test(name)) {
    const side = Math.sign(x);
    const oval = (t, ry, rx, rz) => [t, rx, rz, ry, -side * (ry - 0.014) * 0.124];
    r.profile(
      x,
      y,
      z,
      [
        oval(0.017, 0.048, 0.077, 0.156),
        oval(0.034, 0.051, 0.081, 0.159),
        oval(0.052, 0.052, 0.082, 0.158),
        oval(0.066, 0.053, 0.08, 0.15),
        oval(0.081, 0.037, 0.077, 0.131),
        oval(0.099, 0.018, 0.072, 0.113),
        oval(0.128, 0.006, 0.066, 0.084),
        oval(0.163, 0.001, 0.064, 0.071),
      ],
      boots,
      finish,
      22,
      1,
    );
    r.profile(
      x,
      y,
      z,
      [oval(0, 0.05, 0.083, 0.162), oval(0.013, 0.05, 0.086, 0.165), oval(0.023, 0.05, 0.086, 0.165)],
      sole,
      LEATHER,
      22,
      3,
    );
    r.profile(
      x,
      y,
      z,
      [oval(0.02, 0.05, 0.086, 0.165), oval(0.026, 0.05, 0.086, 0.165)],
      tint(boots, 1.29),
      LEATHER,
      22,
    );
    const front = (t, hi) => [
      x - 0.005 * side + 0.081 * Math.sin(t),
      y + 0.041 + hi,
      z + 0.054 + 0.158 * Math.cos(t),
    ];
    for (let i = -12; i < 12; i++) {
      const t = i * 0.125;
      r.link(front(t, 0), front(t + 0.086, 0), 0.0016, 0.0016, tint(boots, 1.67), 40, 4);
    }
    for (const s of [-1, 1]) {
      const eye = (j, d) => [x + d * 0.033, y + 0.082 + 0.011 * j, z + 0.156 - 0.0174 * j];
      for (let j = 0; j < 4; j++) {
        r.oval(...eye(j, s), 0.005, 0.004, 0.005, 0xb2874c, 16, 6);
        r.link(eye(j, s), eye(j + 1, -s), 0.003, 0.003, sole, LEATHER, 6);
      }
    }
    return;
  }
  r.profile(
    x,
    y,
    z,
    [
      [0.016, 0.081, 0.16, 0.052],
      [0.049, 0.082, 0.159, 0.055],
      [0.079, 0.078, 0.142, 0.035],
      [0.116, 0.067, 0.097, 0.007],
      [0.161, 0.059, 0.068],
    ],
    sandal ? skin : boots,
    sandal ? 17 : finish,
    8,
    1,
  );
  r.taper(x, y, z + 0.056, 0.087, 0.166, 0.087, 0.166, 0.023, sole, eq[3] ? LEATHER : 3, 8, 0, 0, 2);
  if (!eq[3]) return;
  if (sandal) {
    for (const s of [-1, 1]) {
      r.link(
        [x - 0.068 * s, y + 0.057, z + 0.151],
        [x + 0.062 * s, y + 0.12, z + 0.044],
        0.014,
        0.016,
        boots,
        finish,
        5,
      );
    }
    r.taper(x, y + 0.12, z, 0.071, 0.089, 0.068, 0.084, 0.022, boots, finish, 8, 0, 0, 0);
  } else if (/jest/.test(name)) {
    r.sweep(
      [
        [[x, y + 0.064, z + 0.131], 0.053],
        [[x, y + 0.069, z + 0.211], 0.037],
        [[x, y + 0.112, z + 0.234], 0],
      ],
      [1, 0, 0],
      boots,
      15,
      7,
    );
    r.oval(x, y + 0.115, z + 0.234, 0.021, 0.019, 0.021, 0xd7b265, 16, 6);
  } else {
    r.taper(
      x,
      y + 0.101,
      z + 0.014,
      0.072,
      0.109,
      0.069,
      0.094,
      0.029,
      tint(boots, 1.36),
      finish,
      9,
      0,
      -0.009,
      0,
    );
    r.block(x, y + 0.106, z + 0.114, 0.038, 0.022, 0.013, 0xb48353, 16);
  }
}
