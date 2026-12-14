import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { readOriginalsIndex } from '../../packages/extractor/nodeuo-originals.mjs';

const publicRoot = resolve('apps/client/public');
const assets = resolve(publicRoot, 'assets');
const result = process.argv[2];
if (!result) throw new Error('Pass an output JSON path for the read-only alias evidence.');
const json = async file => JSON.parse(await readFile(file, 'utf8'));
const catalogue = await json(resolve(assets, 'nodeuo-originals-support/index.json'));
const { replacements } = await readOriginalsIndex();
const tiledata = (await json(resolve(assets, 'tiledata.json'))).statics;
const groups = new Map();
const targets = [];
for (const kind of ['static', 'gump']) {
  const path = resolve(assets, catalogue.metadata[kind]);
  for (const [id, record] of Object.entries((await json(path)).tiles)) {
    if (!record.originalFile || !record.file || record.scale !== 4) continue;
    targets.push({ kind, id: Number(id), record });
  }
}

const sha = data => createHash('sha256').update(data).digest('hex');
let cursor = 0;
const inspect = async () => {
  while (cursor < targets.length) {
    const { kind, id, record } = targets[cursor++];
    const native = await readFile(resolve(assets, record.originalFile));
    const nativeHash = sha(native);
    const signature = `${kind}:${record.w}:${record.h}:${nativeHash}`;
    if (!groups.has(signature)) groups.set(signature, []);
    const same = groups.get(signature);
    const active = replacements[record.file];
    const tile = kind === 'static' ? tiledata[id - 0x4000] : null;
    same.push({ kind, id, w: record.w, h: record.h, nativeHash, native: record.originalFile,
      key: record.file, active: active?.file, name: tile?.name, flags: tile?.flags,
      layer: tile?.layer, animId: tile?.animId, height: tile?.height, light: tile?.lightIndex });
  }
};
await Promise.all(Array.from({ length: 24 }, inspect));

const ready = [], contested = [];
for (const copies of groups.values()) {
  const active = copies.filter(row => row.active);
  const gaps = copies.filter(row => !row.active);
  if (!active.length || !gaps.length) continue;
  const variants = [...new Set(active.map(row => row.active))];
  const row = { source: active.map(a => a.id), copies, gaps };
  if (variants.length === 1) ready.push({ ...row, file: variants[0] });
  else contested.push({ ...row, variants });
}
ready.sort((a, b) => b.gaps.length - a.gaps.length || a.gaps[0].id - b.gaps[0].id);
await writeFile(result, JSON.stringify({ compared: targets.length, ready, contested }, null, 2) + '\n');
const byKind = Object.groupBy(ready.flatMap(row => row.gaps), row => row.kind);
console.log(JSON.stringify({ compared: targets.length, matchingGroups: ready.length, contestedGroups: contested.length,
  candidates: Object.fromEntries(Object.entries(byKind).map(([kind, rows]) => [kind, rows.length])) }));
