import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir, rename, rm, unlink } from 'node:fs/promises';
import { resolve, join, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { fixedCanvasBatches } from './gfxv2-ai-batches.mjs';
import { GfxV2WorkerPool } from './gfxv2-worker-pool.mjs';

const repository = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const option = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? fallback : process.argv[i + 1]; };
const source = resolve(option('source', join(repository, 'apps/client/public/assets')));
const pack = join(source, 'gfxv2');
const output = join(pack, 'ai4x');
const workRoot = join(output, '.work');
const postprocess = 'fixed-rgba16-palette-footprint-content-v3';
const tool = resolve(option('tool', join(repository, 'tools/.cache/realesrgan/realesrgan-ncnn-vulkan.exe')));
const models = join(dirname(tool), 'models');
const model = option('model', 'realesrgan-x4plus');
const requested = option('kinds', 'gump,land,static,texmap,mobiles').split(',');
if (requested.some((kind) => !['land', 'static', 'gump', 'texmap', 'mobiles'].includes(kind))) throw new Error('Unknown kind');
const allKinds = ['land', 'static', 'gump', 'texmap', 'mobiles'].every((kind) => requested.includes(kind));
const modelHash = createHash('sha256').update(await readFile(join(models, `${model}.bin`)))
  .update(await readFile(join(models, `${model}.param`))).digest('hex');
await mkdir(join(output, 'meta'), { recursive: true });
await mkdir(join(output, 'checkpoints'), { recursive: true });
const load = async (file) => JSON.parse(await readFile(join(source, file), 'utf8'));
const jobs = [], metadata = {};
for (const kind of requested) {
  if (kind === 'mobiles') continue;
  const manifest = await load(`gfxv2/meta/${kind}.json`);
  const entries = Object.entries(manifest.tiles).map(([id, t]) => ({ id, ...t,
    file: `gfxv2/ai4x/hd/${kind}/${Number(id).toString(16).padStart(4, '0')}.png`, scale: 4,
    pixelWidth: t.w * 4, pixelHeight: t.h * 4 }));
  jobs.push({ kind, page: kind, entries, input: join(pack, 'original', kind), directory: join(output, 'hd', kind) });
  manifest.tiles = Object.fromEntries(entries.map(({ id, ...t }) => [id, t])); manifest.scale = 4;
  metadata[kind] = { path: `gfxv2/ai4x/meta/${kind}.json`, manifest };
}
let mobileIndex;
const mobileShards = [];
if (requested.includes('mobiles')) {
  mobileIndex = await load('gfxv2/meta/mobiles-index.json');
  const pages = new Map();
  for (const [group, row] of Object.entries(mobileIndex.shards)) {
    const shard = await load(row.file);
    for (const body of Object.values(shard.bodies)) for (const action of Object.values(body.actions))
      for (const frames of Object.values(action.dirs)) for (const frame of frames) {
        if (!frame) continue;
        frame.customFile = frame.customFile.replace('gfxv2/hd/', 'gfxv2/ai4x/hd/'); frame.customScale = 4;
        if (!pages.has(frame.page)) pages.set(frame.page, new Map());
        pages.get(frame.page).set(frame.originalFile, { ...frame, file: frame.customFile });
      }
    mobileShards.push({ group, shard });
  }
  for (const [page, entries] of pages) jobs.push({ kind: 'mobiles', page, entries: [...entries.values()],
    input: join(pack, 'original/mobiles', String(page).padStart(3, '0')),
    directory: join(output, 'hd/mobiles', String(page).padStart(3, '0')) });
}
let previousState;
try { previousState = await load('gfxv2/ai4x/build-status.json'); } catch { /* first run */ }
const compatibleRun = previousState?.modelHash === modelHash && previousState?.postprocess === postprocess;
const batches = fixedCanvasBatches(jobs);
for (const batch of batches) {
  batch.work = join(workRoot, batch.page);
  batch.input = join(batch.work, 'input'); batch.directory = join(batch.work, 'output');
}
const runStartedAt = new Date().toISOString();
const state = { schemaVersion: 1, format: 'nodeuo.gfxv2', complete: false, scale: 4,
  method: 'real-esrgan', model, modelHash, engine: 'ncnn-vulkan-20220424',
  inferenceThreads: option('threads', 'adaptive-8/4/2'),
  imageWorkers: 'persistent-6-prepare-6-validation',
  postprocess, startedAt: compatibleRun ? previousState.startedAt : runStartedAt,
  runStartedAt, runCount: compatibleRun ? (previousState.runCount ?? 1) + 1 : 1,
  metadata: Object.fromEntries(Object.entries(metadata).map(([k, v]) => [k, v.path])),
  mobileIndex: mobileIndex ? 'gfxv2/ai4x/meta/mobiles-index.json' : null,
  totalSprites: jobs.reduce((sum, job) => sum + job.entries.length, 0), pages: batches.length, sourcePages: jobs.length,
  completedSprites: 0, completedPages: 0, reusedPages: 0, current: null, validation: null,
  quality: { checkedSprites: 0, paletteRepairs: 0, maxMeanColorError: 0, maxMeanAlphaError: 0 } };
