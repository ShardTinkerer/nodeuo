import { rig, tint } from './diorama-craft.js';
import { wheel } from './diorama-trades.js';
import { anchor } from './diorama-docks.js';
import { mechanical, drawMechanism } from './diorama-mechanisms.js';

const iron = 0x393e3d,
  steel = 0x5b615f,
  brass = 0xc29755,
  oak = 0x77482d,
  plank = 0x95623c,
  hemp = 0xb08b52;
const east = Math.PI / 2,
  tau = Math.PI * 2;
const ruins = /^(?:ruined wall|stone ruins?|ruin east|ruin south|gate ruin |greece gate ruin|arch ruin)/;
const carts = /^(?:mini wagon|wagon|large cart|cart$|wheel barrel|handcart)/;
const posts =
  /^(?:sentry post|guard post|hitching post|post$|ornate post|ornate half post|short ornate post|simple (?:half |short )?post)/;
const harbour =
  /^(?:dock pole|mooring block|bollard|buoy|seamarket buoy|lobsterbuoy|fishing net$|stockless_anchor_(?:eas|sou))/;

export function exterior(name, id) {
  if (mechanical(name, id)) return 'mechanism';
  if (ruins.test(name)) return 'ruin';
  if (carts.test(name)) return 'cart';
  if (posts.test(name)) return 'post';
  if (harbour.test(name)) return 'harbour';
}

// Rubble and high wall fragments use the same material but very different
// silhouettes. Keep individual breaches passable; never span missing art.
function ruin(g, o, near, seed, axis) {
  const { name, id, x, y, z } = o;
  const h = (o.height || 3) / 7;
  const col = o.color ?? (id >= 0x4600 ? 0xb3a492 : 0x958f83);
  const scatter = /stone ruins?/.test(name) && h < 1.6;
  if (scatter) {
    const { taper } = rig(g, x, y, z, seed);
    const n = near ? 5 : 2;
    for (let i = 0; i < n; i++) {
      const u = Math.cos(i * 2.7) * 0.29,
        v = Math.sin(i * 2.7) * 0.285;
      const r = i === 0 ? 0.332 : i === 1 ? 0.239 : 0.138;
      taper(
        i ? u : 0,
        -0.013,
        i ? v : 0,
        r,
        r * 0.767,
        r * 0.76,
        r * 0.614,
        i ? h * (0.66 - 0.077 * i) : h,
        tint(col, 0.72 + 0.091 * i),
        4,
        5,
        (0.066 * i) / 5,
        0.065,
      );
    }
    return;
  }
  const along =
    id === 0x478a || id === 0x281 || /south/.test(name)
      ? true
      : id === 0x4781 || id === 0x282 || /east/.test(name)
        ? false
        : axis === 'x';
  const pillar = id === 0x4788 || id === 0x4780 || id === 0x4789 || axis === 'post';
  const { block, taper, tri } = rig(
    g,
    x + (along && !pillar ? 0 : 0.5),
    y,
    z + (!along && !pillar ? 0 : 0.5),
    along ? 0 : east,
  );
  const w = pillar ? 0.54 : 1,
    d = pillar ? 0.54 : 0.346;
  const lower = h * (h > 2 ? 0.682 : 0.448);
  block(0, -0.028, 0, w, lower + 0.028, d, col, 4);
  const n = near ? 3 : 2;
  for (let i = 0; i < n; i++) {
    const u = ((i + 0.5 - n / 2) * w) / n;
    const rise = (h - lower) * (0.47 + 0.53 * Math.cos(seed * 13 + i * 1.193) ** 2);
    taper(
      u,
      lower - 0.002,
      0,
      (0.499 * w) / n,
      d / 2,
      (0.424 * w) / n,
      d * 0.462,
      rise,
      tint(col, 0.87 + 0.092 * (i % 2)),
      4,
      4,
    );
    if (!near) continue;
    const side = i % 2 ? 1 : -1;
    const tip = lower + rise;
    tri(
      [u - 0.13 * w, tip - 0.01, side * d * 0.476],
      [u, tip - 0.009, side * d * 0.476],
      [u + 0.071, tip - 0.319, side * d * 0.543],
      0x526040,
      10,
    );
    if (i === 1 && !pillar) taper(u, 0.012, side * 0.318, 0.104, 0.121, 0.094, 0.088, 0.149, col, 4, 5);
  }
  if (h > 1.3) block(0, 0.01, 0, w + 0.011, 0.16, d + 0.096, tint(col, 0.82), 4);
}

