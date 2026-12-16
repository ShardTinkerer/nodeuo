// Run from the repository root with locally extracted TileData. Sample the
// actual neighbourhood -> building -> ground -> loose item pipeline twice.
// In particular an art ID with a generated relief is NOT a complete model.
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { isNoDrawStatic } from '../../apps/client/src/shared/tiledata.js';
import { FLAG_WEARABLE } from '../../apps/client/src/shared/tiledata-flags.js';
import { drawLife } from '../../apps/client/src/renderer/diorama-life.js';
import { dropLayout } from '../../apps/client/src/renderer/diorama-drops.js';
import { drawBuildings } from '../../apps/client/src/renderer/diorama-buildings.js';
import { drawPaths } from '../../apps/client/src/renderer/diorama-ground.js';
import { createGeometry } from '../../apps/client/src/renderer/diorama-geometry.js';
import { sampleNeighbourhood } from '../../apps/client/src/renderer/diorama-model.js';
import { drawKnownDrop, dropProfile } from '../../apps/client/src/renderer/diorama-collection.js';
import { isCollectionMarker } from '../../apps/client/src/renderer/diorama-collection-ids.js';
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const tiledata = read('apps/client/public/assets/tiledata.json');
const path = 'apps/scripts/src/data/config/';
const catalogue = read(path + 'items.json');
const types = Object.values(read(path + 'item-types.json'));
const entries = [];
const dir = 'apps/scripts/src/items/definitions/';
for (const file of readdirSync(dir)
  .filter((name) => name.endsWith('.js'))
  .sort()) {
  const module = await import('../../' + dir + file);
  if (typeof module.default === 'function')
    await module.default({ catalog: { items: { registerItem: (d) => entries.push(d) } } });
}
const worn = Object.keys(tiledata.statics)
  .map(Number)
  .filter((id) => {
    const meta = tiledata.statics[id];
    return meta?.flags & FLAG_WEARABLE && !(meta.layer === 15 && !meta.name);
  });
const unique = (values) => [...new Set(values)].sort((a, b) => a - b);
// This optional pass tests items placed by scripts as serial-bearing objects.
// Terrain statics use a different rendering path and have their own audit.
const extended = process.argv.includes('--extended');
const extra = new Set();
if (extended) {
  for (const name of [
    'world/anniversary-tiers',
    'world/eodon-artifacts',
    'world/quest-reward-items',
    'config/loot-packs',
    'config/monsters',
    'config/npcs',
    'config/reagents',
    'config/store-catalogue',
    'config/vendor-inventory',
    'config/game-systems',
    'world/decorations',
    'world/signs',
  ]) {
    JSON.parse(readFileSync('apps/scripts/src/data/' + name + '.json', 'utf8'), (field, value) => {
      if ((field === 'artId' || field === 'itemId') && Number.isInteger(value)) extra.add(value);
      return value;
    });
  }
}
const all = unique(
  [
    ...extra,
    ...worn,
    ...catalogue.map((o) => o.artId),
    ...types.map((o) => o.artId),
    ...entries.flatMap((o) => [o.artId ?? o.itemId ?? o.id, ...(o.flipIds ?? [])]),
  ].filter(Number.isInteger),
);
const markerIds = all.filter((id) => !id || id >= 0xffff || isNoDrawStatic(tiledata, id));
const g = createGeometry(5000);
const serial = 0x40000001;
const item = { serial, x: 50, y: 50, z: 0, amount: 10 };
const world = { player: { x: 50, y: 50, z: 0 }, items: new Map([[serial, item]]), mapId: 0 };
const assets = { tiledata, landAt: () => null, staticsAt: () => [] };
const samples = all
  .filter((id) => !markerIds.includes(id))
  .map((id) => {
    item.itemId = id;
    const {
      objects: [o],
    } = sampleNeighbourhood({}, world, assets, 6, null, { includePeople: false, localCatalogue: true });
    if (!o) throw Error('Sampling failed for ' + id);
    return o;
  })
  .filter((o) => {
    if (!isCollectionMarker(o)) return true;
    markerIds.push(o.id);
    return false;
  });
markerIds.sort((a, b) => a - b);
const scope = {
  definitions: catalogue.length,
  itemTypes: types.length,
  scriptRegistrations: entries.length,
  wearableArt: worn.length,
  supplementalArt: extra.size,
  uniqueArt: all.length,
  visible: samples.length,
};
const families = new Set();
const recipes = [];
const report = [0, 20].map((distance) => {
  const row = {
    distance,
    ids: samples.length,
    models: 0,
    reliefs: [],
    missing: [],
    noSerial: [],
    invalid: [],
    unmatched: [],
    maxRecipeTriangles: 0,
  };
  for (const sample of samples) {
    const o = { ...sample, x: distance };
    const m = {
      ox: 0,
      oz: 0,
      height: 0,
      half: 25,
      houses: [],
      objects: [o],
      ground: [{ x: distance, z: 0, y: 0, known: true }],
    };
    const unlisted = [],
      leaves = [];
    g.reset();
    const handled = drawBuildings(g, m, leaves);
    const layout = dropLayout(m, handled);
    drawPaths(g, m, handled, layout.onPath);
    drawLife(g, m, handled, leaves, unlisted, null, layout.place().displays);
    const mesh = g.finish();
    if (unlisted.length) row.reliefs.push(o.id);
    else if (mesh.count || leaves.length) row.models++;
    else row.missing.push(o.id);
    if (mesh.count && !leaves.length && !mesh.serials?.includes(serial)) row.noSerial.push(o.id);
    if (mesh.limited || !mesh.data.every(Number.isFinite)) row.invalid.push(o.id);
    const profile = dropProfile(o.id);
    if (profile) {
      g.reset();
      if (
        !drawKnownDrop(g, o, distance === 0) ||
        !g.count ||
        g.full ||
        !g.finish().data.every(Number.isFinite) ||
        !mesh.serials?.includes(serial)
      )
        row.unmatched.push(o.id);
      families.add(profile);
      row.maxRecipeTriangles = Math.max(row.maxRecipeTriangles, g.count);
      if (!distance) recipes.push(o.id);
    }
  }
  console.log(
    '[diorama-collection]',
    Object.fromEntries(Object.entries(row).map(([field, v]) => [field, Array.isArray(v) ? v.length : v])),
  );
  return row;
});
const allIds = unique(
  report.flatMap((row) => [...row.missing, ...row.reliefs, ...row.invalid, ...row.unmatched]),
);
const labels = Object.fromEntries(allIds.map((id) => [id, tiledata.statics[id]?.name || '']));
const results = { scope, allIds, markerIds, report, labels, recipes, families: [...families].sort() };
mkdirSync('artifacts/diorama', { recursive: true });
const output = extended ? 'collection-extended-coverage.json' : 'collection-coverage.json';
writeFileSync('artifacts/diorama/' + output, JSON.stringify(results, null, 2) + '\n');
console.log('[diorama-collection]', {
  ...scope,
  markers: markerIds.length,
  profiles: families.size,
  recipes: recipes.length,
  unresolved: allIds.length,
});
if (allIds.length) process.exitCode = 1;
