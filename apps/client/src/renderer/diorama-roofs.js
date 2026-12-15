const timber = 0x6f4930;
const wood = 3,
  roof = 6,
  thatch = 7;
const key = (x, z) => x + ',' + z;
const point = (x, y, z) => [x, y, z];

// Six 7x7 cottages share a straight ridge and constant pitch. The classic
// isometric layout omits the far corner. Fitting the two roof planes to
// the heights avoids a visible dip at each seam when viewed from below.
function cottageRoof(g, tiles, cells) {
  const patch = new Set();
  for (const t of tiles) {
    if (!t.cottage || patch.has(t)) continue;
    const { x, z } = t.cottage;
    const group = [];
    for (let i = -2; i <= 4; i++)
      for (let j = -2; j <= 4; j++) {
        const piece = cells.get(key(x + i, z + j))?.find((p) => p.cottage === t.cottage);
        if (piece) group.push(piece);
      }
    if (group.length !== 49) continue;
    const top = group.find((p) => p.x === x + 1).y;
    const slope = (top - group[0].y) / 3;
    if (slope <= 0 || group.some((p) => Math.abs(p.y - top + Math.abs(p.x - x - 1) * slope) > 0.01)) continue;
    for (const piece of group) patch.add(piece);
    const [c, m] = surface(t);
    const ridge = x + 0.5,
      peak = top + 0.21;
    const front = z + 4.04,
      back = z - 3.04;
    for (const s of [-1, 1]) {
      const edge = ridge + s * 3.53,
        base = peak - 3.53 * slope;
      const sheet = (inset, y, depth) => [ridge + s * inset, peak - slope * inset + y, depth];
      g.quad(sheet(0, 0, back), sheet(3.53, 0, back), sheet(3.53, 0, front), sheet(0, 0, front), c, 1, m);
      g.quad(
        sheet(0, -0.14, back),
        sheet(3.53, -0.14, back),
        sheet(3.53, -0.14, front),
        sheet(0, -0.14, front),
        timber,
        0.81,
        wood,
      );
      for (const depth of [front, back]) {
        g.quad(
          sheet(0, 0, depth),
          sheet(3.53, 0, depth),
          sheet(3.53, -0.17, depth),
          sheet(0, -0.17, depth),
          timber,
          1,
          wood,
        );
      }
      g.box(edge, base - 0.17, z + 0.5, 0.105, 0.17, front - back, timber, 0.89, wood);
    }
    g.box(ridge, peak - 0.08, z + 0.5, 0.18, 0.146, front - back + 0.05, timber, 1, wood);
  }
  return patch;
}

function surface(t) {
  if (/hay|thatch|frond/.test(t.name)) return [0xd4a758, thatch];
  if (/slate|shingle/.test(t.name)) return [0x51637a, roof];
  if (/wood|log|bark/.test(t.name)) return [0x905738, roof];
  return [0xa94e35, roof];
}

// A UO roof consists of pieces with individual elevations, including
// intersecting pitches and valleys. Join neighbouring eaves on their shared
// corners rather than treating a whole structure as one extrusion.
export function buildRoof(g, tiles) {
  const cells = new Map();
  for (const t of tiles) {
    const k = key(t.x, t.z);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(t);
  }
  function near(x, z, y, limit) {
    const candidates = cells.get(key(x, z));
    if (!candidates) return null;
    let best = null,
      delta = limit;
    for (const entry of candidates) {
      const diff = Math.abs(y - entry.y);
      if (diff < delta) {
        delta = diff;
        best = entry;
      }
    }
    return best;
  }
  function corner(x, z, y) {
    let sum = 0,
      count = 0;
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 2; j++) {
        const neighbour = near(x + i, z + j, y, 0.95);
        if (!neighbour) continue;
        sum += neighbour.y;
        count++;
      }
    return [x, (count ? sum / count : y) + 0.21, z];
  }
  function edge(a, b, colour, material) {
    const low = (p) => point(p[0], p[1] - 0.14, p[2]);
    g.quad(a, b, low(b), low(a), colour, 0.78, material);
  }
  const joined = cottageRoof(g, tiles, cells);
  for (const t of tiles) {
    if (joined.has(t)) continue;
    const { x, z, y } = t;
    const [c, m] = surface(t);
    const ring = [corner(x - 1, z - 1, y), corner(x - 1, z, y), corner(x, z, y), corner(x, z - 1, y)];
    const centre = point(x - 0.5, y + 0.21, z - 0.5);
    const neighbors = [
      near(x - 1, z, y, 0.95),
      near(x, z + 1, y, 0.95),
      near(x + 1, z, y, 0.95),
      near(x, z - 1, y, 0.95),
    ];
    const lower = ([x, y, z]) => [x, y - 0.14, z];
    for (let i = 0; i < 4; i++) {
      const a = ring[i],
        b = ring[(i + 1) % 4];
      g.face(a, b, centre, c, 0.98, m);
      g.face(lower(b), lower(a), lower(centre), timber, 0.76, wood);
      if (!neighbors[i]) edge(a, b, timber, wood);
    }
    if (neighbors[0]?.y < y && neighbors[2]?.y < y)
      g.box(x - 0.5, y + 0.14, z - 0.5, 0.19, 0.16, 1, timber, 1, wood);
    if (neighbors[1]?.y < y && neighbors[3]?.y < y)
      g.box(x - 0.5, y + 0.14, z - 0.5, 1, 0.16, 0.19, timber, 1, wood);
  }
  // Wall endpoints use half-tile coordinates. Sample at the corresponding
  // roof centre to finish the gable up to the underside of that panel.
  return (x, y, z) => {
    const t = near(Math.round(x + 0.5), Math.round(z + 0.5), y, 2.95);
    if (t && t.y >= y - 0.21) return t.y + 0.115;
    return null;
  };
}

