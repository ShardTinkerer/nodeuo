import { describe, expect, it, vi } from 'vitest';
import { ChunkVisual, _chunkIntersectsViewport } from '../src/renderer/chunk-visual.js';
import { TileRenderer } from '../src/renderer/tile-renderer.js';
import { assets } from '../src/assets/asset-manager.js';

function makeParent() {
  const children = [];
  return {
    children,
    addChild(...sprites) {
      for (const sprite of sprites) {
        if (sprite.parent) sprite.parent.removeChild(sprite);
        sprite.parent = this;
        children.push(sprite);
      }
    },
    removeChild(...sprites) {
      for (const sprite of sprites) {
        const index = children.indexOf(sprite);
        if (index >= 0) children.splice(index, 1);
        sprite.parent = null;
      }
    },
  };
}

describe('chunk visibility', () => {
  it('loads raised statics above the Ter Mur ravine while culling side chunks', () => {
    const land = vi.spyOn(assets, 'landAt').mockReturnValue({ z: -104 });
    try {
      const viewport = { viewW: 800, viewH: 440, zoom: 1, centerZ: 60 };
      expect(_chunkIntersectsViewport(92, 418, 740, 3344, viewport, 48)).toBe(true);
      expect(_chunkIntersectsViewport(108, 418, 740, 3344, viewport, 48)).toBe(false);
    } finally {
      land.mockRestore();
    }
  });

  it('keeps cached offscreen art out of the sorted layer and restores it on entry', () => {
    const parent = makeParent();
    const chunk = Object.create(ChunkVisual.prototype);
    chunk.parent = parent;
    chunk._active = true;
    chunk._sprites = [];
    chunk._shimmer = { gfx: { renderable: true } };
    chunk.setActive(false);
    const roof = { zIndex: 2, visible: false, parent: null };
    const land = { zIndex: 1, visible: true, parent: null };
    chunk._addChunkSprites([roof, land]);
    expect(parent.children).toEqual([]);
    expect(chunk._shimmer.gfx.renderable).toBe(false);

    chunk.setActive(true);
    expect(parent.children).toEqual([land, roof]);
    expect(roof.visible).toBe(false); // indoor roof state survives culling
    chunk.setActive(false);
    expect(parent.children).toEqual([]);
    chunk.setActive(true);
    expect(parent.children).toEqual([land, roof]);
  });

  it('warms offscreen map data without creating a chunk visual', () => {
    const tasks = [];
    const renderer = Object.create(TileRenderer.prototype);
    renderer.visuals = new Map();
    renderer._prefetchDataKeys = new Set();
    renderer._facetGeneration = 1;
    renderer._streamScheduler = { schedule: (_key, run) => tasks.push(run) };
    const block = vi.spyOn(assets, 'fetchBlock').mockResolvedValue(null);
    const statics = vi.spyOn(assets, 'fetchStatics').mockResolvedValue([]);
    try {
      expect(renderer._scheduleDataPrefetch(10, 20)).toBe(true);
      expect(renderer._scheduleDataPrefetch(10, 20)).toBe(false);
      expect(renderer.visuals.size).toBe(0);
      expect(tasks).toHaveLength(1);
      tasks[0]();
      expect(block).toHaveBeenCalledTimes(4);
      expect(statics).toHaveBeenCalledTimes(1);
      expect(renderer.visuals.size).toBe(0);
    } finally {
      block.mockRestore();
      statics.mockRestore();
    }
  });
});
