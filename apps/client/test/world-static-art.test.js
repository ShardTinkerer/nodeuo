// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Assets, ImageSource, Texture } from 'pixi.js';
import { assets } from '../src/assets/asset-manager.js';
import { loadGraphicOverride } from '../src/assets/asset-overrides.js';
import { reloadNodeUOAssets } from '../src/net/nodeuo-services.js';
import { applyWorldItemInfo } from '../src/net/packet-state.js';
import { DoorTileIndex } from '../src/renderer/door-tile-index.js';
import { flatLandScale } from '../src/renderer/chunk-visual.js';
import { updateStaticAnimation } from '../src/renderer/static-animation.js';
import { staticArtEntry } from '../src/shared/tiledata.js';
import { world } from '../src/world/world.js';

afterEach(() => vi.restoreAllMocks());

describe('world art versus extracted atlas addresses', () => {
  it('uses the replacement candelabra only for missing frames and preserves the unlit state', () => {
    const atlas = { tiles: { 0xdef1: 'on', 0xdef2: 'flicker', 0xdef4: 'off' } };
    expect(staticArtEntry(atlas, 0x9eab)).toBe('on');
    expect(staticArtEntry(atlas, 0x9eaa)).toBe('flicker');
    expect(staticArtEntry(atlas, 0x9eaf)).toBe('off');
    atlas.tiles[0xdeab] = 'native';
    expect(staticArtEntry(atlas, 0x9eab)).toBe('native');
  });

  const tile = { page: 50, u: 1, v: 10, w: 46, h: 47 };
  const lower = { page: 12, u: 0, v: 0, w: 45, h: 42 };
  const atlas = { tiles: { 0x5259: lower, 0x9259: tile, 0x400c: tile, 12: lower, 13: lower } };

  it('restores active Originals under the new shard overrides when a manifest is published', async () => {
    const manager = new assets.constructor();
    manager.graphicsVersion = 'originals';
    manager._worldReady = true;
    manager._gfxV2IndexPromise = Promise.resolve({ scale: 4, useClassicAtlas: true });
    manager._originalArtPromise = Promise.resolve({ schemaVersion: 1, replacements: {} });
    manager.staticAtlas = { tiles: { 0x400a: lower, 0x400b: tile } };
    manager._assetOverrides.static.set(11, { file: 'old.png' });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ static: { 10: { file: 'custom.png' } } }));
    await reloadNodeUOAssets(manager, { revision: 'new', changed: [{ type: 'override' }] });
    expect(manager._assetOverrides.static.get(10).file).toBe('custom.png');
    expect(manager._assetOverrides.static.get(11)).toMatchObject({ gfxV2: true, file: 'gfxv2/ai4x/hd/static/400b.png' });
  });

  it('does not refill a cache from an obsolete override after a new manifest', async () => {
    const manager = new assets.constructor();
    const cache = manager._staticTextures;
    manager._assetOverrides.static.set(11, { file: 'old.png' });
    let finish;
    const pending = new Promise(resolve => { finish = resolve; });
    vi.spyOn(Assets, 'load').mockReturnValue(pending);
    const loading = loadGraphicOverride(manager, 'static', 11, cache, 100);
    manager._assetOverrides.static.set(11, { file: 'other.png' });
    const replacement = { source: {} };
    cache.set(11, replacement);
    finish({ source: {} });
    expect(await loading).toBeNull();
    expect(cache.get(11)).toBe(replacement);
  });

  it('covers subpixel gaps between Originals land diamonds without resizing other graphics', () => {
    const original = { _uoGfxV2: true, width: 44, height: 44 };
    expect(44 * flatLandScale(original)).toBeCloseTo(46);
    expect(flatLandScale({ width: 44, height: 44 })).toBe(1);
    expect(flatLandScale({ ...original, width: 64 })).toBe(1);
  });

  it('distinguishes a modern art ID from an older atlas key, including missing images', () => {
    expect(staticArtEntry(atlas, 0x5259)).toBe(tile);
    expect(staticArtEntry(atlas, 0x1259)).toBe(lower);
    expect(staticArtEntry(atlas, 0x400c)).toBeNull();
    expect(staticArtEntry(atlas, 12)).toBe(tile);
    expect(staticArtEntry(atlas, 13)).toBe(lower);
    expect(staticArtEntry(atlas, -1)).toBeNull();
  });

  it.each(['sync', 'async'])('keeps the right page and frame on the %s path', async kind => {
    const manager = new assets.constructor();
    manager.staticAtlas = atlas;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const page = new Texture({ source: new ImageSource({ resource: canvas }) });
    page._uoAtlasPageKey = 'static:50';
    page._uoAtlasPageUrl = '/assets/static-atlas-050.ktx2';
    const resolve = kind === 'sync'
      ? vi.spyOn(manager, '_getAtlasPageSync').mockReturnValue(page)
      : vi.spyOn(manager, '_loadAtlasPage').mockResolvedValue(page);
    const result = kind === 'sync' ? manager.staticTextureSync(0x5259) : await manager.staticTexture(0x5259);
    expect(resolve).toHaveBeenCalledWith('static', 50);
    expect(result.frame).toMatchObject({ x: 1, y: 10, width: 46, height: 47 });
    expect(result._uoAtlasPageUrl).toBe(page._uoAtlasPageUrl);
    expect(result._uoAtlasPageKey).toBe(page._uoAtlasPageKey);
    expect(manager.staticTextureSync(0x5259)).toBe(result);
    result.destroy(false);
    page.destroy(true);
  });
});