export function buildShip(g, ship) {
  // Rotate along the designed hull instead of using the bounding rectangle
  // as a deck. Hidden fittings stay live entities in the client.
  const vertical = ship.d >= ship.w;
  const sign = (ship.id & 3) === 0 || (ship.id & 3) === 3 ? -1 : 1;
  const at = (u, v, w) =>
    vertical ? [ship.x + u, ship.y + v, ship.z + sign * w] : [ship.x + sign * w, ship.y + v, ship.z + u];
  const length = Math.max(ship.d, ship.w);
  const width = Math.min(ship.w, ship.d);
  const sections = new Map();
  const heights = [];
  for (const t of ship.tiles) {
    if (!/deck|ship|prow|hull/.test(t.name)) continue;
    if (/deck|hull|mainhu/.test(t.name) && t.height > 0) heights.push(t.y - ship.y + t.height / 7);
    const along = sign * (vertical ? t.z - ship.z : t.x - ship.x);
    const across = Math.abs(vertical ? t.x - ship.x : t.z - ship.z);
    const half = Math.min(width / 2, across + (/deck/.test(t.name) ? 0.5 : 0.2));
    sections.set(along, Math.max(sections.get(along) ?? 0, half));
  }
  const rows = [...sections.entries()].sort((a, b) => a[0] - b[0]);
  if (!rows.length) return;
  rows.unshift([rows[0][0] - 0.45, rows[0][1] * 0.8]);
  rows.push([rows.at(-1)[0] + 0.45, 0.025]);
  // Later hulls have a higher deck. Loose fittings on top are not the
  // deck itself, so take the typical hull elevation instead of the peak.
  heights.sort((a, b) => a - b);
  const deck = heights[Math.floor(heights.length / 2)] ?? 3 / 7;
  for (let i = 1; i < rows.length; i++) {
    const [a, u] = rows[i - 1],
      [b, v] = rows[i];
    g.quad(at(-u, deck, a), at(u, deck, a), at(v, deck, b), at(-v, deck, b), 0xc08756, 1, wood);
    for (const s of [-1, 1]) {
      g.quad(
        at(s * u, deck + 0.32, a),
        at(s * v, deck + 0.32, b),
        at(s * v * 0.6, -0.52, b),
        at(s * u * 0.6, -0.52, a),
        0x6e422b,
        1,
        wood,
      );
      g.quad(
        at(s * u, deck + 0.32, a),
        at(s * v, deck + 0.32, b),
        at(s * v, deck + 0.21, b),
        at(s * u, deck + 0.21, a),
        0xbf8c54,
        1,
        wood,
      );
      g.quad(
        at(s * u * 0.6, -0.52, a),
        at(s * v * 0.6, -0.52, b),
        at(0, -1, b),
        at(0, -1, a),
        0x4c3021,
        0.82,
        wood,
      );
    }
  }
  const [aft, w] = rows[0];
  g.quad(
    at(-w, deck + 0.32, aft),
    at(w, deck + 0.32, aft),
    at(w * 0.6, -0.5, aft),
    at(-w * 0.6, -0.5, aft),
    timber,
    0.9,
    wood,
  );
  if (ship.id >= 0x18 && length <= 7 && !ship.tiles.some((t) => /mast|sail/.test(t.name))) {
    for (const w of [-0.2, 0.2])
      g.box(
        ...at(0, deck + 0.21, w * length),
        vertical ? width * 0.72 : 0.38,
        0.11,
        vertical ? 0.38 : width * 0.72,
        timber,
        1,
        wood,
      );
    return;
  }
  const mast = Math.min(11, length * 0.61),
    h = mast + deck;
  const span = Math.max(1, width * 0.45);
  g.cone(...at(0, deck, 0), 0.14, 0.074, mast, timber, 8, 1, wood);
  for (const v of [0.33, 0.89])
    g.box(
      ...at(0, deck + mast * v, 0),
      vertical ? span * 2.15 : 0.11,
      0.11,
      vertical ? 0.11 : span * 2.15,
      timber,
      1,
      wood,
    );
  const cloth = (u, t) =>
    at(u * span, deck + mast * (0.33 + t * 0.56), 0.05 + 0.71 * Math.sin(t * Math.PI) * (1 - u * u * 0.36));
  for (let row = 0; row < 5; row++)
    for (let col = -3; col < 3; col++) {
      const u = col / 3,
        v = (col + 1) / 3,
        t = row / 5,
        r = (row + 1) / 5;
      g.quad(cloth(u, t), cloth(v, t), cloth(v, r), cloth(u, r), !col ? 0xb14242 : 0xf5dfb2, 1, 15);
    }
  g.face(at(0, h + 0.25, 0), at(0, h - 0.23, 0), at(0, h - 0.08, -1.34), 0xaf3439, 1, 15);
}
