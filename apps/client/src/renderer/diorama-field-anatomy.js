import { tint } from './diorama-craft.js';
import { at } from './diorama-skeleton.js';

const sides = [-1, 1];
const black = 0x201c1a;

// The cheek ruff flares away from the mouth, leaving the teeth attached
// to their two moving jaw bones. Ankles and paws stay in the terrain rig.
export function winterCoat(r, head, jaw, chest, skull, reach, coat, p) {
  const ash = tint(coat, 0.598),
    cream = tint(coat, 1.492);
  const local = (x, y, z) => at(head, x * skull, y * skull, z * skull);
  const end = reach / skull;
  r.sweep(
    [
      [local(0, 0, 0.258), skull * 0.905, skull * 0.806],
      [local(0, -0.067, 0.932), skull * 0.673, skull * 0.691],
      [local(0, -0.154, end * 0.836), skull * 0.487, skull * 0.403],
      [local(0, -0.174, end + 0.258), skull * 0.382, skull * 0.304],
    ],
    head.u,
    coat,
    27,
    10,
  );
  for (const s of sides) {
    // Whisker bed, dark lip and a pale tear line around the eye.
    const tip = local(s * 0.317, -0.355, end + 0.151);
    const corner = local(s * 0.736, -0.467, 0.788);
    r.sweep(
      [
        [corner, 0.007],
        [local(s * 0.568, -0.331, 1.281), 0.023, 0.029],
        [local(s * 0.44, -0.334, end * 0.88), 0.019, 0.029],
        [tip, 0.004],
      ],
      head.u,
      cream,
      27,
      7,
    );
    r.link(corner, tip, 0.008, 0.004, black, 0, 5);
    r.sweep(
      [
        [local(s * 0.068, 0.396, 0.871), 0],
        [local(s * 0.511, 0.407, 0.816), 0.018, 0.013],
        [local(s * 0.871, 0.332, 0.461), 0.023, 0.018],
        [local(s * 0.938, 0.261, 0.254), 0],
      ],
      head.v,
      ash,
      27,
      6,
    );
    r.link(local(s * 0.538, 0.161, 0.91), local(s * 0.904, -0.121, 0.485), 0.009, 0.004, cream, 27, 5);
    for (let i = 0; i < 5; i++) {
      const u = i / 5,
        angle = u * 2.081;
      const base = local(s * (0.869 + 0.122 * Math.cos(angle)), 0.452 - u * 1.164, 0.293 - 0.412 * u);
      const middle = local(s * (1.025 + 0.112 * Math.sin(angle)), 0.342 - u * 1.164, -0.256 - 0.348 * u);
      const tip = local(s * (1.331 - 0.21 * u + 0.051 * p.quiver), 0.09 - u * 1.367, -0.509 - u * 0.219);
      r.sweep(
        [
          [base, 0.014],
          [middle, 0.036, 0.022],
          [tip, 0],
        ],
        head.v,
        tint(coat, 0.742 + 0.157 * i),
        27,
        6,
      );
    }
    const root = local(s * 0.448, -0.357, end * 0.853);
    r.link(root, local(s * 0.427, -0.761, end * 0.91), 0.012, 0, 0xd3c597, 0, 6);
    const canine = at(jaw, s * 0.049, -0.054, -0.065);
    r.link(canine, at(jaw, s * 0.048, 0.02, -0.046), 0.009, 0, 0xccb88a, 0, 5);
    for (let i = 0; i < 4; i++) {
      const x = s * (0.029 + i * 0.031),
        edge = 0.16 - 0.022 * i;
      const a = at(chest, x, 0.165, edge);
      const b = at(chest, x * 1.22, 0.027, edge + 0.117);
      const c = at(chest, x * 1.19, -0.191 + i * 0.017, edge + 0.143);
      r.sweep(
        [
          [a, 0.01],
          [b, 0.038, 0.028],
          [c, 0],
        ],
        chest.u,
        tint(cream, 0.997 - i * 0.076),
        27,
        6,
      );
    }
    const nose = local(s * 0.192, -0.168, end + 0.486);
    r.oval(...nose, 0.009, 0.011, 0.009, 0x151210, 0, 5);
  }
}

