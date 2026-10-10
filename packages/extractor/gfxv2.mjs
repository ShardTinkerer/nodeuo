import { Worker } from 'node:worker_threads';
import { readFile, mkdir, writeFile, rename, unlink } from 'node:fs/promises';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const repository = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const option = (name, fallback) => { const index = process.argv.indexOf(`--${name}`); return index < 0 ? fallback : process.argv[index + 1]; };
const source = resolve(option('source', join(repository, 'apps/client/public/assets')));
const output = resolve(option('out', join(source, 'gfxv2')));
const scale = Number(option('scale', 2));
const concurrency = Math.max(1, Math.min(12, Number(option('jobs', 6))));
if (![2, 3, 4].includes(scale)) throw new Error('scale must be 2, 3 or 4');
if (output === source || !output.startsWith(`${source}\\`) && !output.startsWith(`${source}/`)) throw new Error('gfxv2 output must be a separate child of the source asset directory');
const requested = option('kinds', 'gump,land,static,texmap,mobiles').split(',');
if (!requested.length || requested.some((kind) => !['land', 'static', 'gump', 'texmap', 'mobiles'].includes(kind))) throw new Error('Unknown sprite kind');
const jobs = [], metadata = {}, startedAt = new Date().toISOString();
await mkdir(join(output, 'meta'), { recursive: true });
// A resumed/re-scaled export updates files in place. Hide the old catalog
// until every kind is complete again so new logins never use mixed scales.
try { await unlink(join(output, 'index.json')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
async function publish(file, value) {
  const destination = join(output, file), next = `${destination}.next`;
  await writeFile(next, JSON.stringify(value)); await rename(next, destination);
}
const load = async (file) => JSON.parse(await readFile(join(source, file), 'utf8'));
for (const kind of requested) {
  if (kind === 'mobiles') continue;
  const manifest = await load(`${kind}-atlas.json`);
  const pages = new Map(), tiles = {};
  for (const [id, meta] of Object.entries(manifest.tiles)) {
    const w = meta.w || manifest.tileW, h = meta.h || manifest.tileH;
    const file = `${kind}/${Number(id).toString(16).padStart(4, '0')}.png`;
    tiles[id] = { ...meta, w, h, file: `gfxv2/hd/${file}`, originalFile: `gfxv2/original/${file}`, scale,
      pixelWidth: w * scale, pixelHeight: h * scale };
    if (!pages.has(meta.page)) pages.set(meta.page, []);
    pages.get(meta.page).push({ ...meta, w, h, file });
  }
  const padding = { land: 2, static: 3, gump: 3, texmap: 2 }[kind];
  for (const [page, entries] of pages) jobs.push({ kind, page, source: `${kind}-atlas-${String(page).padStart(padding, '0')}.png`, entries });
  await publish(`meta/${kind}.json`, { schemaVersion: 1, kind, scale, tiles });
  metadata[kind] = `gfxv2/meta/${kind}.json`;
}
let mobileIndex;
if (requested.includes('mobiles')) {
  mobileIndex = await load('mobiles-atlas-index.json');
  const pages = new Map(), shards = {};
  for (const [group, row] of Object.entries(mobileIndex.shards)) {
    const shard = await load(row.file);
    for (const body of Object.values(shard.bodies)) for (const action of Object.values(body.actions)) {
      for (const frames of Object.values(action.dirs)) for (const frame of frames) {
        if (!frame) continue;
        const file = `mobiles/${String(frame.page).padStart(3, '0')}/${frame.u}-${frame.v}-${frame.w}-${frame.h}.png`;
        if (!pages.has(frame.page)) pages.set(frame.page, new Map());
        pages.get(frame.page).set(file, { ...frame, file });
        frame.customFile = `gfxv2/hd/${file}`;
        frame.originalFile = `gfxv2/original/${file}`;
        frame.customScale = scale;
        frame.customSampling = 'linear';
      }
    }
    const payload = JSON.stringify(shard), sha256 = createHash('sha256').update(payload).digest('hex');
    const file = `meta/mobiles-${group}-${sha256.slice(0, 16)}.json`;
    await writeFile(join(output, file), payload);
    shards[group] = { file: `gfxv2/${file}`, sha256, bytes: Buffer.byteLength(payload) };
  }
  for (const [page, entries] of pages) jobs.push({ kind: 'mobiles', page, source: mobileIndex.pages[page].file, entries: [...entries.values()] });
  mobileIndex = { ...mobileIndex, shards, gfxV2: true, scale, bodies: {} };
  await publish('meta/mobiles-index.json', mobileIndex);
}
const total = jobs.reduce((sum, job) => sum + job.entries.length, 0);
const state = { schemaVersion: 1, format: 'nodeuo.gfxv2', complete: false, startedAt, scale, method: 'xbrz', methodVersion: '1.1.2',
  metadata, mobileIndex: mobileIndex ? 'gfxv2/meta/mobiles-index.json' : null, totalSprites: total, pages: jobs.length,
  completedPages: 0, completedSprites: 0, reusedPages: 0, source, output };
await publish('build-status.json', state);
console.log(`[gfxv2] ${total} sprites, ${jobs.length} pages, ${concurrency} workers, ${scale}x; originals preserved`);
let cursor = 0, lastProgress = 0;
const workers = [];
try {
  await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, () => new Promise((done, reject) => {
    const worker = new Worker(new URL('./gfxv2-worker.mjs', import.meta.url), { workerData: { source, output, scale } });
    workers.push(worker);
    const next = () => { if (cursor >= jobs.length) { void worker.terminate(); done(); } else worker.postMessage(jobs[cursor++]); };
    worker.on('error', reject);
    worker.on('message', async (message) => {
      if (message.type === 'error') { reject(new Error(message.error)); return; }
      if (message.type === 'done') {
        state.completedPages++; state.completedSprites += message.count;
        if (message.reused) state.reusedPages++;
        // Serialize progress writes through one queue; workers never race a manifest.
        next();
      }
      if (Date.now() - lastProgress > 5000) {
        lastProgress = Date.now();
        console.log(`[gfxv2] ${state.completedSprites}/${total} sprites, ${state.completedPages}/${jobs.length} pages (${message.kind}:${message.page})`);
      }
    });
    next();
  })));
  state.complete = true; state.finishedAt = new Date().toISOString();
  await publish('build-status.json', state);
  // Only a complete, all-kind build becomes available to the login selector.
  if (['land', 'static', 'gump', 'texmap', 'mobiles'].every((kind) => requested.includes(kind))) await publish('index.json', state);
  console.log(`[gfxv2] COMPLETE ${state.completedSprites} sprites in ${(Date.now() - Date.parse(startedAt)) / 1000}s`);
} catch (error) {
  state.error = error.message; await publish('build-status.json', state); throw error;
} finally { await Promise.all(workers.map((worker) => worker.terminate())); }
