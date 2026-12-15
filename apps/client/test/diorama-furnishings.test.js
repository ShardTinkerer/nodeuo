import { describe, expect, it } from 'vitest';
import { FLAG_LIGHT_SRC } from '../src/shared/tiledata-flags.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { drawLife } from '../src/renderer/diorama-life.js';
import { sceneLamps } from '../src/renderer/diorama-mesh.js';

function item(id, name, x = 0, z = 0, flags = 0) {
  return { x, y: 0, z, id, name, height: 1, flags };
}
function scene(...objects) {
  const g = createGeometry(5000);
  drawLife(g, { objects });
  return g.finish();
}
function values(mesh, i) {
  return mesh.data.filter((_, k) => k % STRIDE === i);
}

describe('Furnishings in the terrain worker', () => {
  it('distinguishes unlit candlabra, candles and lanterns from their lit frames', () => {
    for (const [id, name] of [
      [0xa27, 'candlabra'],
      [0xa29, 'candlabra'],
      [0xa26, 'candle'],
      [0xa18, 'lantern'],
      [0xa1d, 'hanging lantern'],
    ]) {
      const fixture = item(id, name);
      expect(sceneLamps([fixture])).toHaveLength(0);
      const mesh = scene(fixture);
      expect(mesh.count).toBeGreaterThan(0);
      expect(mesh.animated).toBe(false);
    }
    for (const [id, name, height] of [
      [0xb26, 'candelabra', 15],
      [0xb1d, 'candelabra', 5],
      [0xa15, 'lantern', 2],
      [0xa1b, 'hanging lantern', 1],
    ]) {
      const fixture = { ...item(id, name, 0, 0, FLAG_LIGHT_SRC), height };
      const mesh = scene(fixture);
      const lamps = sceneLamps([fixture]);
      expect(lamps).toHaveLength(1);
      expect(lamps[0].y).toBeLessThan(Math.max(...values(mesh, 1)));
      expect(mesh.animated).toBe(true);
    }
  });
  it('uses the installed facing and light flag for wall fixtures and braziers', () => {
    for (const [id, name] of [
      [0x9ff, 'wall sconce'],
      [0xa04, 'wall sconce'],
      [0xa08, 'wall torch'],
      [0xe31, 'brazier'],
      [0x19bb, 'brazier'],
      [0x930, 'oven'],
      [0x937, 'fireplace'],
    ]) {
      const lit = item(id, name, 0, 0, FLAG_LIGHT_SRC);
      expect(sceneLamps([lit])).toHaveLength(1);
      expect(scene(lit).animated).toBe(true);
      const dark = { ...lit, flags: 0 };
      expect(sceneLamps([dark])).toEqual([]);
      expect(scene(dark).animated).toBe(false);
    }
    const west = scene(item(0x9ff, 'wall sconce', 0, 0, FLAG_LIGHT_SRC));
    const north = scene(item(0xa04, 'wall sconce', 0, 0, FLAG_LIGHT_SRC));
    expect(Math.min(...values(west, 0))).toBeLessThan(-0.3);
    expect(Math.min(...values(north, 2))).toBeLessThan(-0.3);
  });

  it('respects paired bed tiles, rotated benches and the separate high throne back', () => {
    const high = (id) => Math.max(...values(scene(item(id, 'bed')), 1));
    expect(high(0xa63)).toBeGreaterThan(high(0xa5c));
    expect(high(0xa5d)).toBeGreaterThan(high(0xa62));
    const width = (id) => Math.max(...values(scene(item(id, 'wooden bench')), 0));
    expect(width(0xb2c)).toBeLessThan(width(0xb2d));
    expect(scene(item(0x1527, 'throne')).count).toBeLessThan(scene(item(0x1526, 'throne')).count);
  });

  it('retains individual geometry and scopes close-up detail to the foreground', () => {
    for (const [id, name] of [
      [0xb32, 'throne'],
      [0xeb1, 'standing harp'],
      [0xeb4, 'lute'],
      [0xeb7, 'music stand'],
      [0xe9c, 'drum'],
      [0x63be, 'harpsichord south'],
      [0x1e61, 'trophy'],
      [0xea0, 'painting'],
      [0xea7, 'portrait'],
      [0xead, 'tapestry'],
      [0xabc, 'rug'],
      [0x1216, 'altar'],
    ]) {
      const near = scene({ ...item(id, name), serial: 11 });
      expect(near.data.every(Number.isFinite)).toBe(true);
      expect(near.count).toBeGreaterThan(0);
      expect(new Set(near.serials)).toEqual(new Set([11]));
      expect(scene(item(id, name, 21)).count).toBeLessThan(near.count);
    }
  });
});