// A flowing contour from point of buttock to shoulder and brisket. The
// underlying gait and saddle use the original joint and ground locations.
export function horseBarrel(r, bob, coat, m) {
  const breath = 0.011 * Math.sin((m.wildTick ?? 0) * 0.154 + ((m.serial ?? 0) % 53));
  const croup = 0.29 * (m.brace ?? 0);
  r.sweep(
    [
      [[0, 0.968 + bob, -0.856], 0],
      [[0, 0.983 + bob, -0.803], 0.185, 0.179],
      [[0, 1.024 + bob, -0.683], 0.296, 0.318],
      [[0, 1.036 + bob, -0.503], 0.336, 0.359],
      [[0, 0.993 + bob, -0.301], 0.318, 0.336],
      [[0, 0.958 + bob, -0.097], 0.335 + breath, 0.363],
      [[0, 0.969 + bob, 0.154], 0.35 + breath, 0.395],
      [[0, 0.986 + bob, 0.331], 0.329, 0.389],
      [[0, 1.004 + bob, 0.503], 0.292, 0.37 + croup],
      [[0, 1.049 + bob, 0.679], 0.211, 0.271],
      [[0, 1.054 + bob, 0.776], 0],
    ],
    [1, 0, 0],
    coat,
    27,
    13,
  );
}

export function horseMask(r, pose, coat, serial) {
  const dark = tint(coat, 0.429),
    bright = tint(coat, 1.228);
  const { oval, link } = r;
  const seed = Math.imul(serial ?? 0, 0x6d2b79f5) >>> 0;
  // Forelock, muzzle crease and facial markings do not change between LODs.
  for (const s of sides) {
    oval(s * 0.132, 1.734, 0.963, 0.025, 0.022, 0.027, black, 0, 8);
    oval(s * 0.149, 1.736, 0.981, 0.009, 0.014, 0.011, 0x744c2a, 0, 7);
    oval(s * 0.153, 1.736, 0.987, 0.007, 0.009, 0.008, 0x160f0c, 0, 6);
    oval(s * 0.154, 1.741, 0.993, 0.003, 0.003, 0.003, 0xcbbb95, 0, 5);
    link([s * 0.084, 1.691, 1.093], [s * 0.124, 1.683, 0.989], 0.019, 0.012, bright, 27, 7);
    link([s * 0.081, 1.501, 1.239], [s * 0.069, 1.541, 1.242], 0.017, 0.005, bright, 27, 6);
    link([s * 0.044, 1.493, 1.274], [s * 0.068, 1.468, 1.261], 0.016, 0.012, dark, 0, 7);
    link([s * 0.093, 1.434, 1.206], [s * 0.107, 1.427, 1.148], 0.009, 0.003, dark, 0, 6);
    link([0, 1.428, 1.281], [s * 0.093, 1.434, 1.206], 0.005, 0.009, dark, 0, 6);
    for (let i = 0; i < 5; i++) {
      const u = i * 0.187;
      const root = [s * 0.034, 1.316 + u * 0.586, 0.222 + u * 0.513];
      const mid = [s * 0.11 + 0.241 * pose.mane, root[1] - 0.069, root[2] + 0.001];
      const tip = [s * (0.15 - 0.034 * u) + pose.mane, root[1] - 0.223, root[2] - 0.117];
      link(root, mid, 0.042, 0.034, tint(dark, 0.925), 27, 6);
      link(mid, tip, 0.034, 0, tint(dark, 1.163), 27, 6);
    }
  }
  if (seed & 8) {
    const cream = 0xc4b7a3;
    r.quad(
      [-0.029, 1.814, 1.031],
      [0.033, 1.824, 1.029],
      [0.024, 1.721, 1.123],
      [-0.012, 1.715, 1.127],
      cream,
      27,
    );
    r.tri([-0.012, 1.715, 1.127], [0.024, 1.721, 1.123], [seed & 1 ? 0.014 : -0.006, 1.56, 1.234], cream, 27);
  }
  for (let i = 0; i < 6; i++) {
    const x = (i - 2.5) * 0.023;
    const a = [x * 0.59, 1.873, 0.779];
    const b = [x + pose.mane * 0.32, 1.926, 0.879];
    const c = [x + 0.028 + pose.mane * 0.58, 1.764 + Math.cos(i) * 0.043, 1.033];
    link(a, b, 0.024, 0.029, dark, 27, 6);
    link(b, c, 0.029, 0, tint(dark, 1.117), 27, 6);
  }
}

