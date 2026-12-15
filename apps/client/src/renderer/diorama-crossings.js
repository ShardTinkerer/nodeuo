import { rig } from './diorama-craft.js';

const plank = 0x9a6840,
  beam = 0x613721,
  iron = 0x404141,
  hemp = 0xb99a64;
const point = (x, z) => x + ',' + z;
const east = Math.PI / 2;

export function crossing(t) {
  const n = t.name;
  if (n === 'wooden ramp' || n === 'dungeon ramp') return 'ramp';
  if (n === 'hanging pole') return 'rack';
  if (n === 'suspension bridge') return 'rope';
  if (n === 'ship') return 'hull';
  if (n === 'mast' || n === 'sail' || /^(?:britanianship sails|shipsails )/.test(n)) return 'rigging';
}

// Four different ascent directions. 0x87a and 0x87b have identical
// tiledata flags; on Trammel they rise west and north respectively.
function ramp(g, o) {
  const wood = o.name === 'wooden ramp';
  const angle = [Math.PI, east, 0, -east][(o.id - (wood ? 0x87a : 0x11bc)) & 3];
  const { quad, link } = rig(g, o.x, o.y, o.z, angle);
  const h = (o.height || 5) / 7;
  const p = (u, v, s) => [u, h * (u + 0.5) + v, s * 0.5];
  const col = wood ? plank : 0x81796f,
    m = wood ? 3 : 4;
  for (const s of [-1, 1]) {
    quad(p(-0.5, 0, s), p(0.5, 0, s), p(0.5, -0.102, s), p(-0.5, -0.102, s), col, m);
    if (wood) link(p(-0.5, -0.1, 0.827 * s), p(0.5, -0.1, 0.827 * s), 0.074, 0.074, beam, 3, 4);
  }
  for (const v of [0, -0.102]) quad(p(-0.5, v, -1), p(-0.5, v, 1), p(0.5, v, 1), p(0.5, v, -1), col, m);
  if (wood && o.x * o.x + o.z * o.z < 144)
    for (const u of [-0.365, 0, 0.365]) link(p(u, 0, -0.931), p(u, 0, 0.931), 0.022, 0.022, beam, 3, 4);
}

function rack(g, o) {
  const { block, link } = rig(g, o.x, o.y, o.z, o.id <= 0x10ae ? east : 0);
  block(0, 1.699, 0, 1, 0.089, 0.092, plank, 3);
  const start = o.id === 0x10ac || o.id === 0x10af;
  if (start || o.id === 0x10ae || o.id === 0x10b1) {
    const u = start ? 0.373 : -0.373;
    block(u, 0, 0, 0.093, 1.867, 0.121, beam, 3);
    block(u, 0.01, 0, 0.183, 0.091, 0.971, beam, 3);
    block(u, 1.67, 0, 0.141, 0.129, 0.15, iron, 16);
    for (const s of [-1, 1]) link([u, 0.063, s * 0.385], [u, 0.567, 0], 0.047, 0.049, plank, 3, 4);
  }
  link([0, 1.703, 0], [0, 1.384, 0], 0.018, 0.019, iron, 16, 5);
  link([0, 1.384, 0], [0.093, 1.461, 0], 0.018, 0.014, iron, 16, 5);
}

// These are cable slices placed alongside a walkable strip, never a
// 20-Z wall. Span the actual series of pieces, even at a block seam.
function ropes(g, tiles) {
  const indexed = new Map();
  const along = (t) => t.id >= 0x7fd;
  for (const t of tiles) {
    const key = point(t.x, t.z);
    const old = indexed.get(key);
    if (!old || t.y < old.y) indexed.set(key, t);
  }
  for (const t of indexed.values()) {
    const x = along(t);
    const at = (i) => indexed.get(point(t.x + (x ? i : 0), t.z + (x ? 0 : i)));
    const same = (o) => o && along(o) === x && Math.abs(t.y - o.y) < 0.82;
    if (same(at(-1))) continue;
    let last = 0;
    while (same(at(last + 1))) last++;
    const side = (at(Math.floor(last / 2)).id & 1 ? -1 : 1) * 0.369;
    const { block, link } = rig(g, t.x + (x ? 0 : side), t.y, t.z + (x ? side : 0), x ? 0 : -east);
    const h = (i) => Math.min(1.63, last * 0.166) * ((2 * i) / Math.max(1, last) - 1) ** 2 + 1.182;
    for (let i = 0; i <= last; i++) {
      const end = i === 0 || i === last;
      const height = h(i),
        w = end ? 0.211 : 0.071;
      block(i, -0.179, 0, w, height + 0.294, w, beam, 3);
      // Plank tiles end half a tile from each support. Tie the posts
      // into the deck so the cables do not appear suspended in mid-air.
      block(i, -0.179, (x ? -1 : 1) * Math.sign(side) * 0.2, end ? 0.247 : 0.161, 0.149, 0.594, beam, 3);
      if (end) {
        block(i, 0.02, 0, 0.279, 0.181, 0.279, iron, 16);
        block(i, height - 0.088, 0, 0.259, 0.139, 0.259, hemp, 15);
      }
      if (i) {
        link([i - 1, h(i - 1), 0], [i, height, 0], 0.051, 0.051, hemp, 15, 6);
        for (const v of [0.372, 0.913]) link([i - 1, v, 0], [i, v, 0], 0.024, 0.024, hemp, 15, 4);
      }
    }
  }
}

