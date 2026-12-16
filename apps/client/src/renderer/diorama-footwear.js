import { tint } from './diorama-craft.js';
import { LEATHER, wearSurface } from './diorama-outfit.js';

const along = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// The sole is tied to the gait's contact plane. Greaves and cloth run up
// the moving shin rather than staying vertical when the knee advances.
export function legWear(r, hip, knee, ankle, eq, skin, pants, boots, hide, hoof) {
  const label = eq[3]?.name ?? '';
  const trouser = (eq[24] ?? eq[4])?.name ?? '';
  const short = /short/.test(trouser);
  const tall = /thigh|tall/.test(label);
  const fur = /fur|holiday/.test(label);
  const sandal = /sandal|waraji/.test(label);
  const low = sandal || /shoes|jest/.test(label);
  const plate = /plate|metal|chain|ringmail|greaves|haidate/.test(trouser);
  const material = wearSurface(eq[24] ?? eq[4], plate ? 16 : 15);
  const thigh = along(hip, knee, 0.32);
  const calf = along(knee, ankle, 0.37);
  const hose = short ? skin : pants;
  const line = [1, 0, 0];
  r.sweep(
    [
      [hip, 0.104, 0.12],
      [thigh, 0.106, 0.111],
      [knee, 0.081, 0.087],
      [calf, 0.074],
    ],
    line,
    pants,
    material,
    7,
  );
  if (short) r.link(along(hip, knee, 0.66), knee, 0.104, 0.091, skin, 17, 8);
  const color = low || hoof ? hose : boots;
  const cloth = low || hoof ? (short ? 17 : material) : wearSurface(eq[3], eq[3] ? LEATHER : 3);
  const top = tall ? along(knee, hip, 0.27) : knee;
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
    7,
  );
  if (!low && !hoof) {
    const band = fur ? 0xb39c77 : tall ? tint(boots, 1.34) : hide;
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
    r.link(along(hip, knee, 0.41), along(hip, knee, 0.49), 0.11, 0.108, trim, material, 8);
  }
  if (plate) r.oval(knee[0], knee[1], knee[2] + 0.069, 0.085, 0.097, 0.043, pants, material, 6);
}

export function shoes(r, ankle, eq, boots, skin, hoof) {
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
