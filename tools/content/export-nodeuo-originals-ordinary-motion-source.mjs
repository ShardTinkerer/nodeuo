import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { readOriginalsIndex } from '../../packages/extractor/nodeuo-originals.mjs';

const [destination, ...parts] = process.argv.slice(2);
const separateBank = parts.includes('--separate-creature-bank');
const assignments = parts.filter(part => part !== '--separate-creature-bank');
assert.ok(destination && assignments.length && assignments.every(part => /^\d+=.+$/.test(part)));
const requested = new Map(assignments.map(part => [Number(part.split('=')[0]), part.slice(part.indexOf('=') + 1)]));
assert.equal(requested.size, assignments.length);
const assets = resolve('apps/client/public/assets');
const read = async path => JSON.parse(await readFile(path));
const catalog = await read(resolve(assets, 'nodeuo-originals-support/index.json'));
const mobile = await read(resolve(assets, catalog.mobileIndex));
const published = await readOriginalsIndex();
const bodies = {};
const candidateKeys = new Set();

for (const [body, name] of requested) {
  assert.ok(!published.equipmentAnimations?.[body], `Equipment scope needs independent evidence for ${body}`);
  assert.equal(Boolean(published.creatureAnimations?.[body]), separateBank, `Wrong archive bank mode for ${body}`);
  const shard = mobile.shards[Math.floor(body / mobile.shardSize)];
  assert.ok(shard, `Missing native body ${body}`);
  const { actions, actionAliases } = (await read(resolve(assets, shard.file))).bodies[body];
  const rows = [];
  for (const [group, { dirs }] of Object.entries(actions)) {
    const action = Number(group);
    for (const [side, frames] of Object.entries(dirs)) {
      const direction = Number(side);
      for (const [phase, frame] of frames.entries()) {
        if (!frame?.customFile || published.replacements[frame.customFile]) continue;
        assert.ok(frame.originalFile && frame.customScale === 4 && !candidateKeys.has(frame.customFile));
        candidateKeys.add(frame.customFile);
        rows.push({ body, action, direction, phase, frameCount: frames.length, w: frame.w, h: frame.h,
          cx: frame.cx, cy: frame.cy, ordinaryKey: frame.customFile, originalFile: resolve(assets, frame.originalFile) });
      }
    }
  }
  assert.ok(rows.length, `No missing physical native frames for ${body}`);
  bodies[body] = { name, actionAliases, rows };
}

const owners = new Map();
for (const { file } of Object.values(mobile.shards)) {
  const { bodies: records } = await read(resolve(assets, file));
  for (const { actions } of Object.values(records)) for (const { dirs } of Object.values(actions)) {
    for (const frames of Object.values(dirs)) for (const frame of frames) {
      const key = frame?.customFile;
      if (candidateKeys.has(key)) owners.set(key, (owners.get(key) ?? 0) + 1);
    }
  }
}
assert.equal(owners.size, candidateKeys.size);
for (const [key, count] of owners) assert.equal(count, 1, `Ambiguous native key ${key}`);
await mkdir(dirname(resolve(destination)), { recursive: true });
await writeFile(destination, JSON.stringify({ bodies }, null, 2) + '\n');
for (const [body, { name, rows }] of Object.entries(bodies)) console.log(JSON.stringify({ body, name, exactOrdinaryTargets: rows.length }));
