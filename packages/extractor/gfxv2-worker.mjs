import { parentPort, workerData } from 'node:worker_threads';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import sharp from './safe-sharp.js';
import { Scaler } from '@kayahr/xbrz';

sharp.concurrency(1);
sharp.cache(false);
const scalers = new Map();
function upscale(pixels, w, h) {
  const key = `${w}:${h}`;
  let scaler = scalers.get(key);
  if (!scaler) {
    scaler = new Scaler(w, h, workerData.scale);
    scalers.set(key, scaler);
    if (scalers.size > 32) scalers.delete(scalers.keys().next().value);
  }
  return scaler.scale(new Uint8ClampedArray(pixels.buffer, pixels.byteOffset, pixels.byteLength));
}
async function png(path, pixels, w, h) {
  const next = `${path}.next`;
  await sharp(pixels, { raw: { width: w, height: h, channels: 4 } }).png({ compressionLevel: 2 }).toFile(next);
  await rename(next, path);
}
parentPort.on('message', async (job) => {
  try {
    const input = await readFile(join(workerData.source, job.source));
    const digest = createHash('sha256').update(input).update(JSON.stringify(job.entries)).update(`xbrz-1.1.2:${workerData.scale}`).digest('hex');
    const checkpoint = join(workerData.output, 'checkpoints', `${job.kind}-${job.page}.json`);
    try {
      const previous = JSON.parse(await readFile(checkpoint, 'utf8'));
      if (previous.digest === digest && previous.count === job.entries.length) {
        parentPort.postMessage({ type: 'done', kind: job.kind, page: job.page, count: previous.count, bytes: previous.bytes, reused: true });
        return;
      }
    } catch { /* New or interrupted page. */ }
    const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const directories = new Set();
    let bytes = 0, completed = 0;
    for (const entry of job.entries) {
      const { u, v, w, h, file } = entry;
      if (u < 0 || v < 0 || w < 1 || h < 1 || u + w > info.width || v + h > info.height) throw new Error(`invalid crop ${file}`);
      const pixels = Buffer.allocUnsafe(w * h * 4);
      for (let y = 0; y < h; y++) data.copy(pixels, y * w * 4, ((v + y) * info.width + u) * 4, ((v + y) * info.width + u + w) * 4);
      for (const variant of ['original', 'hd']) {
        const directory = dirname(join(workerData.output, variant, file));
        if (!directories.has(directory)) { await mkdir(directory, { recursive: true }); directories.add(directory); }
      }
      await png(join(workerData.output, 'original', file), pixels, w, h);
      const scaled = upscale(pixels, w, h);
      await png(join(workerData.output, 'hd', file), Buffer.from(scaled.buffer, scaled.byteOffset, scaled.byteLength), w * workerData.scale, h * workerData.scale);
      bytes += pixels.length + scaled.length;
      if (++completed % 500 === 0) parentPort.postMessage({ type: 'progress', kind: job.kind, page: job.page, completed, total: job.entries.length });
    }
    await mkdir(dirname(checkpoint), { recursive: true });
    const next = `${checkpoint}.next`;
    await writeFile(next, JSON.stringify({ digest, count: completed, bytes }));
    await rename(next, checkpoint);
    parentPort.postMessage({ type: 'done', kind: job.kind, page: job.page, count: completed, bytes, reused: false });
  } catch (error) { parentPort.postMessage({ type: 'error', error: error.stack }); }
});
