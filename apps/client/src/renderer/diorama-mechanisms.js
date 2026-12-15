import { rig, tint } from './diorama-craft.js';

const iron = 0x42413d,
  steel = 0x858581,
  brass = 0xc69b54,
  beam = 0x673f27,
  oak = 0x996442,
  hemp = 0xb99a64;
const east = Math.PI / 2,
  tau = Math.PI * 2;
const fittings =
  /^(?:(?:wooden|stone|sandstone) rail|(?:wooden |rope |tall |vat )?ladder|wooden shelf|log post|rope|net|tightrope|pulley|winch|wood curls|wood|logs|oar|tracks .+|pulley crane .+)$/;

export function mechanical(name, id) {
  // Stair and ramp supports are also called "wood". Only the scrap
  // wood family is a loose pile of boards.
  if (name === 'wood' && (id < 0x1b81 || id > 0x1b9b)) return false;
  if (name === 'log post' && (id < 0x145 || id > 0x148)) return false;
  // Raised dock lines are assembled by drawMoorings with their posts.
  return fittings.test(name) && !(name === 'rope' && id >= 0x3a6 && id <= 0x3a9);
}

function rail(g, o, near) {
  const wood = o.name === 'wooden rail';
  const along = wood ? o.id < 0x884 : o.id % 2 === 1;
  const { block, taper } = rig(g, o.x, o.y, o.z, along ? 0 : east);
  const c = o.color ?? (wood ? oak : o.name === 'stone rail' ? 0xb1aa9c : 0xd9ae74);
  const m = wood ? 3 : 4;
  const h = (o.height || 5) / 7;
  block(0, h - 0.112, 0, 1, 0.112, wood ? 0.126 : 0.221, c, m);
  block(0, 0, 0, 1, 0.091, wood ? 0.101 : 0.195, tint(c, 0.86), m);
  const n = near ? 3 : 2;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n - 0.5;
    if (wood) block(u, 0.088, 0, 0.065, h - 0.198, 0.077, beam, 3);
    else {
      taper(u, 0.08, 0, 0.074, 0.073, 0.048, 0.048, h * 0.43, c, 4, 4);
      taper(u, 0.08 + h * 0.43, 0, 0.048, 0.048, 0.078, 0.073, h * 0.57 - 0.189, c, 4, 4);
    }
  }
}

function ladder(g, o, near) {
  const rope = o.name === 'rope ladder';
  const angle = o.id === 0x899 ? 0 : o.flags >>> 31 || o.id === 0x8a6 ? Math.PI : east;
  const { link } = rig(g, o.x, o.y, o.z, angle);
  const h = (o.height || 10) / 7;
  const n = Math.max(2, Math.round(h / 0.245)),
    slope = rope ? 0.05 : 0.479;
  const p = (u, f) => [(2 * f - 1) * slope, f * h, u + (rope ? 0.021 * Math.sin(f * 5) : 0)];
  for (const s of [-1, 1])
    link(
      p(s * 0.3, 0),
      p(s * 0.3, 1),
      rope ? 0.026 : 0.048,
      rope ? 0.025 : 0.048,
      rope ? hemp : beam,
      rope ? 15 : 3,
      near ? 6 : 4,
    );
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n;
    link(p(-0.336, f), p(0.336, f), 0.036, 0.036, oak, 3, 4);
    if (rope && near)
      for (const s of [-1, 1]) link(p(0.3 * s, f - 0.015), p(0.3 * s, f + 0.015), 0.052, 0.052, hemp, 15, 4);
  }
}

