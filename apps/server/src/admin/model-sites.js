// Admin-only, read-only view of the same land and static cells used by
// the map editors. Ignore runtime items and never query actors or saves.
import { sampleNeighbourhood, buildDiorama } from '../../../client/src/renderer/diorama-model.js';

export const sites = [
  ['Britain · bank', 1444, 1698, 0],
  ['Castle bridge', 1406, 1626, 28],
  ['Britain · harbour', 1488, 1760, -2],
  ['Yew · forest', 567, 1007, null],
  ['Trinsic · market', 1845, 2745, null],
];
export async function locationScene([name, x, y, z], art, signal) {
  const radius = 12,
    size = radius * 2 + 2;
  const query = new URLSearchParams({ facet: 1, x: x - radius, y: y - radius, w: size, h: size });
  const [land, statics] = await Promise.all(
    ['map', 'statics'].map(async (kind) => {
      const response = await fetch('/api/' + kind + '/slice?' + query, { cache: 'no-store', signal });
      if (!response.ok) throw Error('Map preview unavailable for this account.');
      return response.json();
    }),
  );
  if (!land.tiles?.length || !land.tiles.some(([id, h]) => id || h))
    throw Error('Trammel data is not installed.');
  const blocks = new Map();
  for (const [key, tiles] of Object.entries(statics.cells)) {
    const [dx, dy] = key.split('|').map(Number),
      wx = land.x + dx,
      wy = land.y + dy;
    const cell = (wx >> 3) + ',' + (wy >> 3);
    if (!blocks.has(cell)) blocks.set(cell, []);
    for (const t of tiles)
      if (t.source === 'static')
        blocks.get(cell).push({ x: wx & 7, y: wy & 7, z: t.z, id: t.tileId, hue: t.hue });
  }
  const local = {
    ...art,
    landAt(i, j) {
      const t = land.tiles[(j - land.y) * size + i - land.x];
      return t ? { id: t[0], z: t[1] } : null;
    },
    staticsAt: (i, j) => blocks.get(i + ',' + j) ?? [],
  };
  const w = { player: { x, y, z }, mapId: 1, items: new Map() };
  const model = sampleNeighbourhood(null, w, local, radius, null, {
    includePeople: false,
    localCatalogue: true,
  });
  // A bridge or quay can be many levels above the land sample.
  const delta = (model.height - (z ?? model.height)) / 7;
  model.height = z ?? model.height;
  for (const t of [...model.ground, ...model.objects]) t.y += delta;
  if (signal.aborted) return;
  const mesh = buildDiorama(model, false);
  return { model, mesh, name };
}
