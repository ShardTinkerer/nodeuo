import { tint } from './diorama-craft.js';

const sides = [-1, 1];
const amber = 0xffc15b;

// Keep every joint present across poses so the same contour can be
// animated directly in the distance or baked into a close-up skin.
function slug(r, m, p, low) {
  const c = m.color ?? 0x879132;
  const mantle = tint(c, 0.59);
  const y = 0.37 + 0.039 * p.wave - 0.1 * p.recoil;
  const z = 0.36 + 0.16 * p.attack;
  const sway = p.step * 0.12 + p.wave * 0.026;
  r.oval(0, 0.082, 0, 0.247, 0.081, 0.601, tint(c, 1.32), 16, low ? 5 : 10);
  const trunk = [
    [[0, 0.07, -0.68], 0, 0],
    [[-sway, 0.109, -0.49], 0.143, 0.082],
    [[0, 0.167, -0.21], 0.206, 0.131],
    [[sway, 0.233 + p.lift * 0.19, 0.022], 0.218, 0.173],
    [[sway, 0.24, 0.21], 0.175, 0.164],
    [[sway, y, z], 0.138, 0.134],
    [[sway, y, z + 0.123], 0, 0],
  ];
  if (low) {
    r.oval(0, 0.177, -0.123, 0.213, 0.154, 0.451, c, 16, 5);
    r.link(trunk[4][0], trunk[5][0], 0.16, 0.123, c, 16, 5);
  } else r.sweep(trunk, [1, 0, 0], c, 16, 9);
  r.oval(sway, 0.294 + p.lift * 0.19, -0.054, 0.217, 0.157, 0.258, mantle, 16, low ? 4 : 8);
  for (const s of sides) {
    const tip = [sway + s * (0.181 + p.wave * 0.029), y + 0.242 - 0.084 * p.attack, z + 0.128];
    r.link([sway + s * 0.057, y, z], tip, 0.041, 0.021, c, 16, 5);
    r.oval(...tip, 0.042, 0.041, 0.036, 0x20231a, 16, 5);
    if (low) continue;
    r.oval(tip[0], tip[1], tip[2] + 0.029, 0.02, 0.02, 0.013, amber, 18, 4);
    r.link([sway, y - 0.033, z], [sway + s * 0.164, y - 0.051, z + 0.168], 0.038, 0, c, 16);
    for (let i = 0; i < 5; i++)
      r.oval(sway + s * 0.154, 0.378 - i * 0.012, 0.05 - i * 0.061, 0.028, 0.03, 0.027, 0xc3ca56, 16, 4);
  }
}

// A mite has a single domed trunk, four pairs of legs and short palps.
// Slate plates overlap above the flexible dark underside.
function mite(r, m, p, low) {
  const c = m.color ?? 0x736c60;
  const dark = tint(c, 0.48);
  const y = 0.295 + 0.023 * p.wave - 0.06 * p.recoil;
  const z = 0.103 * p.attack;
  r.oval(0, y, z, 0.34, 0.241, 0.375, dark, 15, low ? 5 : 9);
  r.oval(0, y + 0.103, z - 0.034, 0.319, 0.228, 0.337, c, 4, low ? 5 : 8);
  for (const s of sides) {
    for (let i = 0; i < 4; i++) {
      const step = s * (i % 2 ? -1 : 1);
      const back = (i - 1.5) * 0.195;
      const knee = [s * (0.479 - back * back), y + 0.058 + p.lift * step, back * 1.38 + z];
      const foot = [
        s * (0.569 - back * back),
        0.019 + Math.max(0, step * p.lift),
        back * 1.68 + p.step * step * 0.5,
      ];
      r.link([s * 0.149, y, back * 0.65 + z], knee, 0.063, 0.046, dark, 15, low ? 3 : 5);
      r.link(knee, foot, 0.053, 0.007, c, 4, low ? 3 : 5);
      if (!low) r.oval(...knee, 0.063, 0.066, 0.066, tint(c, 1.27), 4, 4);
    }
    const fang = [s * (0.115 - p.attack * 0.068), y - 0.084, z + 0.496];
    r.link([s * 0.105, y, z + 0.274], fang, 0.089, 0.029, dark, 15, 5);
    r.oval(s * 0.11, y + 0.068, z + 0.34, 0.042, 0.026, 0.03, amber, 18, 4);
    if (low) continue;
    for (let i = 0; i < 3; i++)
      r.taper(
        s * 0.126,
        y + 0.197,
        z + 0.142 - i * 0.159,
        0.155,
        0.124,
        0.076,
        0.059,
        i === 1 ? 0.189 : 0.146,
        tint(c, 1.17 - 0.12 * i),
        4,
        5,
        s * 0.052,
        -0.079,
      );
  }
}

