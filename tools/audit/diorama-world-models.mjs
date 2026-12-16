// Probe the static graphic dictionary actually placed across local facets.
// Keep projections of split sprites separate from standalone geometry.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { drawBuildings, buildingHints } from '../../apps/client/src/renderer/diorama-buildings.js';
import { drawPaths } from '../../apps/client/src/renderer/diorama-ground.js';
import { drawLife } from '../../apps/client/src/renderer/diorama-life.js';
import { unnamedArt } from '../../apps/client/src/renderer/diorama-relief.js';
import { localExhibit } from '../../apps/client/src/renderer/diorama-exhibits.js';
import { hiddenDecoration } from '../../apps/client/src/renderer/diorama-district.js';
import { createGeometry } from '../../apps/client/src/renderer/diorama-geometry.js';
import { staticEntry, isNoDrawStatic } from '../../apps/client/src/shared/tiledata.js';
const at = (file) => new URL('../../apps/client/public/assets/' + file, import.meta.url);
const assets = {
  tiledata: JSON.parse(readFileSync(at('tiledata.json'))),
  staticAtlas: JSON.parse(readFileSync(at('static-atlas.json'))),
};
const uses = new Map(),
  facets = [];
for (let map = 0; map < 6; map++) {
  const manifest = at('statics' + map + '.json');
  if (!existsSync(manifest)) continue;
  const { blocksTall, blocksWide, idxFile, datFile, idxBytesPerBlock, staticBytes } = JSON.parse(
    readFileSync(manifest),
  );
  if (idxBytesPerBlock !== 8 || staticBytes !== 7) throw Error('Unsupported static block format.');
  const idx = readFileSync(at(idxFile)),
    data = readFileSync(at(datFile));
  if (blocksWide * blocksTall * idxBytesPerBlock !== idx.length)
    throw Error('Invalid static index for map ' + map);
  let placements = 0;
  for (let j = 0; j < idx.length; j += 8) {
    const pos = idx.readUInt32LE(j),
      len = idx.readUInt32LE(j + 4);
    if (!len || pos === 0xffffffff) continue;
    if (pos + len > data.length || len % 7) throw Error('Corrupt static block ' + j);
    for (let k = pos; k < pos + len; k += 7) {
      const id = data.readUInt16LE(k);
      if (data[k + 2] > 7 || data[k + 3] > 7) throw Error('Invalid tile offset at ' + k);
      const item = uses.get(id);
      if (item) {
        item.count++;
        item.maps |= 1 << map;
      } else
        uses.set(id, {
          id,
          count: 1,
          maps: 1 << map,
          sample: [
            map,
            Math.floor(j / 8 / blocksTall) * 8 + data[k + 2],
            ((j / 8) % blocksTall) * 8 + data[k + 3],
            data.readInt8(k + 4),
          ],
        });
      placements++;
    }
  }
  facets.push({ map, placements });
}
if (!facets.length || !uses.size) throw Error('Export local static data first.');
if (process.argv.includes('--all-facets') && facets.length !== 6)
  throw Error('Expected all six static facets.');
const g = createGeometry(50000);
const stats = Object.fromEntries(
  ['geometry', 'relief', 'empty', 'excluded'].map((k) => [k, { graphics: 0, placements: 0 }]),
);
const reasons = {};
const issues = [];
function probe(o, map, ox, oz, x) {
  const m = {
    map,
    ox: ox - x,
    oz,
    half: 25,
    ground: [{ x, z: 0, y: 0, known: true }],
    objects: [{ ...o, x }],
    houses: [],
    people: [],
  };
  g.reset();
  const handled = drawBuildings(g, m);
  drawPaths(g, m, handled);
  const extra = [];
  drawLife(g, m, handled, undefined, extra);
  if (g.limited || !g.finish().data.every(Number.isFinite)) throw Error('Invalid geometry ' + o.id);
  return { triangles: g.count, path: g.count ? 'geometry' : extra.length ? 'relief' : 'empty' };
}
function omission(o) {
  if (o.name === 'yew tree' && ((o.id >= 0x12b6 && o.id <= 0x12b7) || (o.id >= 0x12bc && o.id <= 0x12c7)))
    return 'merged yew';
  if (!o.name && !o.unnamed) return 'blank export';
  if (hiddenDecoration(o)) return 'technical marker';
  return 'unexplained';
}
for (const item of uses.values()) {
  const {
    id,
    count,
    sample: [map, ox, oz],
  } = item;
  const tile = staticEntry(assets.tiledata, id);
  const name = tile?.name?.trim().toLowerCase() ?? '';
  item.name = name;
  if (!tile || id <= 0 || id >= 0xffff || isNoDrawStatic(assets.tiledata, id)) {
    item.path = 'excluded';
    item.reason = id <= 0 || id >= 0xffff ? 'invalid ID' : !tile ? 'absent TileData' : 'no draw';
    if (item.reason === 'absent TileData') issues.push(id);
  } else {
    const o = {
      name,
      id,
      x: 0,
      y: 0,
      z: 0,
      flags: tile.flags,
      layer: tile.layer,
      height: tile.height,
      ...buildingHints(id, assets),
    };
    if (!name) {
      o.unnamed = unnamedArt(assets, id);
      o.exhibit = localExhibit(id, tile);
    }
    Object.assign(item, probe(o, map, ox, oz, 0));
    item.farTriangles = probe(o, map, ox, oz, 18).triangles;
    if (item.path === 'empty') item.reason = omission(o);
    if (item.path === 'geometry' && !item.farTriangles) item.reason = 'near only';
    if (item.path === 'relief' || item.reason === 'unexplained' || item.reason === 'near only')
      issues.push(id);
    if (o.exhibit) item.localExhibit = o.exhibit;
  }
  const row = stats[item.path];
  row.graphics++;
  row.placements += count;
  if (item.reason) reasons[item.reason] = (reasons[item.reason] ?? 0) + 1;
}
const entries = [...uses.values()].sort((a, b) => b.count - a.count);
console.log({ facets, graphics: entries.length, stats, reasons, issues: issues.length });
mkdirSync('artifacts/diorama', { recursive: true });
writeFileSync(
  'artifacts/diorama/world-models.json',
  JSON.stringify({ facets, stats, reasons, issues, entries }, null, 2),
);
if (process.argv.includes('--strict') && issues.length) process.exitCode = 1;
