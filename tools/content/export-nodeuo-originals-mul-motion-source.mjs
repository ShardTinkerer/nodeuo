import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, open, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { decodeMulAnimationEntry } from '../../packages/extractor/anim.js';
import { readOriginalsIndex } from '../../packages/extractor/nodeuo-originals.mjs';
import sharp from '../../packages/extractor/safe-sharp.js';

const [installation, provenance, destination] = process.argv.slice(2);
assert.ok(installation && provenance && destination);
const assets = resolve('apps/client/public/assets');
const load = async file => JSON.parse(await readFile(file));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const { reports } = await load(provenance);
const bodies = new Map(reports.map(row => [row.body, row]));
assert.ok(bodies.size && bodies.size === reports.length);
const root = await load(resolve(assets, 'nodeuo-originals-support/index.json'));
const mobile = await load(resolve(assets, root.mobileIndex));
const active = await readOriginalsIndex();
const physical = new Map();
const keys = new Map();
function* framesIn(actions) {
  for (const { dirs } of Object.values(actions)) {
    for (const frames of Object.values(dirs)) yield* frames;
  }
}
for (const body of bodies.keys()) {
  const file = mobile.shards[Math.floor(body / mobile.shardSize)]?.file;
  const { actions } = (await load(resolve(assets, file))).bodies[body];
  physical.set(body, actions);
  for (const frame of framesIn(actions)) if (frame?.customFile) keys.set(frame.customFile, 0);
}
for (const { file } of Object.values(mobile.shards)) {
  for (const { actions } of Object.values((await load(resolve(assets, file))).bodies)) {
    for (const row of framesIn(actions)) {
      if (keys.has(row?.customFile)) keys.set(row.customFile, keys.get(row.customFile) + 1);
    }
  }
}

const index = await readFile(resolve(installation, 'Anim.idx'));
const data = await open(resolve(installation, 'Anim.mul'), 'r');
const size = (await data.stat()).size;
const output = {};
try {
  for (const { body, name, geometry } of reports) {
    const scope = active.creatureAnimations[body];
    const layoutBytes = await readFile(geometry);
    assert.equal(hash(layoutBytes), scope.nativeGeometry);
    const layout = JSON.parse(layoutBytes);
    assert.equal(layout.body, body);
    assert.equal(layout.source.toLowerCase(), 'anim.mul');
    assert.equal(layout.slots.length, layout.slotCount);
    const result = [];
    for (const [entry, slots] of Map.groupBy(layout.slots, row => row.idxEntry)) {
      assert.ok(Number.isSafeInteger(entry) && entry >= 0 && (entry+1)*12 <= index.length);
      const offset = index.readUInt32LE(entry*12), length = index.readUInt32LE(entry*12 + 4);
      assert.ok(length > 516 && offset + length <= size);
      const bytes = Buffer.allocUnsafe(length);
      assert.equal((await data.read(bytes, 0, length, offset)).bytesRead, length);
      const frames = decodeMulAnimationEntry(bytes);
      const { action, direction } = slots[0];
      const route = physical.get(body)[action]?.dirs[direction];
      assert.equal(frames?.length, route?.length);
      assert.equal(route?.length, slots.length);
      for (const row of slots) {
        assert.deepEqual([row.action, row.direction], [action, direction]);
        const original = frames[row.frame], record = route[row.frame];
        assert.equal(record.customFile, row.source);
        assert.equal(keys.get(row.source), 1, `Shared legacy frame ${row.source}`);
        assert.ok(['w','h','cx','cy'].every(key => record[key] === row[key] && original[key] === row[key]));
        const file = resolve(assets, record.originalFile);
        const pixels = await sharp(file).toColourspace('srgb').ensureAlpha().raw().toBuffer();
        assert.ok(pixels.equals(original.pixels), `Different installed MUL raster at ${body}/${action}/${direction}/${row.frame}`);
        result.push({ ...row, phase: row.frame, frameCount: frames.length, originalFile: file, nativeHash: hash(pixels),
          ordinaryKey: active.replacements[row.source] ? null : row.source });
      }
    }
    assert.equal(result.length, layout.slotCount);
    output[body] = { name, type: scope.type, layout, layoutFile: resolve(geometry), rows: result, held: [] };
    console.log(JSON.stringify({ body, frames: result.length, missingOrdinary: result.filter(row => row.ordinaryKey).length }));
  }
} finally {
  await data.close();
}
await mkdir(dirname(resolve(destination)), { recursive: true });
await writeFile(destination, JSON.stringify({ bodies: output }, null, 2) + '\n');