function swarm(r, m, p, low, flies) {
  const c = m.color ?? (flies ? 0x38544b : 0x6a4e24);
  const count = flies ? (low ? 2 : 3) : low ? 4 : 9;
  const size = flies ? 2.71 : 1;
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996;
    const pulse = Math.cos(a) * p.wave + Math.sin(a) * p.turn;
    const radius = (i ? 0.27 + (i % 3) * 0.109 : 0) * (flies ? 1.84 : 1) * (1 - 0.39 * p.attack);
    const x = radius * Math.cos(a + pulse * 0.43);
    const y = (flies ? 1.66 : 1.07) + Math.sin(i * 1.93) * 0.403 + pulse * 0.13 - p.recoil * 0.21;
    const z = radius * Math.sin(a + pulse * 0.43) + p.attack * 0.38;
    const at = (u, v, w) => [x + u * size, y + v * size, z + w * size];
    r.oval(x, y, z, 0.046 * size, 0.065 * size, 0.12 * size, c, 16, 4);
    if (!low) {
      r.oval(
        ...at(0, -0.008, -0.04),
        0.052 * size,
        0.065 * size,
        0.034 * size,
        flies ? 0x526555 : amber,
        16,
        4,
      );
      r.oval(...at(0, 0.009, 0.102), 0.047 * size, 0.046 * size, 0.047 * size, 0x261d17, 16, 4);
    }
    for (const s of sides) {
      const edge = at(s * 0.16, 0.058 + 0.076 * pulse, -0.042);
      const tip = at(s * 0.13, 0.041 + 0.079 * pulse, -0.118);
      r.quad(at(0, 0.023, 0.055), edge, tip, at(0, 0.021, -0.034), 0xc0cfb6, 16);
      if (flies && !low) r.oval(...at(s * 0.037, 0.017, 0.129), 0.052, 0.084, 0.064, 0x902821, 16, 5);
    }
  }
}

function larvae(r, m, p, low) {
  const c = m.color ?? 0xd8c297;
  r.oval(0, 0.092, 0, 0.39, 0.091, 0.357, 0x584332, 16, 6);
  for (let i = 0; i < (low ? 5 : 10); i++) {
    const a = 2.4 * i;
    const radius = i < 7 ? 0.259 : 0.102;
    const x = Math.cos(a) * radius,
      z = Math.sin(a) * radius;
    const h = (i < 7 ? 0.147 : 0.266) + Math.sin(a) * p.wave * 0.046;
    const tip = [x + Math.sin(a) * 0.091, h + 0.114 + 0.089 * p.attack, z + 0.097 + p.attack * 0.09];
    const mid = [x + 0.045 * p.wave, h + 0.107, z];
    r.link([x, h - 0.04, z - 0.103], mid, 0.079, 0.083, c, 17, 5);
    r.link(mid, tip, 0.081, 0.049, tint(c, 0.91), 17, 5);
    if (!low) {
      r.oval(...mid, 0.09, 0.089, 0.09, c, 17, 5);
      r.oval(...tip, 0.041, 0.044, 0.042, 0x603824, 16, 4);
    }
  }
}

export function colony(r, m, p, low) {
  switch (m.trait) {
    case 'slug':
      slug(r, m, p, low);
      break;
    case 'mite':
      mite(r, m, p, low);
      break;
    case 'swarm':
      swarm(r, m, p, low, false);
      break;
    case 'flies':
      swarm(r, m, p, low, true);
      break;
    case 'maggots':
      larvae(r, m, p, low);
      break;
    case 'blood': {
      const c = m.color ?? 0x842025;
      r.oval(0, 0.069, 0, 0.396, 0.067, 0.323, tint(c, 0.61), 16, low ? 5 : 9);
      for (let i = 0; i < 6; i++) {
        const w = Math.sin(i) * p.turn + Math.cos(i) * p.wave;
        const h = 0.114 + 0.043 * w + p.attack * 0.041;
        r.oval(0.216 * Math.sin(i), h, 0.176 * Math.cos(i), 0.173, h, 0.144, c, 16, 5);
      }
      break;
    }
    default:
      return false;
  }
  return true;
}