// Pulley cranes in the harbour are ten art slices with different indexes
// on each facing. Each slice identifies the same mast and dock elevation.
const north = [
  [0, -1],
  [0, 0],
  [0, 1],
  [0, 2],
  [1, 1],
  [1, 0],
  [-1, 1],
  [-1, 0],
  [0, -3],
  [0, -2],
];
const south = [
  [0, 1],
  [0, 0],
  [0, -1],
  [0, 3],
  [1, 0],
  [-1, 0],
  [1, -1],
  [0, 2],
  [0, -2],
  [-1, -1],
];
function crane(g, o, seen, near) {
  const reversed = o.name.endsWith('south');
  const [a, b] = (reversed ? south[o.id - 0x49e8] : north[o.id - 0x49de]) ?? [0, 0];
  const x = o.x - a,
    z = o.z - b;
  const key = [x, z, Math.round(o.y * 7), reversed].join('/');
  if (seen.has(key)) return;
  seen.add(key);
  const { block, taper, link } = rig(g, x, o.y, z, reversed ? Math.PI : 0);
  for (const s of [-1, 1]) {
    block(s * 0.416, 0, 0.38, 0.213, 0.216, 2.067, beam, 3);
    block(0, 0.204, s * 0.64 + 0.38, 1.173, 0.132, 0.179, oak, 3);
    link([s * 0.406, 0.197, 1.157], [0, 1.982, 0], 0.109, 0.088, oak, 3, 4);
  }
  taper(0, 0.237, 0, 0.203, 0.203, 0.117, 0.117, 3.376, beam, 3, 8);
  link([0, 2.131, 0.35], [0, 3.358, -2.962], 0.132, 0.107, oak, 3, 4);
  link([0, 0.813, 0], [0, 2.953, -1.944], 0.119, 0.09, beam, 3, 4);
  link([0, 3.482, 0], [0, 0.32, 1.174], 0.031, 0.031, hemp, 15, 5);
  for (const h of [0.407, 1.997, 3.408]) taper(0, h, 0, 0.219, 0.219, 0.219, 0.219, 0.107, iron, 16, 8);
  for (const s of [-1, 1]) {
    block(s * 0.206, 2.916, -2.75, 0.053, 0.428, 0.14, iron, 16);
    link([s * 0.205, 3.42, 0], [s * 0.075, 3.244, -2.801], 0.033, 0.033, hemp, 15, 5);
  }
  link([-0.189, 3.053, -2.753], [0.189, 3.053, -2.753], 0.157, 0.157, brass, 16, 10);
  link([0, 3.06, -2.87], [0, 1.031, -2.87], 0.034, 0.034, hemp, 15, 6);
  link([0, 1.121, -2.87], [0, 0.817, -2.87], 0.052, 0.052, iron, 16, 6);
  link([0, 0.817, -2.87], [0.144, 0.772, -2.87], 0.052, 0.039, iron, 16);
  link([0.144, 0.772, -2.87], [0.193, 0.927, -2.87], 0.039, 0.014, iron, 16);
  if (near) {
    link([-0.551, 0.797, 0.251], [0.551, 0.797, 0.251], 0.112, 0.112, iron, 16, 8);
    link([-0.349, 0.797, 0.251], [0.349, 0.797, 0.251], 0.148, 0.148, hemp, 15, 9);
    block(0.527, 0.782, 0.251, 0.061, 0.367, 0.07, iron, 16);
    block(0.663, 1.093, 0.251, 0.288, 0.061, 0.061, oak, 3);
    link([0, 0.827, 0.364], [0, 3.529, 0.177], 0.027, 0.027, hemp, 15);
  }
}

function bendTrack(g, cx, y, cz, dx, dz, near, seen, isSwitch) {
  const key = [cx, cz, y, dx, dz].join(',');
  if (seen.has(key)) return;
  seen.add(key);
  const { link } = rig(g, cx, y, cz);
  const p = (f, r, v) => [-dx * r * Math.cos(f * east), v, -dz * r * Math.sin(f * east)];
  const count = near ? 10 : 6;
  for (let i = 0; i < count; i++) {
    const u = (i + 0.5) / count;
    link(p(u, 1.03, 0.026), p(u, 1.97, 0.026), 0.071, 0.071, beam, 3, 4);
    const h = isSwitch ? 0.114 : 0.095;
    for (const r of [1.207, 1.793])
      link(p(i / count, r, h), p((i + 1) / count, r, h), 0.041, 0.041, steel, 16, 4);
  }
}

function tracks(g, o, near, seen) {
  const { id, x, y, z } = o;
  const bend = id >= 0xae48 && id <= 0xae53;
  const end = id >= 0xae42 && id <= 0xae45;
  if (bend) {
    const type = Math.floor((id - 0xae48) / 3),
      part = (id - 0xae48) % 3;
    const dx = [1, -1, -1, 1][type],
      dz = [1, 1, -1, -1][type];
    // On Trammel west-facing turns stack their first two graphics on
    // a single tile. Each trio still describes one quarter circle.
    const shift = type === 3 ? (part === 2 ? 0 : 2) : part;
    const cx = x + (shift === 0 ? 1.5 : 0.5) * dx,
      cz = z + (shift === 2 ? 1.5 : 0.5) * dz;
    return bendTrack(g, cx, y, cz, dx, dz, near, seen, false);
  }
  // The straight part of a switch runs under the first pair of slices.
  // Join that route to the perpendicular rail with one shared curve.
  const turn = (id >= 0xae58 && id <= 0xae5b) || (id >= 0xae60 && id <= 0xae63);
  if (turn) {
    const north = id < 0xae60;
    const part = id % 4;
    const a = part === 1 || part === 2 ? 1.5 : 0.5,
      b = part < 2 ? 1.5 : 0.5;
    bendTrack(g, x + (north ? b : -a), y, z + (north ? a : b), north ? 1 : -1, 1, near, seen, true);
    if (part >= 2) return;
  }
  const along = id === 0xae47 || (end && id % 2 === 1) || /east switch|west switch/.test(o.name);
  const { block, link } = rig(g, x, y, z, along ? 0 : east);
  const n = near ? 3 : 2;
  for (let i = 0; i < n; i++) block((i + 0.5) / n - 0.5, 0.005, 0, 0.14, 0.065, 0.947, beam, 3);
  for (const s of [-1, 1]) {
    block(0, 0.071, s * 0.293, 1, 0.067, 0.067, steel, 16);
    if (near) block(0, 0.056, s * 0.293, 1, 0.034, 0.099, iron, 16);
    if (end) block(0, 0.028, s * 0.293, 0.108, 0.379, 0.114, iron, 16);
    if (!turn && o.name.includes('switch'))
      link([-0.49, 0.11, s * 0.291], [0.49, 0.11, s * 0.291 + 0.229], 0.031, 0.031, steel, 16, 4);
  }
  if (end) block(0, 0.337, 0, 0.138, 0.161, 0.887, oak, 3);
}