describe('paired door thresholds', () => {
  it('matches both open Britain bank leaves across the block boundary without hiding signs or upstairs art', () => {
    const index = new DoorTileIndex({});
    const [left, right, upstairs, post] = [{}, {}, {}, { renderable: true }];
    const dispose = index.trackStatic(0x675, 1438, 1692, 0, left);
    index.trackStatic(0x675, 1438, 1692, 20, upstairs);
    expect(index.trackStatic(0xba0, 1436, 1693, 0, post)).toBeNull();
    expect(index.trackStatic(0xc0c, 1436, 1693, 0, post)).toBeNull();
    index.register({ serial: 1, itemId: 0x676, x: 1437, y: 1693, z: 0 });
    index.register({ serial: 2, itemId: 0x678, x: 1440, y: 1693, z: 0 });
    // The corresponding static can arrive after the server update.
    index.trackStatic(0x677, 1439, 1692, 0, right);
    expect(index.chunkFor(2)).toBe(index.chunkKey(1439, 1692));
    expect([left, right, upstairs, post].map(s => s.renderable)).toEqual([false, false, true, true]);
    index.register({ serial: 1, itemId: 0x675, x: 1438, y: 1692, z: 0 });
    expect(left.renderable).toBe(false);
    index.register({ serial: 1, itemId: 0x675, x: 1438, y: 1692, z: 20 });
    expect([left.renderable, upstairs.renderable]).toEqual([true, false]);
    index.register({ serial: 1, itemId: 0xc0c, x: 1438, y: 1692, z: 20 });
    expect(upstairs.renderable).toBe(true);
    index.unregister(2);
    expect(right.renderable).toBe(true);
    dispose();
    index.register({ serial: 1, itemId: 0x675, x: 1438, y: 1692, z: 0 });
    expect(left.renderable).toBe(true);
  });
});

describe('static animation ownership', () => {
  it('keeps the standard 100ms delay when animdata has a zero interval', () => {
    const manager = new assets.constructor();
    manager.animdata = { entries: { 4: { count: 2, frames: [0, 1], interval: 0 } } };
    expect(manager.currentAnimatedGraphic(4, 99)).toBe(4);
    expect(manager.currentAnimatedGraphic(4, 100)).toBe(5);
  });
  it('ignores a delayed texture once the clock returns to the displayed frame', async () => {
    let finish;
    const pending = new Promise(resolve => { finish = resolve; });
    const store = {
      currentAnimatedGraphic: (base, phase) => base + phase,
      staticTexture: vi.fn(() => pending),
      staticTextureSync: id => id === 4 ? 'idle' : undefined,
    };
    const sprite = { texture: 'idle', _uoPoolGeneration: 1, _lastAnimId: 5 };
    const a = { baseId: 4, sprite };
    updateStaticAnimation(a, store, 1);
    updateStaticAnimation(a, store, 1);
    expect(store.staticTexture).toHaveBeenCalledOnce();
    updateStaticAnimation(a, store, 0);
    finish('late');
    await pending;
    expect(sprite.texture).toBe('idle');
  });
});

describe('ground placements without a prior remove packet', () => {
  it('unlinks a dropped object from its old container and restores on-map indexing', () => {
    const it = world.ensureItem(0x40000331);
    const parent = 0x40000330;
    try {
      it.parent = parent;
      world.linkItemParent(it, 0);
      applyWorldItemInfo(it, { graphic: 0x5259, x: 200, y: 312, z: -5, amount: 1 });
      world.linkItemParent(it, parent);
      world.reindexItem(it, 0, 0, world.mapId, parent);
      expect([...world.childrenOf(parent)]).toEqual([]);
      expect(it).toMatchObject({ parent: 0, layer: 0, itemId: 0x5259, artId: 0x5259, z: -5 });
      expect([...world.itemsNear(200, 312, world.mapId, 2)]).toContain(it);
    } finally { world.removeEntity(it.serial); }
  });
});
