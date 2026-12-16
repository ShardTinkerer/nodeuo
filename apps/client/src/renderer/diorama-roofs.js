import { eave, ridgeCaps } from './diorama-weathering.js';
import { stays } from './diorama-harbour.js';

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
      for (let j = 0; j < 7; j++)
        eave(g, [edge, base, back + j + (s > 0 ? 1 : 0)], [edge, base, back + j + (s > 0 ? 0 : 1)]);
    }
    g.box(ridge, peak - 0.08, z + 0.5, 0.18, 0.146, front - back + 0.05, timber, 1, wood);
    if (m === roof) ridgeCaps(g, [ridge, peak, front], [ridge, peak, back], c);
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
  const lower = ([x, y, z]) => [x, y - 0.14, z];
  function edge(a, b, detailed) {
    g.quad(a, b, lower(b), lower(a), timber, 0.78, wood);
    if (!detailed) return;
    // Narrow verge board following each sloped end of the roof. A
    // world-aligned offset keeps the mitres together at the corners.
    const dx = b[0] - a[0],
      dz = b[2] - a[2],
      d = 0.063 / Math.hypot(dx, dz);
    const board = (p, v) => point(p[0] - dz * d, p[1] + v, p[2] + dx * d);
    g.quad(a, b, board(b, 0.012), board(a, 0.012), timber, 0.92, wood);
    g.quad(board(a, 0.012), board(b, 0.012), board(b, -0.192), board(a, -0.192), timber, 0.87, wood);
    g.quad(lower(a), lower(b), board(b, -0.192), board(a, -0.192), timber, 0.62, wood);
    eave(g, a, b);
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
    const detailed = x * x + z * z < 400;
    const ridgeX = neighbors[0]?.y < y && neighbors[2]?.y < y;
    const ridgeZ = neighbors[1]?.y < y && neighbors[3]?.y < y;
    // A ridge tile extends its peak to both edges of the tile. Four
    // triangles sharing just its centre would leave a hole beneath
    // the cap at the eave and a dip at every seam down the ridge.
    if (ridgeX !== ridgeZ) {
      const axis = ridgeX ? 0 : 1;
      const a = ring[axis],
        b = ring[(axis + 1) % 4],
        q = ring[(axis + 2) % 4],
        e = ring[(axis + 3) % 4];
      const mid = (p, r) => point((p[0] + r[0]) * 0.5, y + 0.21, (p[2] + r[2]) * 0.5);
      const front = mid(b, q),
        back = mid(e, a);
      for (const [u, v, w, r] of [
        [a, b, front, back],
        [back, front, q, e],
      ]) {
        g.quad(u, v, w, r, c, 0.98, m);
        g.quad(lower(r), lower(w), lower(v), lower(u), timber, 0.76, wood);
      }
      if (!neighbors[(axis + 1) % 4]) {
        edge(b, front, detailed);
        edge(front, q, detailed);
      }
      if (!neighbors[(axis + 3) % 4]) {
        edge(e, back, detailed);
        edge(back, a, detailed);
      }
      g.box(x - 0.5, y + 0.13, z - 0.5, ridgeX ? 0.19 : 1, 0.16, ridgeX ? 1 : 0.19, timber, 1, wood);
      if (m === roof) ridgeCaps(g, front, back, c);
      continue;
    }
    for (let i = 0; i < 4; i++) {
      const a = ring[i],
        b = ring[(i + 1) % 4];
      g.face(a, b, centre, c, 0.98, m);
      g.face(lower(b), lower(a), lower(centre), timber, 0.76, wood);
      if (!neighbors[i]) edge(a, b, detailed);
    }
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
  // The aft coaming caps the full-width transom, including its return
  // over the gunwales. Keep all other fittings clear of the walk plane.
  const rail = Math.max(1.07, 2 * w + 0.09);
  g.box(
    ...at(0, deck + 0.292, aft),
    vertical ? rail : 0.123,
    0.083,
    vertical ? 0.123 : rail,
    0xb67e43,
    1,
    wood,
  );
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
  const span = Math.max(1.11, width * 0.527);
  g.cone(...at(0, deck, 0), 0.14, 0.074, mast, timber, 8, 1, wood);
  stays(g, at, deck, h, span, aft, w, rows.at(-1)[0]);
  const cloth = (u, t) => {
    const bow = Math.sin(t * Math.PI);
    const p = at(
      u * span,
      deck + mast * (0.33 + t * 0.56),
      u * span * 0.42 + 0.02 + 0.76 * bow * (1 - u * u * 0.36) + 0.049 * bow * Math.sin(19 * u),
    );
    p[3] = u;
    p[4] = t;
    return p;
  };
  for (let row = 0; row < 5; row++)
    for (let col = -3; col < 3; col++) {
      const u = col / 3,
        v = (col + 1) / 3,
        t = row / 5,
        r = (row + 1) / 5;
      g.quad(
        cloth(u, t),
        cloth(v, t),
        cloth(v, r),
        cloth(u, r),
        col === 0 || col === -1 ? 0x973734 : 0xf5dfb2,
        1,
        46,
      );
    }
  const tail = at(0, h - 0.08, -1.34);
  tail[7] = 22;
  g.face(at(0, h + 0.25, 0), at(0, h - 0.23, 0), tail, 0xaf3439, 1, 15);
}
