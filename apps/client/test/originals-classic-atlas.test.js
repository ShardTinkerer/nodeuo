// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ImageSource, Texture } from 'pixi.js';
import { assets } from '../src/assets/asset-manager.js';
import { gfxV2Catalog, initializeGfxV2 } from '../src/assets/gfxv2.js';
import { prepareLoginGraphics, probeLoginGraphics } from '../src/assets/login-graphics.js';
import { AsyncWorkPool } from '../src/shared/runtime-governor.js';

const support = '/assets/nodeuo-originals-support/index.json';
const classic = '/assets/mobiles-atlas-index.json';
const art = '/custom/nodeuo-originals/index.json';
const key = 'gfxv2/ai4x/hd/mobiles/003/9-6-44-35.png';
const file = '/custom/nodeuo-originals/art/forest.png';
const atlas = {
  schemaVersion: 4, format: 'nodeuo.mobile-atlas-shards', shardSize: 64, revision: 'abc',
  shards: { 0: { file: 'bodies.json' } }, pages: { 3: { file: 'page.png' } },
};
const originals = {
  schemaVersion: 1, format: 'nodeuo.original-art',
  replacements: { [key]: { file, scale: 4, w: 42, h: 36, cx: 5, cy: -2 } },
};

function canvas(width, height) {
  const image = document.createElement('canvas');
  Object.assign(image, { width, height, close: vi.fn() });
  return image;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('standalone NodeUO Originals folder with standard UO extraction', () => {
  it('probes the folder on login and only downloads its index when Originals is selected', async () => {
    const fetch = vi.fn(async (url, opts) => {
      if (url === art && opts?.method === 'HEAD') return new Response(null, {
        headers: { 'content-type': 'application/json', 'content-length': '320', etag: 'a1' },
      });
      if (url === classic) return Response.json(atlas);
      if (url === art) return Response.json(originals);
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal('fetch', fetch);
    const manager = new assets.constructor();
    const available = await probeLoginGraphics();
    expect(available).toMatchObject({ catalog: { scale: 4, useClassicAtlas: true } });
    expect(fetch.mock.calls.map(([url, opts]) => [url, opts?.method ?? 'GET']))
      .toEqual([[art, 'HEAD'], [support, 'GET'], [classic, 'GET']]);
    manager.graphicsVersion = 'originals';
    expect(await prepareLoginGraphics(manager, available)).toBe('originals');
    await initializeGfxV2(manager, []);
    expect(manager._originalArt).toEqual(originals);
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it.each([404, 204, 200, 'offline'])('derives artwork keys without support metadata (%s)', async status => {
    const fetch = vi.fn(async url => {
      if (url === support) {
        if (status === 'offline') throw Error('unreachable');
        if (status === 200) return new Response('<html>', { headers: { 'content-type': 'text/html' } });
        return new Response(null, { status });
      }
      if (url === classic) return Response.json(atlas);
      if (url === art) return Response.json(originals);
      throw Error('Unexpected request: ' + url);
    });
    vi.stubGlobal('fetch', fetch);
    const manager = new assets.constructor();
    manager.graphicsVersion = 'originals';
    manager.landAtlas = { tileW: 44, tileH: 44, tiles: { 3: { page: 0, u: 12, v: 0 } } };
    manager.staticAtlas = { tiles: { 0x400c: { w: 35, h: 78 }, 0x10100: { w: 52, h: 38 } } };
    manager.gumpAtlas = { tiles: { 0xc: { w: 260, h: 237 } } };
    manager.texmapAtlas = { tiles: { 1: { w: 64, h: 64 } } };
    const shardArt = { file: 'shard/house.png' };
    manager._assetOverrides.static.set(12, shardArt);
    await initializeGfxV2(manager, ['gump']);
    const index = await initializeGfxV2(manager);
    expect(index).toMatchObject({ scale: 4, useClassicAtlas: true, finishedAt: 'atlas-abc' });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([support, classic, art]);
    const overrides = manager._assetOverrides;
    expect(overrides.static.get(12)).toBe(shardArt);
    expect(overrides.static.get(0xc100)).toMatchObject({ file: 'gfxv2/ai4x/hd/static/10100.png', width: 52 });
    expect(overrides.gump.get(12)).toMatchObject({ file: 'gfxv2/ai4x/hd/gump/000c.png', height: 237 });
    expect(overrides.land.get(3)).toMatchObject({ file: 'gfxv2/ai4x/hd/land/0003.png', width: 44, height: 44 });
    expect(overrides.texmap.get(1)).toMatchObject({ file: 'gfxv2/ai4x/hd/texmap/0001.png', scale: 4 });
  });

  it('does not offer Originals if the only available atlas has no shards', async () => {
    vi.stubGlobal('fetch', vi.fn(async url => url === classic
      ? Response.json({ ...atlas, shards: {} }) : new Response(null, { status: 404 })));
    expect(await gfxV2Catalog()).toBeNull();
  });

  it('backs off when the native page is missing as well', async () => {
    const manager = new assets.constructor();
    manager.graphicsVersion = 'originals';
    manager._originalsFromClassic = true;
    manager._originalArt = { replacements: {} };
    vi.spyOn(manager, '_loadAtlasPage').mockResolvedValue(null);
    const info = { meta: { page: 2, u: 10, v: 8, w: 42, h: 31, cx: 9, cy: -2 }, frameCount: 1 };
    expect(await manager._loadCustomMobileFrame(info, 123)).toBeNull();
    expect(await manager._loadCustomMobileFrame(info, 123)).toBeNull();
    expect(manager._loadAtlasPage).toHaveBeenCalledTimes(1);
    expect(manager.gfxV2Stats.failures).toBe(1);
    expect(manager._mobileTextures.size).toBe(0);
  });

  it.each(['standalone', 'existing support', 'missing PNG'])(
    'uses authored frames and falls back to the shared atlas on one decode worker (%s)', async mode => {
      const fetch = vi.fn(async url => {
        if (url === support && mode === 'existing support') {
          return Response.json({ format: 'nodeuo.gfxv2', schemaVersion: 1, scale: 4, complete: true });
        }
        if (url === classic) return Response.json(atlas);
        if (url === art) return Response.json(originals);
        if (url.startsWith(file) && mode !== 'missing PNG') {
          return new Response('png', { headers: { 'content-type': 'image/png' } });
        }
        return new Response(null, { status: 404 });
      });
      vi.stubGlobal('fetch', fetch);
      vi.stubGlobal('createImageBitmap', vi.fn(async () => canvas(168, 144)));
      const manager = new assets.constructor();
      manager.graphicsVersion = 'originals';
      manager._decodePool = new AsyncWorkPool(1);
      const meta = { page: 3, u: 9, v: 6, w: 44, h: 35, cx: 22, cy: -1 };
      const frames = [meta, { ...meta, u: 53 }].map(frame => Object.freeze(mode !== 'existing support' ? frame : {
        ...frame, customFile: key.replace('/9-', '/' + frame.u + '-'), customScale: 4,
        originalFile: 'nodeuo-originals-support/original/mobiles/003/unavailable.png',
      }));
      manager.configureMobileAtlas({ bodies: { 1: { actions: { 2: { dirs: { 0: frames } } } } } });
      await initializeGfxV2(manager, []);
      expect(fetch.mock.calls.some(([url]) => url === classic)).toBe(mode !== 'existing support');
      const page = new Texture({ source: new ImageSource({ resource: canvas(128, 128) }) });
      vi.spyOn(manager, '_loadAtlasPageUncached').mockImplementation(async (_, __, pageKey) => {
        manager._atlasPages.set(pageKey, page);
        return page;
      });
      expect(manager.mobileFrameTextureSync(1, 2, 0, 0)).toBeNull();
      await manager.prefetchMobileCycle(1, 2, 0);
      const painted = await manager.mobileFrameTexture(1, 2, 0, 0);
      const fallback = manager.mobileFrameTextureSync(1, 2, 0, 1);
      expect(painted).toMatchObject(mode === 'missing PNG'
        ? { w: 44, h: 35, cx: 22, cy: -1 }
        : { w: 42, h: 36, cx: 5, cy: -2, texture: { _uoGfxV2File: file } });
      expect(fallback).toMatchObject({ w: 44, h: 35, cx: 22, cy: -1, frameCount: 2 });
      expect(fallback.texture.source).toBe(page.source);
      expect(fallback.texture.frame).toMatchObject({ x: 53, y: 6, width: 44, height: 35 });
      expect(manager._loadAtlasPageUncached).toHaveBeenCalledTimes(1);
      expect(fetch.mock.calls.some(([url]) => url.includes('/original/mobiles/'))).toBe(false);
      expect(fetch.mock.calls.some(([url]) => url.includes('/gfxv2/'))).toBe(false);
      expect(manager._atlasPageUseCounts.get('mobiles:3')).toBe(mode === 'missing PNG' ? 2 : 1);
      manager._capCache(manager._mobileTextures, 0);
      expect(manager._atlasPageUseCounts.size).toBe(0);
      expect(page.source.destroyed).toBe(false);
      page.destroy(true);
    });
});