function cart(g, o, near) {
  const n = o.name;
  const two = /^wagon|^mini wagon/.test(n);
  const broken = /des |dam /.test(n);
  const tiny = n.startsWith('mini');
  // Local +X is the drawbar. Keep the two open ends of a covered
  // wagon aligned with the actual facing rather than the camera.
  const yaw = /east|e\/w/.test(n) ? 0 : /north/.test(n) ? east : /west/.test(n) ? Math.PI : -east;
  const r = rig(g, o.x, o.y, o.z, yaw, tiny ? 0.21 : two ? 1 : n.startsWith('large') ? 0.88 : 0.535);
  const { block, link, quad, taper } = r;
  const len = two ? 2.16 : 1.55;
  const wood = o.color ?? plank;
  for (const x of two ? [-0.746, 0.749] : [0]) {
    block(x, 0.424, 0, 0.125, 0.11, 1.66, iron, 16);
    for (const s of [-1, 1]) wheel(r, x, 0.461, 0.77 * s, 0.455, near && !tiny);
  }
  block(0, 0.516, 0, len, 0.127, 1.271, oak, 3);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      if (broken && s < 0 && i === 2) continue;
      block(0, 0.642 + i * 0.163, s * 0.596, len, 0.148, 0.092, tint(wood, 1 - 0.045 * i), 3);
      block((len / 2 - 0.048) * s, 0.649 + i * 0.163, 0, 0.092, 0.146, 1.111, wood, 3);
      if (near) {
        const x = (i - 1) * (len * 0.5 - 0.084);
        block(x, 0.537, s * 0.662, 0.083, 0.651, 0.044, iron, 16);
        block(x, 1.043, s * 0.698, 0.041, 0.045, 0.036, brass, 16);
      }
    }
    const a = two ? 0.32 : 0.491;
    link([len * 0.334, 0.551, s * a], [len * 0.5 + 1.063, 0.427, s * a], 0.076, 0.046, oak, 3, 4);
  }
  if (two) {
    block(len * 0.5 + 0.887, 0.388, 0, 0.103, 0.117, 1.402, oak, 3);
    const count = near ? 12 : 7;
    const p = (x, i, f = 1) => [
      x,
      1.106 + Math.sin((Math.PI * i) / count) * 0.859 * f,
      Math.cos((Math.PI * i) / count) * 0.676 * f,
    ];
    for (let i = 0; i < count; i++) {
      if (!broken || i < count * 0.27 || i > count * 0.72)
        quad(p(-1.074, i), p(1.074, i), p(1.074, i + 1), p(-1.074, i + 1), 0xc7b392, 15);
      for (const x of [-1.079, 0, 1.079]) link(p(x, i, 1.014), p(x, i + 1, 1.014), 0.027, 0.027, oak, 3, 4);
    }
  } else {
    for (const s of [-1, 1])
      link([0.553, 0.652, s * 0.506], [0.705, 0.026, s * 0.506], 0.068, 0.064, oak, 3, 4);
    if (near)
      for (const x of [-0.322, 0.245]) {
        taper(x, 0.621, 0, 0.209, 0.266, 0.271, 0.304, 0.554, hemp, 15, 7);
        taper(x, 1.175, 0, 0.271, 0.304, 0.061, 0.064, 0.125, hemp, 15, 7);
      }
  }
}

function post(g, o, near) {
  const hitch = o.name === 'hitching post';
  const guard = /^(?:sentry|guard)/.test(o.name) || o.id === 0x1296;
  const { taper, block, link, quad, tri } = rig(
    g,
    o.x,
    o.y,
    o.z,
    o.id === 0x14e7 || /east/.test(o.name) ? east : 0,
  );
  const h = hitch ? 1.043 : (o.height || 15) / 7;
  const c = o.color ?? oak;
  taper(0, 0, 0, 0.122, 0.122, 0.115, 0.115, h, c, 3, guard ? 8 : 4);
  block(0, 0.015, 0, 0.335, 0.167, 0.335, steel, 4);
  block(0, h - 0.106, 0, 0.292, 0.092, 0.292, iron, 16);
  if (!near) return;
  if (hitch) {
    block(0, 0.857, 0, 0.949, 0.128, 0.126, c, 3);
    for (const s of [-1, 1]) {
      block(0.423 * s, 0.829, 0, 0.057, 0.179, 0.172, iron, 16);
      const p = (i) => [
        s * 0.314 + Math.sin((tau * i) / 9) * 0.082,
        0.771 + Math.cos((tau * i) / 9) * 0.089,
        0.084,
      ];
      for (let i = 0; i < 9; i++) link(p(i), p(i + 1), 0.018, 0.018, brass, 16, 4);
    }
  } else if (guard) {
    taper(0, h - 0.017, 0, 0.171, 0.171, 0, 0, 0.224, brass, 16, 6);
    // Painted and riveted heraldic marker under the cap.
    for (const sign of [-1, 1]) {
      const z = sign * 0.128;
      for (const s of [-1, 1]) {
        const u = 0.246 * s,
          v = 0.038 * s;
        quad(
          [0, h - 0.284, z * 1.27],
          [u, h - 0.284, z],
          [u * 0.76, h - 0.719, z],
          [0, h - 0.903, z * 1.27],
          s > 0 ? 0x25445b : 0x882e26,
          15,
        );
        tri([v, h - 0.412, z * 1.316], [0, h - 0.787, z * 1.31], [u * 0.5, h - 0.503, z * 1.245], brass, 16);
      }
    }
  }
}