export function dragonCrown(r, skull, chin, coat, p) {
  const edge = tint(coat, 1.231);
  const bony = tint(coat, 0.689);
  for (const s of sides) {
    const nostril = at(skull, s * 0.078, 0.051, 0.568);
    r.oval(...nostril, 0.025, 0.018, 0.017, 0x211718, 0, 9);
    r.link(at(skull, s * 0.039, 0.088, 0.556), at(skull, s * 0.124, 0.06, 0.537), 0.015, 0.012, edge, 26, 6);
    // Broad orbital rim and an amber iris catch the key light from
    // oblique angles. Keep the pupil elliptical through impact blinks.
    const blink = 1 - 0.64 * p.recoil - 0.24 * p.attack;
    const eye = at(skull, s * 0.254, 0.051, 0.154);
    r.oval(...eye, 0.046, 0.039 * blink, 0.043, 0x2d1f1b, 0, 9);
    r.oval(...at(skull, s * 0.275, 0.051, 0.177), 0.031, 0.027 * blink, 0.028, 0xf79a26, 1, 8);
    r.oval(...at(skull, s * 0.292, 0.051, 0.198), 0.012, 0.026 * blink, 0.009, 0x201617, 0, 7);
    r.oval(...at(skull, s * 0.283, 0.064, 0.205), 0.004, 0.004, 0.004, 0xffebb2, 1, 5);
    // Curving orbital plates and tapering whiskers on their own skull
    // transform. A roar pulls the chin barbs down, away from the eye.
    for (let i = 0; i < 4; i++) {
      const t = i / 3;
      const a = at(skull, s * (0.219 - 0.092 * t), 0.119 + 0.081 * t, 0.125 - t * 0.113);
      const b = at(skull, s * (0.248 - 0.063 * t), 0.177 + 0.099 * t, 0.039 - t * 0.097);
      const c = at(skull, s * (0.274 - 0.029 * t), 0.211 + 0.126 * t, -0.181);
      r.sweep(
        [
          [a, 0.043, 0.034],
          [b, 0.031, 0.037],
          [c, 0],
        ],
        skull.u,
        tint(edge, 1 - 0.1 * t),
        26,
        8,
      );
    }
    const a = at(chin, s * 0.097, -0.149, -0.219);
    const b = at(chin, s * 0.146, -0.263, -0.29);
    const c = at(chin, s * (0.186 + p.look * 0.024), -0.341, -0.471 + 0.037 * p.wave);
    r.sweep(
      [
        [a, 0.026],
        [b, 0.019],
        [c, 0],
      ],
      chin.u,
      bony,
      26,
      8,
    );
    for (let i = 0; i < 5; i++) {
      const q = at(chin, s * (0.079 + 0.017 * i), -0.1, -0.022 - 0.078 * i);
      const tip = at(chin, s * (0.084 + 0.019 * i), 0.019, -0.014 - 0.078 * i);
      r.link(q, tip, 0.017, 0, 0xc4af7e, 0, 6);
    }
    for (let i = 0; i < 3; i++) {
      const t = i / 2;
      const a = at(skull, s * (0.211 + 0.066 * t), -0.062 - 0.04 * t, 0.06);
      const b = at(skull, s * (0.346 + 0.062 * t), -0.087 - 0.063 * t, -0.089);
      const c = at(skull, s * (0.434 + 0.089 * t), -0.034 - 0.211 * t, -0.46);
      r.sweep(
        [
          [a, 0.052],
          [b, 0.041],
          [c, 0],
        ],
        skull.v,
        edge,
        26,
        7,
      );
    }
  }
}
