import { describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import {
  compareFrames,
  compareImages,
  imageOptions,
  saveBaseline,
} from '../../../tools/audit/gm-land-images.mjs';

const frame = (values, width = values.length) => ({
  width,
  height: values.length / width,
  data: Buffer.from(values.flatMap((x) => [x, 0, 0])),
});

describe('GM Land visual comparison', () => {
  it('distinguishes per-pixel tolerance from the percentage of changed pixels', () => {
    const options = imageOptions(['--strict', '--threshold=25', '--pixel', '24']);
    expect(options.strict).toBe(true);
    const before = frame([0, 0, 0, 0]);
    const { stats } = compareFrames(before, frame([24, 2, 25, 0]), options);
    expect(stats).toMatchObject({ changed: 1, percent: 25, status: 'tolerated', bounds: [2, 0, 2, 0] });
    expect(compareFrames(before, frame([24, 25, 0, 255]), options).stats.status).toBe('review');
    expect(compareFrames(before, frame([0, 0, 0], 3), options).stats.status).toBe('resized');
    expect(compareFrames(before, before, options).stats.status).toBe('same');
    expect(() => imageOptions(['--pixel', '256'])).toThrow();
    expect(() => imageOptions(['--threshold=NaN'])).toThrow();
    expect(() => imageOptions(['--threshold='])).toThrow();
    expect(() => imageOptions(['--misprint'])).toThrow();
  });
  it('marks pixels beyond either frame, leaving no-data corners out of the denominator', () => {
    const { stats, rgb } = compareFrames(frame([1, 1]), frame([1, 1], 1));
    expect(stats).toMatchObject({ width: 2, height: 2, total: 3, changed: 2 });
    expect(rgb[3]).toBe(255);
    expect(rgb[6]).toBe(255);
    expect(rgb[9]).toBe(0);
  });
  it('keeps reference PNGs intact, flags missing or new shots and writes a real heatmap', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'nodeuo-preview-'));
    const draw = (name, color) =>
      sharp({ create: { width: 12, height: 8, channels: 3, background: color } })
        .png()
        .toFile(path.join(dir, name));
    try {
      await draw('normal.png', 'black');
      await draw('removed.png', 'black');
      await draw('failed.png', 'black');
      await draw('old.png', 'black');
      await draw('bad.png', 'black');
      expect(await saveBaseline(dir)).toBe(4);
      const ref = await readFile(path.join(dir, 'baseline', 'normal.png'));
      await draw('normal.png', 'red');
      await draw('new.png', 'red');
      await rm(path.join(dir, 'removed.png'));
      await writeFile(path.join(dir, 'bad.png'), 'not a PNG');
      const report = await compareImages(dir, undefined, new Set(['normal.png', 'new.png', 'bad.png']));
      expect(report).toMatchObject({ alerts: 4, compared: 1, skipped: 1 });
      expect(report.frames.map((f) => f.status)).toEqual(['error', 'new', 'review', 'skipped', 'missing']);
      expect(await readFile(path.join(dir, 'baseline', 'normal.png'))).toEqual(ref);
      const heat = await sharp(path.join(dir, 'compare', 'normal.png')).metadata();
      expect([heat.width, heat.height]).toEqual([12, 8]);
      expect(JSON.parse(await readFile(path.join(dir, 'compare', 'report.json'), 'utf8'))).toEqual(report);
      expect(await readFile(path.join(dir, 'compare', 'index.html'), 'utf8')).toContain('100.000%');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