export function drawMechanism(g, o, near, seen) {
  const { name: n, x, y, z, id } = o;
  if (n.startsWith('tracks ')) return tracks(g, o, near, seen);
  if (n.startsWith('pulley crane')) return crane(g, o, seen, near);
  if (n.endsWith('rail')) return rail(g, o, near);
  if (n.endsWith('ladder')) return ladder(g, o, near);
  const { block, link, taper, quad } = rig(g, x, y, z, id % 2 ? 0 : east);
  if (n === 'wooden shelf') {
    for (const s of [-1, 1]) block(s * 0.457, 0, -0.238, 0.073, 1.719, 0.393, beam, 3);
    for (const h of [0.039, 0.442, 0.83, 1.219, 1.642]) block(0, h, -0.227, 0.909, 0.065, 0.418, oak, 3);
    if (near)
      for (const s of [-1, 1]) {
        link([s * 0.397, 0.04, -0.422], [-s * 0.397, 1.617, -0.422], 0.026, 0.026, beam, 3, 4);
        block(s * 0.443, 1.651, -0.023, 0.085, 0.077, 0.055, brass, 16);
      }
  } else if (n === 'log post') {
    const h = (o.height || 20) / 7;
    taper(0, -0.067, 0, 0.163, 0.163, 0.15, 0.15, h + 0.067, beam, 3, 8);
    for (const v of [0.084, h - 0.18]) taper(0, v, 0, 0.182, 0.182, 0.182, 0.182, 0.092, iron, 16, 8);
  } else if (n === 'rope' || n === 'wood curls') {
    const r = n === 'rope' ? 0.324 : 0.117;
    const count = near ? 24 : 12;
    const p = (i) => {
      const a = (i / count) * tau * 2.7;
      const d = r * (0.26 + (0.74 * i) / count);
      return [d * Math.cos(a), 0.044, d * Math.sin(a)];
    };
    for (let i = 0; i < count; i++) link(p(i), p(i + 1), 0.027, 0.027, hemp, 15, 4);
  } else if (n === 'net') {
    const count = near ? 7 : 4;
    for (let i = 0; i <= count; i++) {
      const u = i / count - 0.5;
      link([u, 0.012, 0.05], [u, 2.115, 0], 0.012, 0.013, hemp, 15, 3);
      for (let j = 0; j < 2; j++) {
        const v = (2 * (i + j * 0.5)) / count;
        if (v > 2) continue;
        link([-0.5, v, 0.05 - v * 0.025], [0.5, v, 0.05 - v * 0.025], 0.013, 0.013, hemp, 15, 3);
      }
    }
    block(0, 2.048, 0, 1, 0.074, 0.067, beam, 3);
  } else if (n === 'wood' || n === 'logs') {
    const count = n === 'wood' ? 3 : 5;
    for (let j = 0; j < count; j++) {
      const row = j >= 3;
      const u = (j - (row ? 3.5 : 1)) * 0.163,
        v = row ? 0.215 : 0.079;
      if (n === 'wood') block(0, v - 0.04, u, 0.784, 0.074, 0.137, tint(beam, 0.881 + 0.11 * j), 3);
      else {
        link([-0.411, v, u], [0.411, v, u], 0.083, 0.084, beam, 3, 7);
        for (const s of [-1, 1])
          quad(
            [s * 0.41, v - 0.057, u - 0.057],
            [s * 0.41, v + 0.057, u - 0.057],
            [s * 0.41, v + 0.057, u + 0.057],
            [s * 0.41, v - 0.057, u + 0.057],
            oak,
            3,
          );
      }
    }
  } else if (n === 'tightrope') link([-0.5, 0.038, 0], [0.5, 0.038, 0], 0.036, 0.036, hemp, 15, 5);
  else if (n === 'oar') {
    block(0, 0.021, 0, 1.128, 0.044, 0.052, oak, 3);
    block(0.439, 0.021, 0, 0.396, 0.043, 0.184, beam, 3);
  } else {
    block(0, 0.012, 0, 0.472, 0.099, 0.46, beam, 3);
    for (const s of [-1, 1]) block(s * 0.184, 0.071, 0, 0.08, 0.374, 0.112, iron, 16);
    link([-0.237, 0.315, 0], [0.239, 0.315, 0], 0.089, 0.089, brass, 16, 8);
    link([-0.156, 0.315, 0], [0.157, 0.315, 0], 0.129, 0.129, hemp, 15, 9);
  }
}
