import { FLAG_BRIDGE, FLAG_ROOF, FLAG_SURFACE, FLAG_WET } from '../shared/tiledata-flags.js';
import { LAND_MESH_SUBDIVISIONS, shorelineMesh } from './water-shoreline.js';

export const LAVA_BACK_TILES = [[0, 0], [-1, 0], [0, -1]];
export const isLavaOverlay = id => id >= 0x32a2 && id <= 0x32b1;
export const isLavaBody = id => (id >= 0x12ee && id <= 0x131c && (id - 0x12ee) % 6 < 5)
  || (id >= 0x131e && id <= 0x134d);
// Dry sides in -X, +X, -Y, +Y order, confirmed by installed same-Z lava
// neighbors. Full-height cascades and free-floating effects use their own art.
export const LAVA_RIM_DRY_SIDES = new Map([
  [0x3286, [2, 3]], [0x3288, [0, 2]], [0x3289, [1, 3]], [0x328a, [1, 2]],
  [0x328b, [0, 3]], [0x328c, [2, 3]], [0x328d, [2, 3]], [0x328e, [2, 3]], [0x328f, [2, 3]],
  [0x3290, [0, 1]], [0x3291, [0, 1]], [0x3292, [0, 1]], [0x3293, [0, 1]],
  [0x3294, [1, 3]], [0x3295, [0, 2]], [0x329a, [1, 2]], [0x329b, [0, 3]],
  [0x329e, [1, 2]], [0x32a1, [1, 3]],
  [0x354d, [1]], [0x354e, [1]], [0x354f, [2]], [0x3550, [2]],
  [0x3551, [3]], [0x3552, [3]], [0x3553, [0]], [0x3554, [0]],
  [0x3555, [1, 2]], [0x3556, [0, 2]], [0x3557, [1, 3]], [0x3558, [0, 3]],
  [0x3559, [1, 2]], [0x355c, [0, 2]], [0x355e, [0, 2]], [0x3560, [1, 3]],
]);
export const isOriginalsLavaPlane = id => isLavaOverlay(id) || isLavaBody(id) || LAVA_RIM_DRY_SIDES.has(id);
const emptyTerrain = /void|no\s*draw|terrainfallback|water|lava|acid/i;
const pavedLand = /brick|floor|planks|flagstone|tile|cobble|marble|paver|path/i;
const deckTile = /^(?:wood floor|wooden (?:floor|logs|planks?|bridge)|(?:stone|sandstone|decorative) pavers?(?: dark)?|cobblestones|flagstones?|marble floor|sandstone floor|stone step)$/i;
const solidCaveFloor = id => (id >= 0x53b && id <= 0x546) || [0x54c, 0x54e, 0x551].includes(id);
const raisedPlatform = new Set([0x7bd, 0x7be, 0x7c0, 0x7c1, 0x7c2, 0x7c4, 0x7c5, 0x7c6]);
const eodonDeck = new Set([0x432c, 0x432d, 0x432f, 0x4331, 0x4333, 0x4334, 0x4335, 0x4339,
  0x4f74, 0x4f76, 0x4f77, 0x4f78, 0x4f79]);
const tileKey = (x, y) => (y << 16) | x;

export function lavaGround(landAt, roleAt, hasTexmap, x, y, lavaZ) {
  const first = landAt(x, y);
  if (!first || first.id <= 2 || [0x01ae, 0x01db, 0x0244].includes(first.id)) return null;
  const role = roleAt(first.id), name = role?.name ?? '';
  if ((role?.flags & FLAG_WET) || emptyTerrain.test(name)) return null;
  const heights = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([dx, dy]) => (landAt(x + dx, y + dy)?.z ?? first.z) - lavaZ);
  const threshold = pavedLand.test(name) ? 0 : .01;
  const stretched = (role?.texId ?? 0) > 0 && hasTexmap(role.texId) && heights.some(z => heights[0] !== z);
  if (!stretched) heights.fill(heights[0]);
  return Math.max(...heights) >= threshold ? { heights, threshold, stretched } : null;
}

export function indexLavaDecks(blocks, roleAt, blockSize) {
  const heights = new Map();
  for (const { cx, cy, statics } of blocks) for (const tile of statics ?? []) {
    const role = roleAt(tile.id);
    if (!(role?.flags & FLAG_SURFACE) || (role.flags & (FLAG_WET | FLAG_ROOF))
        || !(deckTile.test(role.name) || solidCaveFloor(tile.id) || raisedPlatform.has(tile.id)
          || eodonDeck.has(tile.id))) continue;
    const height = (role.flags & FLAG_BRIDGE) ? role.height >> 1 : role.height;
    const key = tileKey(cx * blockSize + tile.x, cy * blockSize + tile.y);
    if (!heights.has(key)) heights.set(key, []);
    heights.get(key).push(tile.z + height);
  }
  return (x, y) => heights.get(tileKey(x, y)) ?? [];
}

export function lavaOverlayMesh(w, h, x, y, z, getGround, getDeckHeights) {
  const ground = [];
  for (const [dx, dy] of LAVA_BACK_TILES) {
    const sample = getGround(x + dx, y + dy);
    if (sample) ground.push({ ...sample, dx, dy });
    for (const top of getDeckHeights?.(x + dx, y + dy) ?? []) {
      if (top < z) continue;
      const lift = top - z;
      ground.push({ dx, dy, threshold: 0, stretched: false, heights: [lift, lift, lift, lift] });
    }
  }
  return ground.length ? shorelineMesh(w, h, ground, LAND_MESH_SUBDIVISIONS) : null;
}
