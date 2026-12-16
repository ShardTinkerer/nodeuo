// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { ImageSource, Texture } from 'pixi.js';
import { assets } from '../src/assets/asset-manager.js';
import { bus } from '../src/core/event-bus.js';
import { camera } from '../src/renderer/camera.js';
import { ChunkVisual, flatLandScale, releaseRenderObject } from '../src/renderer/chunk-visual.js';
import { FLAG_WET } from '../src/shared/tiledata-flags.js';

// Classic art.mul diamonds have two pixels on the first scanline, then four,
// up to 44. Sample that mask using separately rounded sprite bounds.
function uncovered(width, scale) {
  const size = 128,
    covered = new Uint8Array(size * size);
  const step = 22 * scale;
  const radius = Math.ceil(size / step);
  for (let i = -radius; i <= radius; i++)
    for (let j = -radius; j <= radius; j++) {
      const cx = (i - j) * step + size / 2,
        cy = (i + j) * step + size / 2;
      const left = Math.round(cx - (width * scale) / 2),
        top = Math.round(cy - (width * scale) / 2);
      const right = Math.round(cx + (width * scale) / 2),
        bottom = Math.round(cy + (width * scale) / 2);
      for (let y = Math.max(top, 0); y < Math.min(size, bottom); y++) {
        const v = Math.floor(((y + 0.5 - top) * 44) / (bottom - top));
        for (let x = Math.max(left, 0); x < Math.min(size, right); x++) {
          const u = Math.floor(((x + 0.5 - left) * 44) / (right - left));
          if (Math.abs(u - 21.5) + Math.abs(v - 21.5) <= 22) covered[x + y * size] = 1;
        }
      }
    }
  return covered.includes(0);
}
const previousZoom = camera.zoom;
const scale = (value) => bus.emit('performance:render-scale-changed', { scale: value });
afterEach(() => {
  camera.zoom = previousZoom;
  scale(1);
  vi.restoreAllMocks();
});
it.each([0.7, 0.8, 0.9])(
  'covers snapped native seams at %s without changing wet tiles or overrides',
  (ratio) => {
    const tex = { width: 44, height: 44, _uoAtlasPageKey: 'land:0' };
    expect(flatLandScale(tex)).toBe(1);
    scale(ratio);
    expect(uncovered(44, ratio)).toBe(true);
    expect(uncovered(44 * flatLandScale(tex), ratio)).toBe(false);
    expect(flatLandScale(tex, false)).toBe(1);
    expect(flatLandScale({ ...tex, _uoAtlasPageKey: 'static:0' })).toBe(1);
    expect(flatLandScale({ ...tex, _uoAtlasPageKey: undefined })).toBe(1);
    expect(flatLandScale({ ...tex, width: 64 })).toBe(1);
  },
);
it('updates already mounted snow on scale and zoom changes, and forgets released sprites', async () => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 44;
  const texture = new Texture({ source: new ImageSource({ resource: canvas, scaleMode: 'nearest' }) });
  texture._uoAtlasPageKey = 'land:0';
  const original = assets.tiledata;
  const tiles = [];
  try {
    assets.tiledata = { land: { 0x11a: { flags: 0 }, 0xa8: { flags: FLAG_WET } } };
    const batch = { landAt: () => ({ z: 0 }), resolve: () => ({ texture }) };
    for (const id of [0x11a, 0xa8])
      tiles.push(await ChunkVisual.prototype._mountLandSprite.call({}, id, 3994, 180, 0, batch));
    const [snow, water] = tiles;
    expect(snow.width).toBe(44);
    scale(0.8);
    expect(snow.width).toBeCloseTo(46);
    expect(water.width).toBe(44);
    scale(1);
    expect(snow.width).toBe(44);
    camera.zoom = 0.5;
    bus.emit('frame:tick', 0);
    expect(uncovered(snow.width, 0.5)).toBe(false);
    releaseRenderObject(tiles.shift());
    const set = vi.spyOn(snow.scale, 'set');
    camera.zoom = 1;
    bus.emit('frame:tick', 1);
    expect(set).not.toHaveBeenCalled();
  } finally {
    for (const s of tiles) releaseRenderObject(s);
    assets.tiledata = original;
    texture.destroy(true);
  }
});
