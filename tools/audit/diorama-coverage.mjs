// Offline probe against the user's exported Trammel. One foreground tile
// per graphic. Neighbour-assembled roofs, tree slices etc. can be empty in
// isolation. The report lists them explicitly rather than hiding omissions.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { drawBuildings, buildingHints } from '../../apps/client/src/renderer/diorama-buildings.js';
import { drawPaths } from '../../apps/client/src/renderer/diorama-ground.js';
import { drawLife } from '../../apps/client/src/renderer/diorama-life.js';
import { drawRelief, prepareReliefs, unnamedArt } from '../../apps/client/src/renderer/diorama-relief.js';
import { createGeometry } from '../../apps/client/src/renderer/diorama-geometry.js';
const at = (file) => readFileSync(new URL('../../apps/client/public/assets/' + file, import.meta.url));
const d = JSON.parse(at('tiledata.json')),
  idx = at('staidx1.bin'),
  s = at('statics1.bin');
const uses = new Map(),
  groups = new Map();
for (let j = 0; j < idx.length; j += 8) {
  const pos = idx.readUInt32LE(j),
    end = pos + idx.readUInt32LE(j + 4);
  for (let k = pos; k + 7 <= end && k + 7 <= s.length; k += 7) {
    const id = s.readUInt16LE(k);
    let r = uses.get(id);
    if (!r) {
      r = { count: 0, x: (j >> 12) * 8 + s[k + 2], y: ((j >> 3) % 512) * 8 + s[k + 3], z: s.readInt8(k + 4) };
      uses.set(id, r);
    }
    r.count++;
  }
}
const g = createGeometry(50000),
  ground = [{ x: 0, z: 0, y: 0, known: true }];
const stats = { distinct: 0, placed: 0, covered: 0, rendered: 0, reliefs: 0, reliefPlacements: 0 };
const assets = { staticAtlas: JSON.parse(at('static-atlas.json')) };
for (const [id, r] of uses) {
  const tile = d.statics[id];
  if (!tile || !id) continue;
  const name = tile.name?.toLowerCase() ?? '';
  const o = { ...tile, name, id, x: 0, y: 0, z: 0, ...buildingHints(id, {}) };
  if (!name) o.unnamed = unnamedArt(assets, id);
  const m = { ox: r.x, oz: r.y, half: 25, ground, objects: [o], houses: [], people: [] };
  g.reset();
  const handled = drawBuildings(g, m);
  drawPaths(g, m, handled);
  const extra = [];
  drawLife(g, m, handled, undefined, extra);
  if (g.limited || !g.finish().data.every(Number.isFinite)) throw Error('Invalid geometry ' + id);
  stats.distinct++;
  stats.placed += r.count;
  if (g.count) {
    stats.covered++;
    stats.rendered += r.count;
    continue;
  }
  if (extra.length) {
    for (const entry of prepareReliefs(extra, assets)) drawRelief(g, entry);
    if (!g.count || !g.finish().data.every(Number.isFinite)) throw Error('Invalid relief ' + id);
    stats.reliefs++;
    stats.reliefPlacements += r.count;
  }
  let group = groups.get(name);
  if (!group) groups.set(name, (group = { name, count: 0, ids: [], fallback: [], example: [r.x, r.y, r.z] }));
  if (extra.length) group.fallback.push(id.toString(16));
  group.ids.push(id.toString(16));
  group.count += r.count;
}
const missing = [...groups.values()].sort((a, b) => b.count - a.count);
console.log(stats, missing.length);
console.log(
  missing
    .slice(0, 100)
    .map((row) => row.name + ' ' + row.count)
    .join(', '),
);
mkdirSync('artifacts/diorama', { recursive: true });
writeFileSync('artifacts/diorama/coverage.json', JSON.stringify({ stats, missing }, null, 2));
