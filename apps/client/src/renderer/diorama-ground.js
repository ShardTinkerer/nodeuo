// World-space samples keep grass, stone tones and shore edges stable when
// the streaming origin moves. A tile is one horizontal world unit.
export function noise(x, z) {
  let n = Math.imul(x + 7867, 1597334677) ^ Math.imul(z + 367, 3812015801);
  n = Math.imul(n ^ (n >>> 16), 2246822507);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}

function classify(t) {
  if (!t.known) return [0x588477, 0];
  if (t.flags & 0x80 || /water|river|sea/i.test(t.name)) return [0x348b98, 2];
  if (/snow|ice/i.test(t.name)) return [0xe3f0f3, 13];
  if (/sand/i.test(t.name)) return [0xd6ac6b, 14];
  if (/rock|stone|road|paver/i.test(t.name)) return [0x938472, 11];
  if (/dirt|soil|earth|furrow/i.test(t.name)) return [0x987351, 14];
  if (/swamp|marsh/i.test(t.name)) return [0x395c44, 14];
  return [0x868850, 12];
}
function surface(o) {
  const { id, name } = o;
  if ((id >= 0x17bd && id <= 0x17cc) || name === 'snow') return [0xe0edf4, 13];
  if (id === 0x1797 || /^water$/.test(name)) return [0x307e96, 2];
  if ((id >= 0x3209 && id <= 0x321f) || name === 'swamp') return [0x315e50, 2];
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
export function drawTerrain(g, model) {
  const { ground, half, ox, oz } = model,
    side = half * 2 + 2;
  const at = (x, z) => ground[(x + half) * side + (z + half)];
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
      const shade = 0.96 + 0.075 * n;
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
      if (m !== 12 || occupied.has(x * 128 + z) || !t.known || t.y !== r[1] || t.y !== u[1] || t.y !== q[1])
        continue;
      const clumps = 1 + Math.floor(n * 4);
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
    const lift = m === 13 ? 0.075 : m === 2 ? 0.045 : 0.118;
    const size = m === 11 ? 0.998 : 1;
    g.box(x, y - 0.04, z, size, lift + 0.04, size, col, tone, m);
  }
}
