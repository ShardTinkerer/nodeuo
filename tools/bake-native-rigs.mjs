// Run from the repository root after tools/audit/diorama-silhouettes.mjs.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { subjects } from './rigs/subjects.mjs';
import { compile } from './rigs/compile.mjs';
import { MAX_RIG_BYTES } from '../apps/client/src/shared/model-rig.js';

const dir = 'apps/client/public/client-rigs/anatomy';
const manifest = dir + '/index.json';
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
function bake(row) {
  const { key, actor, category, aliases } = row;
  const { mesh, scale, material, base } = compile(actor);
  const bytes = Buffer.from(JSON.stringify(mesh));
  if (bytes.length > MAX_RIG_BYTES) throw Error('Oversized model ' + key);
  const asset = sha(bytes),
    file = dir + '/' + asset + '.rig';
  if (workerData.check) {
    if (sha(gunzipSync(readFileSync(file))) !== asset) throw Error('Corrupt model ' + asset);
  } else if (!existsSync(file)) {
    // Equal meshes from different profiles may finish on separate threads.
    // Publish only complete payloads, with a unique staging name per worker.
    const staged = file + '.' + sha(key) + '.tmp';
    writeFileSync(staged, gzipSync(bytes, { level: 6 }));
    renameSync(staged, file);
  }
  return {
    key,
    asset,
    scale,
    material,
    faceCount: mesh.faces.length / 4,
    base,
    joints: mesh.rig.bones.length,
    category,
    aliases,
  };
}
if (!isMainThread) {
  for (const row of workerData.rows) {
    try {
      parentPort.postMessage(bake(row));
    } catch (e) {
      throw Error(row.key + ' ' + e.message, { cause: e });
    }
  }
} else {
  const catalog = subjects();
  const check = process.argv.includes('--check');
  if (!check) mkdirSync(dir, { recursive: true });
  const all = [];
  let done = 0;
  await Promise.all(
    Array.from(
      { length: 4 },
      (_, i) =>
        new Promise((resolve, reject) => {
          const worker = new Worker(new URL(import.meta.url), {
            workerData: { check, rows: catalog.filter((_, k) => k % 4 === i) },
          });
          worker.on('message', (entry) => {
            all.push(entry);
            if (++done % 100 === 0) console.log('Compiled', done);
          });
          worker.on('error', reject);
          worker.on('exit', (code) => (code === 0 ? resolve() : reject(Error('Bake worker exited ' + code))));
        }),
    ),
  );
  const byKey = new Map(all.map((r) => [r.key, r]));
  if (byKey.size !== catalog.length) throw Error('Incomplete anatomy pack');
  const data = { schema: 1, entries: catalog.map((row) => byKey.get(row.key)) };
  const json = JSON.stringify(data, null, 1) + '\n';
  if (process.argv.includes('--check')) {
    if (readFileSync(manifest, 'utf8').replaceAll('\r', '') !== json)
      throw Error('Anatomy pack is outdated.');
  } else {
    writeFileSync(manifest + '.tmp', json);
    renameSync(manifest + '.tmp', manifest);
  }
  console.log({
    profiles: all.length,
    distinct: new Set(all.map((e) => e.asset)).size,
    faces: all.reduce((a, e) => a + e.faceCount, 0),
    digest: sha(json),
  });
}