function sail(g, x, y, z, yaw, span, h, col) {
  const { quad, link, taper } = rig(g, x, y, z, yaw);
  taper(0, 0, 0, 0.115, 0.115, 0.072, 0.072, h + 0.436, beam, 3, 8);
  const p = (u, f) => [span * u, h - f * h * 0.637, Math.sin(f * Math.PI) * span * 0.212];
  for (let i = 0; i < 6; i++)
    for (let j = 0; j < 6; j++) {
      const u = i / 3 - 1,
        v = j / 6;
      quad(p(u, v), p(u + 1 / 3, v), p(u + 1 / 3, v + 1 / 6), p(u, v + 1 / 6), col, 15);
    }
  for (const v of [0, 1]) link(p(-1.095, v), p(1.095, v), 0.054, 0.054, plank, 3, 7);
  for (const s of [-1, 1]) link([0, h + 0.387, 0], [s * span, 0.118, 0], 0.023, 0.022, hemp, 15, 4);
}

function rigging(g, parts, levels, underground) {
  const large = new Map(),
    masts = new Set();
  for (const t of parts) {
    const { name, x, y, z } = t;
    if (name === 'mast') {
      masts.add(point(x, z));
      sail(g, x, y, z, t.id === 0x3e6c ? east : 0, 1.698, underground ? 2.67 : 4.418, t.color ?? 0xd3c5a6);
    } else if (name !== 'sail') large.set(point(x, z), t);
  }
  // Ship art also appears in dry docks outside a multi. Re-join
  // contiguous strips of one sail, keeping disconnected masts apart.
  for (const t of large.values()) {
    large.delete(point(t.x, t.z));
    const queue = [t];
    let left = t.x,
      right = t.x,
      top = t.z,
      bottom = t.z;
    for (const o of queue) {
      for (const [a, b] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const id = point(o.x + a, o.z + b);
        const other = large.get(id);
        if (!other || other.name !== t.name || other.y !== t.y) continue;
        queue.push(other);
        large.delete(id);
        left = Math.min(left, other.x);
        right = Math.max(right, other.x);
        top = Math.min(top, other.z);
        bottom = Math.max(bottom, other.z);
      }
    }
    const x = (left + right) / 2,
      z = (top + bottom) / 2;
    const y = levels.get(point(Math.round(x), Math.round(z))) ?? t.y;
    const span = Math.min(5, Math.max(1.16, (Math.max(right - left, bottom - top) + 1) / 2));
    sail(
      g,
      x,
      y,
      z,
      right - left > bottom - top ? 0 : east,
      span,
      Math.max(3.21, t.y - y + 0.25),
      t.color ?? 0xb8a789,
    );
  }
  for (const t of parts) {
    if (t.name !== 'sail') continue;
    let nearby = false;
    for (let a = -2; a <= 2 && !nearby; a++)
      for (let b = -2; b <= 2; b++) if (masts.has(point(t.x + a, t.z + b))) nearby = true;
    if (nearby) continue;
    masts.add(point(t.x, t.z));
    sail(g, t.x, t.y, t.z, 0, 1.337, 3.825, t.color ?? 0xc8bc9e);
  }
}

export function drawCrossings(g, entries, levels, underground) {
  const cables = [],
    sails = [];
  for (const t of entries) {
    const first = g.count;
    switch (crossing(t)) {
      case 'rack':
        rack(g, t);
        break;
      case 'ramp':
        ramp(g, t);
        break;
      case 'rope':
        cables.push(t);
        break;
      case 'rigging':
        sails.push(t);
        break;
      case 'hull':
        g.box(t.x, t.y, t.z, 0.998, (t.height || 3) / 7, 0.998, beam, 1, 3);
        break;
    }
    if (t.serial && first < g.count) g.mark(first, t.serial);
  }
  if (cables.length) ropes(g, cables);
  if (sails.length) rigging(g, sails, levels, underground);
}
