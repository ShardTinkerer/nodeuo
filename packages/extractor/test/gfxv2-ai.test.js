import { describe, it, expect } from 'vitest';
import { Worker } from 'node:worker_threads';
import { mkdtemp, mkdir, rm, readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import sharp from '../safe-sharp.js';
import { fixedCanvasBatches } from '../gfxv2-ai-batches.mjs';
import { GfxV2WorkerPool } from '../gfxv2-worker-pool.mjs';

describe('AI remaster compatibility', () => {
  it('processes hundreds of overlapping batches without recreating Sharp workers', async () => {
    const parent = resolve(import.meta.dirname, '../../../.profiles');
    await mkdir(parent, { recursive: true });
    const root = await mkdtemp(resolve(parent, 'gfxv2-ai-pool-test-'));
    const prepare = new GfxV2WorkerPool(2), validate = new GfxV2WorkerPool(2);
    const threadIds = [...prepare.workers, ...validate.workers].map(record => record.worker.threadId);
    try {
      const original = resolve(root, 'source.png'), generatedFile = resolve(root, 'generated.png');
      await sharp({ create: { width: 3, height: 5, channels: 4, background: { r: 100, g: 100, b: 100, alpha: 1 } } }).png().toFile(original);
      await sharp({ create: { width: 64, height: 64, channels: 4, background: { r: 100, g: 100, b: 100, alpha: 1 } } }).png().toFile(generatedFile);
      let results = 0;
      for (let batch = 0; batch < 300; batch++) await Promise.all([
        prepare.run([0, 1], (_, i) => ({ type: 'prepare', original, output: resolve(root, `prepared-${i}.png`),
          width: 3, height: 5, canvasWidth: 16, canvasHeight: 16 }), () => results++),
        validate.run([0, 1], (_, i) => ({ original, generatedFile, output: resolve(root, `validated-${i}.png`),
          width: 3, height: 5, canvasWidth: 16, canvasHeight: 16, quality: true }), () => results++),
      ]);
      expect(results).toBe(1200);
      expect([...prepare.workers, ...validate.workers].map(record => record.worker.threadId)).toEqual(threadIds);
      expect(await sharp(resolve(root, 'prepared-1.png')).metadata()).toMatchObject({ width: 16, height: 16, channels: 4 });
      expect(await sharp(resolve(root, 'validated-1.png')).metadata()).toMatchObject({ width: 12, height: 20, channels: 4 });
      await expect(prepare.run([0], () => ({ type: 'prepare', original: resolve(root, 'absent.png'), output: resolve(root, 'absent-result.png'),
        width: 3, height: 5, canvasWidth: 16, canvasHeight: 16 }))).rejects.toThrow();
    } finally { await Promise.all([prepare.close(), validate.close()]); await rm(root, { recursive: true, force: true }); }
  }, 15_000);
  it('groups mixed dimensions into fixed canvases without changing sprite coordinates', () => {
    const entries = [{ w: 26, h: 60, cx: 13, cy: -4 }, { w: 17, h: 49 }, { w: 9, h: 13 }, { w: 31, h: 61 }];
    const batches = fixedCanvasBatches([{ entries }], 2);
    expect(batches).toHaveLength(3);
    expect(batches[0]).toMatchObject({ width: 32, height: 64, entries: entries.slice(0, 2) });
    expect(batches.flatMap(batch => batch.entries)).toHaveLength(entries.length);
    expect(entries[0]).toEqual({ w: 26, h: 60, cx: 13, cy: -4 });
  });
  it('keeps 4x dimensions, transparency and neutral regions compatible with partial hue', async () => {
    const parent = resolve(import.meta.dirname, '../../../.profiles');
    await mkdir(parent, { recursive: true });
    const root = await mkdtemp(resolve(parent, 'gfxv2-ai-test-'));
    if (!root.startsWith(`${parent}${sep}`)) throw new Error('Unsafe fixture directory');
    const worker = new Worker(new URL('../gfxv2-ai-worker.mjs', import.meta.url));
    try {
      const original = resolve(root, 'original.png'), output = resolve(root, 'ai.png');
      await sharp(Buffer.from([100, 100, 100, 255, 230, 20, 15, 0]),
        { raw: { width: 2, height: 1, channels: 4 } }).png().toFile(original);
      const input = Buffer.alloc(8 * 4 * 4);
      for (let i = 0; i < input.length; i += 4) { input[i] = 130; input[i + 1] = 100; input[i + 2] = 75; input[i + 3] = 255; }
      await sharp(input, { raw: { width: 8, height: 4, channels: 4 } }).png().toFile(output);
      const response = await new Promise((done, reject) => {
        worker.once('error', reject); worker.once('message', done);
        worker.postMessage({ original, output, width: 2, height: 1, quality: true });
      });
      expect(response.type).toBe('done');
      const { data, info } = await sharp(output).raw().toBuffer({ resolveWithObject: true });
      expect(info).toMatchObject({ width: 8, height: 4 });
      for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) {
        const p = (y * 8 + x) * 4;
        if (x >= 4) expect([...data.subarray(p, p + 4)]).toEqual([0, 0, 0, 0]);
        else { expect(data[p]).toBe(data[p + 1]); expect(data[p]).toBe(data[p + 2]); expect(data[p + 3]).toBe(255); }
      }
    } finally { await worker.terminate(); await rm(root, { recursive: true, force: true }); }
  });
  it('pads grayscale sources as RGBA and rejects damaged content before replacing the output', async () => {
    const parent = resolve(import.meta.dirname, '../../../.profiles');
    await mkdir(parent, { recursive: true });
    const root = await mkdtemp(resolve(parent, 'gfxv2-ai-content-test-'));
    const worker = new Worker(new URL('../gfxv2-ai-worker.mjs', import.meta.url));
    const send = (message) => new Promise((done, reject) => { worker.once('error', reject); worker.once('message', done); worker.postMessage(message); });
    try {
      const original = resolve(root, 'gray.png'), prepared = resolve(root, 'prepared.png'), generatedFile = resolve(root, 'bad.png'), output = resolve(root, 'result.png');
      await sharp(Buffer.alloc(3 * 5, 100), { raw: { width: 3, height: 5, channels: 1 } }).png().toFile(original);
      expect((await send({ type: 'prepare', original, output: prepared, width: 3, height: 5, canvasWidth: 16, canvasHeight: 16 })).type).toBe('done');
      const { data, info } = await sharp(prepared).raw().toBuffer({ resolveWithObject: true });
      expect(info).toMatchObject({ width: 16, height: 16, channels: 4 });
      expect([...data.subarray(0, 4)]).toEqual([100, 100, 100, 255]);
      expect([...data.subarray((15 * 16 + 15) * 4)]).toEqual([0, 0, 0, 0]);
      await sharp({ create: { width: 64, height: 64, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toFile(generatedFile);
      await sharp(original).png().toFile(output);
      const before = await readFile(output);
      const result = await send({ original, generatedFile, output, width: 3, height: 5, canvasWidth: 16, canvasHeight: 16, quality: true });
      expect(result.type).toBe('error'); expect(result.error).toContain('AI content mismatch');
      expect(await readFile(output)).toEqual(before);
    } finally { await worker.terminate(); await rm(root, { recursive: true, force: true }); }
  });
  it('preserves a multicolour icon pattern when neural output loses its colours', async () => {
    const parent = resolve(import.meta.dirname, '../../../.profiles');
    await mkdir(parent, { recursive: true });
    const root = await mkdtemp(resolve(parent, 'gfxv2-ai-palette-test-'));
    const worker = new Worker(new URL('../gfxv2-ai-worker.mjs', import.meta.url));
    try {
      const original = resolve(root, 'pattern.png'), output = resolve(root, 'neural.png');
      await sharp(Buffer.from([255, 0, 255, 255, 0, 255, 255, 255, 255, 0, 255, 255, 0, 255, 255, 255]),
        { raw: { width: 2, height: 2, channels: 4 } }).png().toFile(original);
      await sharp({ create: { width: 8, height: 8, channels: 4, background: { r: 0, g: 0, b: 255, alpha: 1 } } }).png().toFile(output);
      const result = await new Promise((done, reject) => {
        worker.once('error', reject); worker.once('message', done);
        worker.postMessage({ original, output, width: 2, height: 2, quality: true });
      });
      expect(result).toMatchObject({ type: 'done', paletteRepair: true });
      const data = await sharp(output).raw().toBuffer();
      expect(data[0]).toBeGreaterThan(180); expect(data[1]).toBeLessThan(50);
      expect(data[7 * 4]).toBeLessThan(50); expect(data[7 * 4 + 1]).toBeGreaterThan(180);
    } finally { await worker.terminate(); await rm(root, { recursive: true, force: true }); }
  });
});
