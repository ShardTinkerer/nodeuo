// @vitest-environment happy-dom
import { ImageSource, Sprite, Texture } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import { assets } from '../src/assets/asset-manager.js';
import { ChunkVisual } from '../src/renderer/chunk-visual.js';
import { indexLavaDecks, isOriginalsLavaPlane, lavaGround, lavaOverlayMesh } from '../src/renderer/lava-overlay.js';
import { releaseSprite } from '../src/renderer/sprite-pool.js';
import { TileRenderer } from '../src/renderer/tile-renderer.js';
import { FLAG_BRIDGE, FLAG_ROOF, FLAG_SURFACE } from '../src/shared/tiledata-flags.js';

describe('Originals lava plane clipping', () => {
  it('collects exposed upper ground and leaves equal-level rough or lava terrain available', () => {
    const roleAt = id => ({ 10: { name: 'Rock', texId: 42 }, 11: { name: 'Lava', texId: 42 }, 12: { name: 'cobble path' } })[id];
    const fixed = id => () => ({ id, z: 5 });
    expect(lavaGround(fixed(10), roleAt, () => true, 0, 0, 5)).toBeNull();
    expect(lavaGround(fixed(11), roleAt, () => true, 0, 0, 0)).toBeNull();
    expect(lavaGround(fixed(0x01ae), roleAt, () => true, 0, 0, 0)).toBeNull();
    expect(lavaGround(fixed(12), roleAt, () => true, 0, 0, 5)?.threshold).toBe(0);
    const slope = (x, y) => ({ id: 10, z: x === 1 && y === 0 ? 7 : 3 });
    expect(lavaGround(slope, roleAt, () => true, 0, 0, 5)).toEqual({
      heights: [-2, 2, -2, -2], threshold: .01, stretched: true,
    });
  });

  it('indexes bridge standing heights across chunk edges without using roofs or small surfaces', () => {
    const roles = {
      10: { name: 'wooden logs', flags: FLAG_SURFACE | FLAG_BRIDGE, height: 2 },
      11: { name: 'wood floor', flags: FLAG_SURFACE | FLAG_ROOF, height: 1 },
      12: { name: 'crockery', flags: FLAG_SURFACE, height: 1 },
      13: { name: 'stone pavers', flags: FLAG_SURFACE, height: 0 },
      14: { name: 'sandstone paver', flags: FLAG_SURFACE, height: 0 },
      15: { name: 'decorative paver', flags: FLAG_SURFACE, height: 0 },
      0x4f79: { name: 'Floor EAST', flags: FLAG_SURFACE, height: 0 },
      0x4339: { name: 'Floor E2 East', flags: FLAG_SURFACE, height: 0 },
      0x4338: { name: 'Floor E2 East', flags: FLAG_SURFACE, height: 0 },
    };
    const blocks = [{ cx: 3, cy: 2, statics: [
      { id: 10, x: 7, y: 4, z: 1 }, { id: 11, x: 7, y: 4, z: 5 }, { id: 12, x: 7, y: 4, z: 1 },
    ] }, { cx: 4, cy: 2, statics: [
      { id: 13, x: 0, y: 4, z: 2 }, { id: 14, x: 0, y: 5, z: 3 }, { id: 15, x: 0, y: 6, z: 4 },
      { id: 0x4f79, x: 0, y: 7, z: 5 }, { id: 0x4339, x: 1, y: 0, z: 6 },
      { id: 0x4338, x: 1, y: 1, z: 6 },
    ] }];
    const deckAt = indexLavaDecks(blocks, id => roles[id], 8);
    expect(deckAt(31, 20)).toEqual([2]);
    expect(deckAt(32, 20)).toEqual([2]);
    expect(deckAt(32, 21)).toEqual([3]);
    expect(deckAt(32, 22)).toEqual([4]);
    expect(deckAt(32, 23)).toEqual([5]);
    expect(deckAt(33, 16)).toEqual([6]);
    expect(deckAt(33, 17)).toEqual([]);
  });

  it('matches exact molten plane sources and their frame banks', () => {
    for (const id of [0x12ee, 0x12f2, 0x1309, 0x131c, 0x1330, 0x134d, 0x3288, 0x32a3, 0x3555]) {
      expect(isOriginalsLavaPlane(id)).toBe(true);
    }
    for (const id of [0x12ed, 0x12f3, 0x12f9, 0x1305, 0x134e, 0x1a47, 0x3298, 0x343b, 0x3547]) {
      expect(isOriginalsLavaPlane(id)).toBe(false);
    }
  });

  it('clips same-level pavement and raised intersections within the native footprint', () => {
    const noGround = () => null;
    const getDecks = (x, y) => x === 10 && y === 10 ? [5] : [];
    expect(lavaOverlayMesh(44, 8, 10, 10, 5, noGround, getDecks).indices).toHaveLength(0);
    expect(lavaOverlayMesh(44, 44, 10, 10, 5, noGround, getDecks).indices).toHaveLength(0);
    expect(lavaOverlayMesh(44, 44, 10, 10, 6, noGround, getDecks)).toBeNull();
    const slope = (x, y) => x === 10 && y === 10
      ? { heights: [1, 1, -2, -2], stretched: true, threshold: .01 }
      : null;
    const mesh = lavaOverlayMesh(44, 44, 10, 10, 5, slope);
    expect(mesh.indices.length).toBeGreaterThan(0);
    expect(mesh.vertices.every((v, i) => v >= 0 && v <= 44 && Number.isFinite(mesh.uvs[i]))).toBe(true);
    expect(Array.from(mesh.vertices).some((v, i) => i % 2 && v > 35)).toBe(true);
  });

  it('only clips authored Originals lava through the normal static pass and gives it no water overlay', async () => {
    const previous = [assets.graphicsVersion, assets.tiledata];
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 176;
    const source = new Texture({ source: new ImageSource({ resource: canvas, resolution: 4 }) });
    source._uoGfxV2File = '/custom/nodeuo-originals/art/static/lava-check.png';
    const ctx = { _animated: [], _water: [] };
    const output = [];
    try {
      assets.tiledata = { statics: {
        [0x32a3]: { name: 'lava', flags: 0x80000, height: 0 },
        [0x1330]: { name: 'lava', flags: 0x1080061, height: 0 },
        [0x3288]: { name: 'lava', flags: 0x80040, height: 1 },
      } };
      vi.spyOn(assets, 'staticTextureSync').mockReturnValue(source);
      vi.spyOn(assets, 'landAt').mockReturnValue(null);
      const decks = (x, y) => x === 10 && y === 10 ? [5] : [];
      assets.graphicsVersion = 'originals';
      for (const id of [0x32a3, 0x1330, 0x3288]) {
        const mount = (map) => ChunkVisual.prototype._mountStaticSprite.call(ctx, id, 10, 10, 5, 0, map);
        expect(await mount(decks)).toBeNull();
        output.push(await mount());
        expect(output.at(-1)).toBeInstanceOf(Sprite);
        for (const mode of ['classic', 'gfxv2']) {
          assets.graphicsVersion = mode;
          output.push(await mount(decks));
          expect(output.at(-1)).toBeInstanceOf(Sprite);
        }
        assets.graphicsVersion = 'originals';
      }
      expect(ctx._water).toHaveLength(0);
      expect(ctx._animated).toHaveLength(0);
    } finally {
      for (const mounted of output) releaseSprite(mounted);
      [assets.graphicsVersion, assets.tiledata] = previous;
      vi.restoreAllMocks();
      source.destroy(true);
    }
  });

  it('rebuilds a lava seam when its adjacent terrain chunk changes', () => {
    const key = (x, y) => (y << 16) | x;
    const renderer = { _invalidateChunk: vi.fn(), visuals: new Map([
      [key(5, 5), { lavaBackBlocks: new Set([key(4, 5)]) }],
    ]) };
    const previous = assets.graphicsVersion;
    try {
      assets.graphicsVersion = 'originals';
      TileRenderer.prototype._invalidateTerrainChunk.call(renderer, 4, 5);
      expect(renderer._invalidateChunk.mock.calls).toEqual([[4, 5], [5, 5]]);
    } finally {
      assets.graphicsVersion = previous;
    }
  });
});
