import { rig, tint } from './diorama-craft.js';

const bronze = 0x9e7547,
  brass = 0xc9a263,
  water = 0x487e85,
  oak = 0x805034,
  iron = 0x383b3c;
const tau = Math.PI * 2;
// Trammel fountain art traces a 4×4 spiral. At some sites one corner
// is missing or replaced. Each fragment still identifies the same basin,
// even when the visible patch clips its centre.
const pieces = [
  [0, 3],
  [1, 3],
  [2, 3],
  [3, 3],
  [3, 2],
  [3, 1],
  [3, 0],
  [2, 0],
  [2, 1],
  [2, 2],
  [1, 2],
  [0, 2],
  [0, 1],
  [1, 1],
  [1, 0],
  [0, 0],
  [0, 0],
];
const alternate = new Map([
  [0x19e5, 10],
  [0x19e7, 8],
  [0x19e9, 12],
  [0x19eb, 14],
]);

export function collectFountain(pool, o) {
  const { id, x, z, y } = o;
  const slot =
    id >= 0x1731 && id <= 0x1741
      ? id - 0x1731
      : id >= 0x19c3 && id <= 0x19d3
        ? id - 0x19c3
        : alternate.get(id);
  const [a, b] = pieces[slot] ?? [1.5, 1.5];
  const cx = x + 1.5 - a,
    cz = z + 1.5 - b;
  const key = cx + ',' + cz + ',' + Math.round(y * 7);
  const group = pool.get(key);
  if (group) {
    group.count++;
    if (o.serial && !group.o.serial) group.o = o;
  } else pool.set(key, { o, count: 1, cx, cz, full: slot !== undefined });
}

// A stone curb has an actual hollow centre. A capped cylinder would
// hide both the water and the view down the well.
function rim({ taper }, y, r, width, h, col, m, n) {
  const slice = (y, a, b, d, c) => taper(0, y, 0, a, a, b, b, d, c, m, n, 0, 0, 0);
  slice(y, r - 0.03, r, h - 0.033, tint(col, 0.88));
  slice(y + h - 0.033, r, r - 0.021, 0.033, col);
  slice(y + h, r - 0.021, r - width, 0.002, tint(col, 1.11));
  slice(y + h, r - width, r - width, -h, tint(col, 0.71));
}

function fountain(g, cx, y, cz, col, low, near, scale) {
  const r = rig(g, cx, y, cz, 0, scale);
  const { taper, link } = r;
  const n = near ? 16 : 10;
  const h = low ? 0.44 : 0.81;
  const stone = (v, b, t, height, c = col, m = 4) => taper(0, v, 0, b, b, t, t, height, c, m, n);
  const dark = tint(col, 0.71),
    trim = tint(col, 1.2);
  stone(-0.04, 1.979, 1.921, 0.21, dark);
  stone(0.163, 1.918, 1.756, 0.106, col);
  rim(r, 0.245, 1.774, 0.128, h - 0.245, col, 4, n);
  rim(r, h - 0.092, 1.867, 0.273, 0.13, trim, 4, n);
  stone(h - 0.112, 1.655, 1.655, 0.012, water, 2);
  stone(h - 0.105, 0.524, 0.426, 0.201, dark);
  stone(h + 0.063, 0.447, 0.441, 0.067, bronze, 16);
  stone(h + 0.126, 0.386, 0.216, 0.61, col);
  stone(h + 0.694, 0.224, 0.695, 0.242, trim);
  stone(h + 0.916, 0.691, 0.69, 0.061, bronze, 16);
  rim(r, h + 0.971, 0.733, 0.115, 0.129, col, 4, n);
  stone(h + 1.022, 0.622, 0.622, 0.037, water, 2);
  stone(h + 1.054, 0.226, 0.139, 0.23, bronze, 16);
  stone(h + 1.28, 0.153, 0.213, 0.134, brass, 16);
  stone(h + 1.414, 0.213, 0.075, 0.15, bronze, 16);
  stone(h + 1.561, 0.078, 0.051, 0.157, water, 28);
  // A jet follows a parabolic arc. Use the waterfall material for moving
  // streaks and a separate, rippled surface at the point of impact.
  const jets = near ? 8 : 4;
  for (let i = 0; i < jets; i++) {
    const a = (tau * (i + 0.5)) / jets;
    const p = (u, v) => [u * Math.cos(a), h + v, u * Math.sin(a)];
    const arc = (f) => p(0.739 + 0.546 * f, 1.03 + 0.763 * f - 1.889 * f * f);
    const top = (f) => p(0.515 * f, 1.702 + 0.434 * f - 1.087 * f * f);
    if (near) {
      link(p(0.25, 0.736), p(0.335, 0.145), 0.032, 0.039, bronze, 16, 5);
      link(p(0.596, 1.026), p(0.778, 1.026), 0.089, 0.066, brass, 16, 6);
      if (!low) {
        link(p(1.781, 0.272 - h), p(1.812, -0.06), 0.071, 0.056, bronze, 16, 5);
        const [x, y, z] = p(1.862, -0.18);
        taper(x, y, z, 0.082, 0.082, 0.049, 0.049, 0.123, brass, 16, 6);
      }
    }
    const s = near ? 7 : 4;
    for (let j = 0; j < s; j++) {
      link(arc(j / s), arc((j + 1) / s), 0.038, 0.038, water, 28, 4);
      if (i % 2 === 0) link(top(j / s), top((j + 1) / s), 0.025, 0.025, water, 29, 4);
    }
    if (near) {
      const [x, y, z] = arc(1);
      taper(x, y - 0.009, z, 0.18, 0.18, 0.058, 0.058, 0.065, water, 28, 8);
      for (const f of [-1, 1])
        link([x, y, z], [x + 0.094 * f, y + 0.105, z + 0.065 * f], 0.022, 0.009, water, 29, 4);
    }
  }
}