function harbourProp(g, o, near) {
  const { id, x, y, z, name } = o;
  const r = rig(g, x, y, z, /east/.test(name) ? east : 0);
  const { taper, block, link } = r;
  if (name.startsWith('stockless_anchor')) anchor(g, o);
  else if (name === 'fishing net') {
    const n = near ? 6 : 3;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n - 0.5;
      for (const sign of [-1, 1]) {
        const p = sign > 0 ? [u, 0.023, -0.503] : [-0.503, 0.028, u];
        const q = sign > 0 ? [u, 0.023, 0.503] : [0.503, 0.028, u];
        link(p, q, 0.009, 0.009, hemp, 15, 3);
      }
    }
    if (near && (id === 0xdd2 || id === 0xdd1 || id === 0xdd4 || id === 0xdd5))
      taper(0, 0.03, 0, 0.111, 0.111, 0.071, 0.071, 0.154, 0xaa6540, 3, 7);
  } else if (name.includes('buoy')) {
    taper(0, -0.169, 0, 0.283, 0.283, 0.428, 0.428, 0.428, iron, 16, 8);
    taper(0, 0.259, 0, 0.428, 0.428, 0.25, 0.25, 0.245, 0xb33526, 16, 8);
    taper(0, 0.501, 0, 0.091, 0.091, 0.061, 0.061, 0.894, iron, 16, 6);
    block(0, 1.142, 0, 0.452, 0.154, 0.059, 0xd66a33, 3);
    taper(0, 1.364, 0, 0.119, 0.119, 0.129, 0.129, 0.126, brass, 16, 6);
  } else {
    const pole = name === 'dock pole';
    const h = pole ? 0.56 : 0.421;
    taper(
      0,
      pole ? -1.31 : 0,
      0,
      0.157,
      0.157,
      0.128,
      0.128,
      pole ? h + 1.31 : h,
      pole ? oak : iron,
      pole ? 3 : 16,
      8,
    );
    taper(0, h - 0.045, 0, 0.204, 0.204, 0.184, 0.184, 0.069, iron, 16, 8);
    if (!pole) block(0, 0.033, 0, 0.486, 0.071, 0.47, steel, 16);
    if (near)
      for (let i = 0; i < 3; i++)
        taper(0, h - 0.237 + 0.047 * i, 0, 0.157, 0.157, 0.153, 0.153, 0.044, hemp, 15, 9);
  }
}

export function drawExterior(g, entries, model, axis) {
  const cartKey = (t, x = t.x, z = t.z) => [x, z, Math.round(t.y * 7), t.name].join(',');
  const carts = new Map();
  const mechanisms = new Set();
  for (const { part, t } of entries) if (part === 'cart') carts.set(cartKey(t), t);
  for (const { t, part } of entries) {
    if (g.full) break;
    const { x, z } = t;
    const near = x * x + z * z < 144 && g.count < 172000;
    const seed = ((x + (model.ox ?? 0)) * 71 + (z + (model.oz ?? 0)) * 29) * 0.671;
    const start = g.count;
    if (part === 'ruin') ruin(g, t, near, seed, axis(t));
    else if (part === 'mechanism') drawMechanism(g, t, near, mechanisms);
    else if (part === 'post') post(g, t, near);
    else if (part === 'cart') {
      // Join contiguous art slices, but never swallow another cart
      // with the same graphic or a different elevation.
      if (!carts.delete(cartKey(t))) continue;
      const seen = new Set([t.id]),
        group = [t];
      let left = x,
        right = x,
        top = z,
        bottom = z;
      if (/^wagon |^large cart /.test(t.name))
        for (const current of group) {
          for (const [a, b] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ]) {
            const key = cartKey(t, current.x + a, current.z + b);
            const tile = carts.get(key);
            if (!tile || seen.has(tile.id)) continue;
            group.push(tile);
            seen.add(tile.id);
            carts.delete(key);
            left = Math.min(left, tile.x);
            right = Math.max(right, tile.x);
            top = Math.min(top, tile.z);
            bottom = Math.max(bottom, tile.z);
          }
        }
      cart(g, { ...t, x: (left + right) / 2, z: (top + bottom) / 2 }, near);
      const owner = group.find((o) => o.serial);
      if (owner) g.mark(start, owner.serial);
      continue;
    } else harbourProp(g, t, near);
    if (t.serial) g.mark(start, t.serial);
  }
}
