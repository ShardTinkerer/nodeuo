import { caveMouth, vault } from './diorama-caverns.js';
import { drawRapids } from './diorama-rapids.js';

// World-space samples keep grass, stone tones and shore edges stable when
// the streaming origin moves. A tile is one horizontal world unit.
export function noise(x, z) {
  let n = Math.imul(x + 7867, 1597334677) ^ Math.imul(z + 367, 3812015801);
  n = Math.imul(n ^ (n >>> 16), 2246822507);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}

export function classify(t) {
  if (!t.known) return [0x588477, 0];
  if (/swamp|marsh|bog/i.test(t.name)) return [0x526540, 23];
  if (t.flags & 0x80 || /water|river|sea/i.test(t.name)) return [0x23626b, 2];
  if (/cave|rock|cliff|mountain/i.test(t.name) || t.id === 0x244 || t.id === 0x1db) return [0x948978, 21];
  if (t.id === 0x64 || /nodraw|void|noname/i.test(t.name)) return [0x5e5240, 14];
  if (/wooden floor|plank/.test(t.name)) return [0x936138, 3];
  if (/brick/.test(t.name)) return [0x87523b, 8];
  if (/snow|ice/i.test(t.name)) return [0xe3f0f3, 13];
  if (/sand|beach/i.test(t.name)) return [0xd6ac6b, 22];
  if (/stone|road|paver|path|tile/i.test(t.name)) return [0x998e7c, 11];
  if (/dirt|soil|earth|furrow/i.test(t.name)) return [0x987351, 14];
  if (/forest|jungle/.test(t.name)) return [0x5e7134, 12];
  return [0x809144, 12];
}
function surface(o) {
  const { id, name } = o;
  if (name === 'lava') return [0xff7025, 32];
  if (name === 'acid') return [0xb2d030, 33];
  if (name === 'cave floor') return [0x807566, 21];
  if (name === 'wooden logs' || name === 'platform') return [0x8e613b, 3];
  if (name === 'blue tiles' || name === 'red tiles') return [name === 'blue tiles' ? 0x557090 : 0x9e593e, 11];
  if (
    /^(?:grey slate tile|(?:simple )?floor tile|ruin floor\d+|virtue floor.*|stone step|bricks)$/.test(name)
  )
    return [0xa59a84, 11];
  if (name?.startsWith('floor gold')) return [0xd6ac60, 11];
  if ((id >= 0x17bd && id <= 0x17cc) || name === 'snow') return [0xe0edf4, 13];
  if (id === 0x1797 || /^water$/.test(name)) return [0x23626b, 2];
  if ((id >= 0x3209 && id <= 0x321f) || name === 'swamp') return [0x315e50, 23];
  if ((id >= 0x500 && id <= 0x503) || /sandstone (floor|paver)/.test(name)) return [0xd5a66f, 11];
  if (id >= 0x515 && id <= 0x518) return [0x665c5b, 11];
  if (
    /flagstone|paver|cobblestone|stone floor|stone tile|marble floor/.test(name) ||
    (id >= 0x4fc && id <= 0x52c)
  )
    return [0xc1b39b, 11];
  if (/boards|wooden floor|plank/.test(name)) return [0x9c6d44, 3];
  return null;
}
// One static field for the dark soil at the foot of obstacles, even on
// overcast nights. Stored in a single 64 KiB channel in the terrain worker.
export function contactField(model) {
  const mask = new Uint8Array(256 * 256);
  const shade = contactPainter(mask);
  for (const h of model.houses)
    if (!h.boat) shade(h.x, h.z, 1.4, 166, Math.max(0, h.w * 0.5 - 0.3), Math.max(0, h.d * 0.5 - 0.3));
  for (const o of model.objects) {
    if (o.height < 2 || o.y > 1.3 || surface(o)) continue;
    const tree = /tree|oak|pine|willow|trunk/.test(o.name);
    if (tree) shade(o.x, o.z, 2.1, 100);
    shade(o.x, o.z, tree ? 1 : 0.66, 182);
  }
  return mask;
}
export function contactPainter(mask) {
  function shade(x, z, radius, amount, width = 0, depth = 0) {
    const scale = 256 / 42;
    const u = 127.5 + x * scale,
      v = 127.5 + z * scale,
      r = radius * scale,
      w = width * scale,
      d = depth * scale;
    const left = Math.max(0, Math.floor(u - w - r)),
      right = Math.min(255, Math.ceil(u + w + r));
    const top = Math.max(0, Math.floor(v - d - r)),
      bottom = Math.min(255, Math.ceil(v + d + r));
    for (let j = top; j <= bottom; j++) {
      const dy = Math.max(0, Math.abs(j - v) - d);
      for (let i = left; i <= right; i++) {
        const dx = Math.max(0, Math.abs(i - u) - w),
          f = 1 - (dx * dx + dy * dy) / (r * r);
        if (f > 0) mask[j * 256 + i] = Math.max(mask[j * 256 + i], amount * f * f);
      }
    }
  }
  return shade;
}
// One texel per UO cell. R = terrain kind, G = depth, B = roof, A = deck.
// Shared by shoreline shading, under-pier shadows and rain.
export function terrainField(model) {
  const field = new Uint8Array(64 * 64 * 4);
  const offset = (x, z) => ((z + 32) * 64 + x + 32) * 4;
  for (const t of model.ground) {
    const k = offset(t.x, t.z);
    field[k] = classify(t)[1];
    if (field[k] === 2) field[k + 1] = 205;
  }
  function add(o) {
    const { x, z, y } = o;
    if (Math.abs(x) > 31 || Math.abs(z) > 31) return;
    const k = offset(x, z);
    if (o.name === 'water') {
      const t = model.ground[(x + model.half) * (2 * model.half + 2) + z + model.half];
      field[k] = 2;
      field[k + 1] = Math.min(255, Math.max(field[k + 1], Math.max(0, y - (t?.y ?? y)) * 143));
    }
    if (/roof|shingles|thatch/.test(o.name) || o.flags & 0x10000000) field[k + 2] = 255;
    if (/wooden (boards|plank)|wooden floor/.test(o.name)) field[k + 3] = 255;
  }
  for (const o of model.objects) add(o);
  for (const house of model.houses) for (const o of house.tiles ?? []) add(o);
  return field;
}