export function drawFountains(g, pool) {
  for (const { o, cx, cz, full, count } of pool.values()) {
    // The Trammel garden at 1532,1461 contains a displaced second
    // 0x1734 corner beside the intact fountain. A lone fragment next
    // to a stronger centre belongs to that basin on the same storey.
    if (full && !o.serial && count === 1 && pool.size > 1) {
      let overlap = false;
      for (let dx = -2; dx <= 2 && !overlap; dx++)
        for (let dz = -2; dz <= 2; dz++) {
          const key = [cx + dx, cz + dz, Math.round(o.y * 7)].join(',');
          if (pool.get(key)?.count > 1) overlap = true;
        }
      if (overlap) continue;
    }
    const single = !full || (count === 1 && o.serial);
    const begin = g.count;
    const near = cx * cx + cz * cz <= 196 && g.count < 172000;
    fountain(
      g,
      single ? o.x : cx,
      o.y,
      single ? o.z : cz,
      o.color ?? (o.height === 3 ? 0xb7b6a7 : 0xb3a38e),
      o.height === 3,
      near,
      single ? 0.365 : 1,
    );
    if (o.serial) g.mark(begin, o.serial);
  }
}

export function drawWell(g, o, near) {
  const r = rig(g, o.x, o.y, o.z, o.id === 0xa300 ? Math.PI / 2 : 0);
  const { link, block, quad, taper, tri } = r;
  const c = o.color ?? 0x928879,
    broken = o.id === 0xaa26;
  const n = near ? 12 : 8;
  rim(r, 0, 0.808, 0.13, broken ? 0.423 : 0.77, c, 4, n);
  if (!broken) rim(r, 0.73, 0.886, 0.242, 0.178, tint(c, 1.16), 4, n);
  taper(0, 0.085, 0, 0.674, 0.674, 0.676, 0.676, 0.022, water, 2, n);
  if (broken) return;
  for (const s of [-1, 1]) {
    block(s * 0.761, 0.844, 0, 0.129, 1.456, 0.127, oak, 3);
    block(s * 0.761, 0.91, 0, 0.157, 0.129, 0.15, iron, 16);
    link([s * 0.76, 1.783, 0], [s * 0.423, 2.218, 0], 0.065, 0.058, oak, 3, 4);
    if (o.id === 0xaa25 && s === 1) continue;
    quad([-1.01, 2.56, 0], [1.01, 2.56, 0], [1.01, 2.065, 0.692 * s], [-1.01, 2.065, 0.692 * s], 0x8c4a31, 7);
    tri([s * 0.833, 2.56, 0], [s * 0.833, 2.062, -0.691], [s * 0.833, 2.062, 0.691], oak, 3);
    block(0, 2.01, 0.692 * s, 2.016, 0.091, 0.072, oak, 3);
  }
  block(0, 2.511, 0, 2.043, 0.089, 0.092, oak, 3);
  link([-0.901, 1.572, 0], [1.008, 1.572, 0], 0.08, 0.08, oak, 3, 8);
  link([-0.184, 1.572, 0], [0.184, 1.572, 0], 0.116, 0.116, 0xc39965, 15, 12);
  block(0.946, 1.238, 0, 0.047, 0.385, 0.066, iron, 16);
  block(1.033, 1.221, 0, 0.22, 0.07, 0.07, oak, 3);
  link([0, 1.57, 0.087], [0, 0.138, 0.087], 0.019, 0.019, 0xc39965, 15, 5);
  taper(0.28, 0.858, 0.649, 0.127, 0.127, 0.161, 0.161, 0.289, oak, 3, 9);
  taper(0.28, 1.123, 0.649, 0.164, 0.164, 0.164, 0.164, 0.034, iron, 16, 9);
  taper(0.28, 1.156, 0.649, 0.143, 0.143, 0.143, 0.143, 0.008, water, 2, 9);
}