async function publish(file, data) {
  const next = `${file}.next`; await writeFile(next, JSON.stringify(data)); await rename(next, file);
}
// An AI rebuild overwrites its own files. Keep the complete 2x pack active
// until this invocation has validated every kind again.
try {
  const active = await load('gfxv2/index.json');
  if (active.method === 'real-esrgan') {
    let fallback;
    try { fallback = await load('gfxv2/index-xbrz2x.json'); } catch { /* Classic remains available. */ }
    if (fallback?.complete && fallback.method === 'xbrz') await publish(join(pack, 'index.json'), fallback);
    else await unlink(join(pack, 'index.json'));
  }
  await unlink(join(output, 'index.json')).catch(error => { if (error.code !== 'ENOENT') throw error; });
} catch (error) { if (error.code !== 'ENOENT') throw error; }
let statusWrites = Promise.resolve(), lastLog = 0;
function progress(force = false) {
  if (!force && Date.now() - lastLog < 20_000) return;
  lastLog = Date.now();
  const snapshot = JSON.stringify(state);
  statusWrites = statusWrites.then(() => publish(join(output, 'build-status.json'), JSON.parse(snapshot)));
  console.log(`[AI 4x] ${state.completedSprites}/${state.totalSprites}; ${state.current?.phase ?? 'waiting'} ${state.current?.kind ?? ''}:${state.current?.page ?? ''} ${state.current?.done ?? 0}/${state.current?.count ?? 0}; validation ${state.validation?.page ?? '-'} ${state.validation?.done ?? 0}/${state.validation?.count ?? 0}`);
}
async function inference(job) {
  if (!resolve(job.work).startsWith(`${resolve(workRoot)}${sep}`)) throw new Error('Unsafe AI work path');
  await rm(job.work, { recursive: true, force: true });
  await mkdir(job.directory, { recursive: true }); await mkdir(job.input, { recursive: true });
  const current = { kind: job.kind, page: job.page, phase: 'prepare', count: job.entries.length, done: 0 };
  state.current = current;
  progress(true);
  await work(job, current, (entry, index) => ({ type: 'prepare', original: join(source, entry.originalFile),
    output: join(job.input, `${String(index).padStart(5, '0')}.png`), width: entry.w, height: entry.h,
    canvasWidth: job.width, canvasHeight: job.height }));
  current.phase = 'inference'; current.done = 0; progress(true);
  await new Promise((done, reject) => {
    const child = spawn(tool, ['-i', job.input, '-o', job.directory, '-s', '4', '-n', model, '-m', models,
      '-g', option('gpu', '0'), '-j', option('threads', `2:${job.width * job.height <= 4096 ? 8 : job.width * job.height <= 16384 ? 4 : 2}:2`),
      '-t', '256', '-f', 'png', '-v'], { windowsHide: true });
    let remainder = '', errors = '';
    const consume = (data) => {
      const text = remainder + data.toString(), lines = text.split(/\r?\n/); remainder = lines.pop();
      for (const line of lines) { if (/ done\s*$/.test(line)) current.done++; }
      errors = (errors + text).slice(-3000); progress();
    };
    child.stderr.on('data', consume); child.stdout.on('data', consume);
    child.on('error', reject);
    child.on('exit', (code) => code === 0 ? done() : reject(new Error(`AI inference ${code}: ${errors}`)));
  });
  if (state.current === current) state.current = null;
}
async function validateAndMask(job) {
  const current = { kind: job.kind, page: job.page, phase: 'alpha/hue', count: job.entries.length, done: 0 };
  state.validation = current; progress(true);
  for (const directory of new Set(job.entries.map((entry) => dirname(join(source, entry.file))))) await mkdir(directory, { recursive: true });
  try {
    await work(job, current, (entry, index) => ({ original: join(source, entry.originalFile), output: join(source, entry.file),
      generatedFile: join(job.directory, `${String(index).padStart(5, '0')}.png`), width: entry.w, height: entry.h,
      canvasWidth: job.width, canvasHeight: job.height, quality: true }));
    await rm(job.work, { recursive: true, force: true });
  } finally {
    if (state.validation === current) state.validation = null;
  }
}
const preparePool = new GfxV2WorkerPool(), validationPool = new GfxV2WorkerPool();
async function work(job, current, task) {
  const validation = current.phase === 'alpha/hue';
  await (validation ? validationPool : preparePool).run(job.entries, task, result => {
    if (validation) {
      state.quality.checkedSprites++;
      if (result.paletteRepair) state.quality.paletteRepairs++;
      state.quality.maxMeanColorError = Math.max(state.quality.maxMeanColorError, result.colorError);
      state.quality.maxMeanAlphaError = Math.max(state.quality.maxMeanAlphaError, result.alphaError);
    }
    current.done++; progress();
  });
}
progress(true);
let pendingValidation = null, validationError = null;
async function drainValidation() {
  await pendingValidation; pendingValidation = null;
  if (validationError) throw validationError;
}
try {
  for (const job of batches) {
    const digest = createHash('sha256').update(JSON.stringify(job.entries)).update(modelHash)
      .update(state.postprocess).digest('hex');
    const checkpoint = join(output, 'checkpoints', `${job.kind}-${job.page}.json`);
    let previous;
    try { previous = JSON.parse(await readFile(checkpoint, 'utf8')); } catch { /* first pass */ }
    if (previous?.digest === digest && previous.count === job.entries.length) {
      state.reusedPages++; state.completedSprites += job.entries.length; state.completedPages++; progress(true);
      if (previous.quality) {
        state.quality.checkedSprites += previous.count;
        state.quality.paletteRepairs += previous.paletteRepairs ?? 0;
        state.quality.maxMeanColorError = Math.max(state.quality.maxMeanColorError, previous.quality.maxMeanColorError);
        state.quality.maxMeanAlphaError = Math.max(state.quality.maxMeanAlphaError, previous.quality.maxMeanAlphaError);
      }
    } else {
      // Only one Vulkan process and one validation pool run at once. They
      // work on different pages, so GPU inference overlaps CPU/PNG masking.
      if (validationError) throw validationError;
      await inference(job); await drainValidation();
      const repairStart = state.quality.paletteRepairs;
      pendingValidation = validateAndMask(job).then(async () => {
        await publish(checkpoint, { digest, count: job.entries.length, model, modelHash, quality: { ...state.quality }, paletteRepairs: state.quality.paletteRepairs - repairStart });
        state.completedSprites += job.entries.length; state.completedPages++; progress(true);
      }).catch((error) => { validationError = error; });
    }
  }
  await drainValidation();
  for (const { path, manifest } of Object.values(metadata)) await publish(join(source, path), manifest);
  if (mobileIndex) {
    const shards = {};
    for (const { group, shard } of mobileShards) {
      const payload = JSON.stringify(shard), sha256 = createHash('sha256').update(payload).digest('hex');
      const file = `gfxv2/ai4x/meta/mobiles-${group}-${sha256.slice(0, 16)}.json`;
      await writeFile(join(source, file), payload); shards[group] = { file, sha256, bytes: Buffer.byteLength(payload) };
    }
    await publish(join(output, 'meta/mobiles-index.json'), { ...mobileIndex, shards, scale: 4, bodies: {} });
  }
  state.complete = true; state.current = null; state.validation = null; state.finishedAt = new Date().toISOString();
  progress(true); await statusWrites;
  await publish(join(output, 'index.json'), state);
  if (allKinds) {
    // Preserve the previous complete pack while AI inference runs. Only the
    // final atomic catalog change makes the fully validated 4x pack active.
    try { await writeFile(join(pack, 'index-xbrz2x.json'), await readFile(join(pack, 'index.json')), { flag: 'wx' }); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    await publish(join(pack, 'index.json'), state);
  }
  console.log(`[AI 4x] COMPLETE ${state.completedSprites} sprites in ${((Date.now() - Date.parse(state.startedAt)) / 1000).toFixed(1)}s`);
} catch (error) {
  await pendingValidation;
  state.error = error.stack; progress(true); await statusWrites; throw error;
} finally {
  await Promise.all([preparePool.close(), validationPool.close()]);
}