function outcrop(g, x, y, z, n, scale) {
  const lean = (n - 0.5) * scale * 0.4;
  const ring = (i, h) => {
    const a = (i * Math.PI) / 3 + n;
    const r = (0.57 + 0.32 * Math.sin(i * 3 + n * 5)) * scale * (h ? 0.71 : 1);
    return [
      x + r * Math.cos(a) + lean * h,
      y + (h ? 0.55 + 0.26 * Math.cos(i + n) : -0.44) * scale,
      z + r * Math.sin(a),
    ];
  };
  let a = ring(0, 0),
    b = ring(0, 1);
  for (let i = 1; i <= 6; i++) {
    const c = ring(i % 6, 0),
      d = ring(i % 6, 1);
    g.quad(a, c, d, b, 0x897d6a, 0.94, 21);
    g.face(b, d, [x + lean, y + 0.85 * scale, z], 0x978c78, 0.95, 21);
    a = c;
    b = d;
  }
}
export function drawTerrain(g, model) {
  const { ground, half, ox, oz } = model,
    side = half * 2 + 2;
  const at = (x, z) =>
    x < -half || z < -half || x > half + 1 || z > half + 1 ? null : ground[(x + half) * side + (z + half)];
  const below = Math.min(...ground.map((t) => t.y)) - 1.55;
  const occupied = new Set();
  for (const o of model.objects) occupied.add(o.x * 128 + o.z);
  for (const h of model.houses) {
    const w = Math.min(h.w / 2 + 0.5, 16),
      d = Math.min(h.d / 2 + 0.5, 16);
    for (let x = Math.ceil(h.x - w); x <= h.x + w; x++)
      for (let z = Math.ceil(h.z - d); z <= h.z + d; z++) occupied.add(x * 128 + z);
    if (!h.boat && (Math.abs(h.x) + w > half + 0.6 || Math.abs(h.z) + d > half + 0.6)) {
      g.box(
        h.x,
        below,
        h.z + 0.35,
        h.w + 0.22,
        Math.max(0.1, h.y - below - 0.025),
        h.d + 1.05,
        0x765c46,
        1,
        4,
      );
    }
  }
  vault(g, model, at, noise);
  let missing = 0;
  for (let x = -half; x <= half; x++)
    for (let z = -half; z <= half; z++) {
      const t = at(x, z),
        a = x - 0.5,
        b = z - 0.5;
      if (!t.known) missing++;
      const p = [a, t.y, b],
        q = [a + 1, at(x + 1, z).y, b],
        r = [a + 1, at(x + 1, z + 1).y, b + 1],
        u = [a, at(x, z + 1).y, b + 1];
      const n = noise(x + ox, z + oz),
        [col, m] = classify(t);
      if (t.id === 0x1db && caveMouth(g, t, [p, q, r, u], at, noise, outcrop, ox, oz)) continue;
      const shade = m === 2 ? 1 : 0.97 + 0.055 * n;
      if (m === 2) for (const v of [p, q, r, u]) v[1] = t.y + 0.012;
      if (Math.abs(p[1] - r[1]) <= Math.abs(q[1] - u[1])) g.quad(p, q, r, u, col, shade, m);
      else g.quad(q, r, u, p, col, shade, m);
      function edge(a, b) {
        const down = (v, h) => [v[0], h, v[2]];
        g.quad(a, b, down(b, below + 0.48), down(a, below + 0.48), m === 2 ? 0x19485d : 0x705646, shade, 14);
        g.quad(down(a, below + 0.48), down(b, below + 0.48), down(b, below), down(a, below), 0x433949);
      }
      if (x === -half) edge(u, p);
      if (x === half) edge(q, r);
      if (z === -half) edge(p, q);
      if (z === half) edge(r, u);
      if (!occupied.has(x * 128 + z) && Math.abs(x) + Math.abs(z) < 24) {
        const slope = Math.max(t.y, q[1], r[1], u[1]) - Math.min(t.y, q[1], r[1], u[1]);
        const h = (t.y + q[1] + r[1] + u[1]) * 0.25;
        if (m === 21 && ((slope > 0.65 && n > 0.44) || n > 0.91))
          outcrop(g, x, h, z, n, slope > 0.65 ? 0.29 + n * 0.59 : 0.11);
        if ((m === 14 || m === 22 || m === 12) && n > 0.93 && slope < 0.12)
          outcrop(g, x, h, z, n, 0.05 + n * 0.05);
        if (m === 23 && n > 0.41)
          for (let k = 0; k < 6; k++) {
            const dx = x + noise(x + ox + k, oz + z) * 0.4;
            g.face(
              [dx - 0.035, h, z],
              [dx + 0.035, h, z],
              [dx + 0.14, h + 0.27 + 0.37 * n, z + 0.29 - k * 0.11],
              0x96a053,
              0.85,
              10,
            );
          }
      }
      if (m !== 12 || occupied.has(x * 128 + z) || !t.known || t.y !== r[1] || t.y !== u[1] || t.y !== q[1])
        continue;
      const distance2 = x * x + z * z;
      const clumps = distance2 > 324 ? 0 : distance2 > 144 ? 1 : 1 + Math.floor(n * 4);
      for (let k = 0; k < clumps; k++) {
        const dx = x + noise((x + ox) * 7 + k, z + oz) - 0.5,
          dz = z + noise((z + oz) * 7 + k, x + ox) - 0.5;
        const h = 0.085 + noise((z + oz) * 3 + k, x + ox) * 0.16;
        for (let i = 0; i < 4; i++) {
          const angle = i * 2.35 + Math.PI * n,
            s = Math.sin(angle),
            c = Math.cos(angle);
          const wx = dx + s * 0.055,
            wz = dz + c * 0.055;
          g.face(
            [wx - 0.025 * c, t.y, wz + 0.025 * s],
            [wx + 0.025 * c, t.y, wz - 0.025 * s],
            [wx + 0.11 * s, t.y + h * (1 - i * 0.1), wz + 0.11 * c],
            [0x8e903d, 0xb7a765, 0x827c38, 0x757a32][i],
            0.94,
            10,
          );
        }
        if (n > 0.93 && k === 1)
          g.cone(dx, t.y + h * 0.72, dz, 0.026, 0.072, 0.062, n > 0.96 ? 0xffc552 : 0xfff0cc, 5, 1.15, 10);
      }
    }
  return missing;
}
export function drawPaths(g, model, handled) {
  drawRapids(g, model, handled);
  const painted = new Set();
  for (const o of model.objects) {
    if (handled.has(o)) continue;
    const tile = surface(o);
    if (!tile) continue;
    const { x, y, z } = o;
    const k = [x, y, z].join('/');
    handled.add(o);
    if (painted.has(k)) continue;
    painted.add(k);
    const [col, m] = tile;
    const tone = 0.95 + 0.085 * noise(x + model.ox, z + model.oz);
    if (m === 2 || m === 23) {
      const h = y + (m === 23 ? 0.033 : 0.012);
      if (m === 23 && noise(x + model.ox, z + model.oz) > 0.6) {
        for (let i = 0; i < 7; i++) {
          const u = x + noise(model.ox + x + i, z + model.oz) * 0.64 - 0.32;
          const d = z + noise(model.oz + z + i, x + model.ox) * 0.57 - 0.29;
          g.face(
            [u - 0.03, h, d],
            [u + 0.03, h, d],
            [u + 0.016 * i, h + 0.34 + 0.084 * (i % 3), d + 0.09],
            i % 2 ? 0x777e34 : 0x9a8b48,
            1,
            10,
          );
        }
      }
      g.quad(
        [x - 0.5, h, z - 0.5],
        [x + 0.5, h, z - 0.5],
        [x + 0.5, h, z + 0.5],
        [x - 0.5, h, z + 0.5],
        col,
        1,
        m,
      );
      continue;
    }
    const lift =
      m === 13 ? 0.075 : m === 32 || m === 33 ? 0.074 : o.name === 'platform' ? (o.height || 1) / 7 : 0.118;
    const size = m === 11 ? 0.998 : 1;
    g.box(x, y - 0.04, z, size, lift + 0.04, size, col, tone, m);
  }
}
