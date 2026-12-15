import { describe, it, expect } from 'vitest';
import { decodeStatics } from '../src/assets/static-block-codec.js';
import { decodeStaticBatch } from '../src/assets/static-block-pool.js';
import { retentionTrend, aheadChunks } from '../src/renderer/stream-health.js';
describe('UO statics and streaming', () => {
  it('decodes an offset view with signed elevation and rejects records outside a block', async () => {
    const buffer = new Uint8Array([0, 0, 0x20, 0xb, 2, 7, 0xfc, 0x23, 0x01, 0, 0, 8, 2, 0, 0, 0]);
    const view = new DataView(buffer.buffer, 1);
    expect(decodeStatics(view, 1, 14)).toEqual([{ id: 0xb20, x: 2, y: 7, z: -4, hue: 291 }]);
    expect(decodeStatics(view, 1, 15)).toEqual([]);
    expect(decodeStatics(view, 1, 6)).toEqual([]);
    expect(await decodeStaticBatch(view, [{ offset: 1, size: 7 }], 0)).toBeNull();
  });
  it('does not anticipate teleports, idle frames, or the wrong facet', () => {
    const p = { x: 100, y: 100, facet: 1 };
    const jobs = (x, f = 1) => aheadChunks(p, x, 100, f, 32, 896, 512);
    expect(jobs(100)).toEqual([]);
    expect(jobs(101, 2)).toEqual([]);
    expect(jobs(400)).toEqual([]);
    expect(jobs(101)).toHaveLength(6);
    expect(jobs(101).every(([x]) => x > 15)).toBe(true);
  });
  it('only warns when the resource floor grows in a stable scene', () => {
    const a = Array.from({ length: 36 }, (_, i) => ({ chunks: 20, resources: 500 + 10 * i, heap: 1e6 }));
    expect(retentionTrend(a)).toMatchObject({ extra: 240 });
    expect(retentionTrend(a.slice(1))).toBeNull();
    expect(retentionTrend(a.map((t, i) => ({ ...t, chunks: i })))).toBeNull();
    expect(retentionTrend(a.map((t) => ({ ...t, resources: 20 })))).toBeNull();
  });
});
