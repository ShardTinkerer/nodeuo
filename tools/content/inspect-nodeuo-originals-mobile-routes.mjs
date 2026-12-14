import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { readOriginalsIndex } from '../../packages/extractor/nodeuo-originals.mjs';

const [output, ...values] = process.argv.slice(2);
const requested = new Set(values.map(Number));
assert.ok(output && requested.size > 0 && [...requested].every(Number.isSafeInteger),
  'Pass an output JSON path followed by the exact archive body IDs.');
const assets = resolve('apps/client/public/assets');
const load = async path => JSON.parse(await readFile(path, 'utf8'));
const layout = await load(resolve(assets, 'nodeuo-originals-support/index.json'));
const catalogue = await load(resolve(assets, layout.mobileIndex));
const { replacements } = await readOriginalsIndex();
const bodyShards = await Promise.all(Object.values(catalogue.shards).map(async shard =>
  (await load(resolve(assets, shard.file))).bodies));
const bodies = {}, owners = new Map();
const physicalKey = frame => frame.customFile || frame.file;

for (const shard of bodyShards) {
  for (const [bodyId, body] of Object.entries(shard)) {
    const id = Number(bodyId);
    if (!requested.has(id)) continue;
    const rows = [];
    for (const [action, group] of Object.entries(body.actions)) {
      for (const [direction, clip] of Object.entries(group.dirs)) {
        for (const [phase, frame] of clip.entries()) {
          if (!frame) continue;
          const source = physicalKey(frame);
          assert.ok(source && !owners.has(source), `Repeated requested physical frame ${source}`);
          assert.ok(!replacements[source], `Physical frame already has an active authored replacement: ${source}`);
          owners.set(source, id);
          rows.push({ ...frame, body: id, action: Number(action), direction: Number(direction),
            phase, frameCount: clip.length, source });
        }
      }
    }
    const aliases = Object.entries(catalogue.aliases ?? {}).filter(([key, target]) =>
      Number(key) === id || target.body === id);
    bodies[id] = { body: id, type: body.type, bodyConv: catalogue.bodyConv?.[id], aliases, rows };
  }
}

const conflicts = [];
for (const shard of bodyShards) {
  for (const [bodyId, body] of Object.entries(shard)) {
    const id = Number(bodyId);
    if (requested.has(id)) continue;
    for (const [action, group] of Object.entries(body.actions)) {
      for (const [direction, clip] of Object.entries(group.dirs)) {
        for (const [phase, frame] of clip.entries()) {
          if (frame && owners.has(physicalKey(frame))) {
            conflicts.push({ body: id, action: Number(action), direction: Number(direction), phase,
              source: physicalKey(frame) });
          }
        }
      }
    }
  }
}
assert.equal(Object.keys(bodies).length, requested.size);
await writeFile(output, JSON.stringify({ bodies, conflicts }, null, 2) + '\n');
console.log(JSON.stringify({ bodies: Object.values(bodies).map(row =>
  ({ body: row.body, frames: row.rows.length, aliases: row.aliases.length, bodyConv: row.bodyConv })),
  sharedPositions: conflicts.length }));
assert.equal(conflicts.length, 0, JSON.stringify(conflicts.slice(0, 8)));
