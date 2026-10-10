// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { graphicsVersion, gfxV2Catalog, initializeGfxV2, loadGfxV2Texture, disposeGfxV2Texture, imagegenReplacement } from '../src/assets/gfxv2.js';
import { fetchJson } from '../src/assets/asset-fetch.js';
import { loadCustomMobileFrame } from '../src/assets/asset-overrides.js';
import { imagegenShardKey, validImagegenShardPath } from '../src/assets/gfxv2-imagegen-index.js';

vi.mock('../src/assets/asset-fetch.js', () => ({ fetchJson: vi.fn() }));
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); localStorage.clear(); });
const catalog = { schemaVersion: 1, format: 'nodeuo.gfxv2', complete: true, metadata: { static: 'gfxv2/meta/static.json' } };
const respond = (body) => vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true,
  headers: new Headers({ 'content-type': 'application/json' }), json: async () => body })));
describe('GFX v2 selection and metadata', () => {
  it('keeps extended art IDs separate from low IDs and supports their shard paths', () => {
    expect(imagegenShardKey('gfxv2/ai4x/hd/static/100ff.png')).toBe('static/100');
    expect(imagegenShardKey('gfxv2/ai4x/hd/static/1001.png')).toBe('static/10');
    expect(imagegenShardKey('gfxv2/ai4x/hd/mobiles/049/1105-3584-25-72.png')).toBe('mobiles/049');
    expect(validImagegenShardPath('/custom/gfxv2/imagegen-library/manifests/static-100-aaaaaaaaaaaaaaaa.json')).toBe(true);
    const buckets = { '049': 64 };
    const key = imagegenShardKey('gfxv2/ai4x/hd/mobiles/049/1105-3584-25-72.png', buckets);
    expect(key).toMatch(/^mobiles\/049-[a-f0-9]{2}$/);
    expect(validImagegenShardPath(`/custom/gfxv2/imagegen-library/manifests/${key.replace('/', '-')}-aaaaaaaaaaaaaaaa.json`)).toBe(true);
    expect(imagegenShardKey('gfxv2/ai4x/hd/mobiles/049/1105-3584-25-72.png', { '049': 3 })).toBeNull();
  });
  it('fetches only the small Imagegen index at initialization and shares demanded shard requests', async () => {
    const source = 'gfxv2/ai4x/hd/static/4001.png', second = 'gfxv2/ai4x/hd/static/4002.png';
    const path = '/custom/gfxv2/imagegen-library/manifests/static-40-aaaaaaaaaaaaaaaa.json';
    const index = { schemaVersion: 2, format: 'nodeuo.imagegen-library', shards: {
      'static/40': { file: path, count: 2 },
      'land/00': { file: '/custom/gfxv2/imagegen-library/manifests/land-00-bbbbbbbbbbbbbbbb.json', count: 1 },
    } };
    const replacement = { file: '/custom/gfxv2/imagegen-library/static/version-4x.png', w: 2, h: 3, scale: 4 };
    const fetch = vi.fn(async url => ({ ok: true, headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => url === '/assets/gfxv2/index.json' ? catalog
        : url === '/custom/gfxv2/imagegen-library/index.json' ? index
          : { schemaVersion: 1, format: 'nodeuo.imagegen-shard', key: 'static/40', replacements: { [source]: replacement, [second]: replacement } },
    }));
    vi.stubGlobal('fetch', fetch);
    const manager = { graphicsVersion: 'gfxv2' };
    await initializeGfxV2(manager, []);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/assets/gfxv2/index.json', '/custom/gfxv2/imagegen-library/index.json']);
    expect(await Promise.all([imagegenReplacement(manager, source), imagegenReplacement(manager, second)]))
      .toEqual([replacement, replacement]);
    await imagegenReplacement(manager, source);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/assets/gfxv2/index.json', '/custom/gfxv2/imagegen-library/index.json', path]);
  });
  it('bounds metadata residency while visiting many different art shards', async () => {
    const shards = {}, keys = new Map();
    for (let number = 0x40; number < 0x68; number++) {
      const hex = number.toString(16), key = `static/${hex}`;
      const file = `/custom/gfxv2/imagegen-library/manifests/static-${hex}-aaaaaaaaaaaaaaaa.json`;
      shards[key] = { file, count: 1 }; keys.set(file, key);
    }
    const fetch = vi.fn(async file => ({ ok: true, headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ schemaVersion: 1, format: 'nodeuo.imagegen-shard', key: keys.get(file), replacements: {} }),
    }));
    vi.stubGlobal('fetch', fetch);
    const manager = { _gfxV2ImagegenArt: { schemaVersion: 2, shards } };
    for (let number = 0x40; number < 0x68; number++) await imagegenReplacement(manager, `gfxv2/ai4x/hd/static/${number.toString(16)}00.png`);
    expect(manager._gfxV2ImagegenShards.size).toBe(32);
    expect(manager._gfxV2ImagegenShardLoads.size).toBe(0);
    await imagegenReplacement(manager, 'gfxv2/ai4x/hd/static/4000.png');
    expect(fetch).toHaveBeenCalledTimes(41);
    expect(manager._gfxV2ImagegenShards.size).toBe(32);
  });
  it('ignores unsafe or mismatched art shards and avoids repeated failed requests', async () => {
    const source = 'gfxv2/ai4x/hd/static/4001.png';
    const fetch = vi.fn(async () => ({ ok: true, headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ schemaVersion: 1, format: 'nodeuo.imagegen-shard', key: 'static/41', replacements: { [source]: {} } }),
    }));
    vi.stubGlobal('fetch', fetch);
    const manager = { _gfxV2ImagegenArt: { schemaVersion: 2, shards: { 'static/40': { file: '/custom/../../unsafe.json' } } } };
    expect(await imagegenReplacement(manager, source)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    manager._gfxV2ImagegenArt.shards['static/40'].file = '/custom/gfxv2/imagegen-library/manifests/static-40-aaaaaaaaaaaaaaaa.json';
    await Promise.all(Array.from({ length: 20 }, () => imagegenReplacement(manager, source)));
    expect(await imagegenReplacement(manager, source)).toBeUndefined();
    expect(fetch).toHaveBeenCalledOnce();
  });
  it('loads an accepted Imagegen frame without changing its logical size or requiring new animation metadata', async () => {
    const source = 'gfxv2/ai4x/hd/mobiles/001/frame.png';
    const canvas = document.createElement('canvas'); canvas.width = 8; canvas.height = 12;
    canvas.close = vi.fn();
    vi.stubGlobal('createImageBitmap', vi.fn(async () => canvas));
    const fetch = vi.fn(async () => new Response(new Blob(['image']), { headers: { 'content-type': 'image/png' } }));
    vi.stubGlobal('fetch', fetch);
    const manager = { _gfxV2Revision: 'source-revision', _gfxV2ImagegenArt: { replacements: {
      [source]: { file: '/custom/gfxv2/imagegen-library/mobiles/frame-hash-4x.png', w: 2, h: 3, scale: 4 },
    } }, gfxV2Stats: { requests: 0, decoded: 0, liveTextures: 0, liveBytes: 0, peakBytes: 0 } };
    const texture = await loadGfxV2Texture(manager, source, { scale: 4, width: 2, height: 3 });
    expect(fetch.mock.calls[0][0]).toContain('/custom/gfxv2/imagegen-library/mobiles/frame-hash-4x.png');
    expect(texture.width).toBe(2); expect(texture.height).toBe(3);
    expect(texture.source.resolution).toBe(4);
    disposeGfxV2Texture(manager, texture);
    expect(canvas.close).toHaveBeenCalledOnce();
    expect(manager.gfxV2Stats.liveBytes).toBe(0);
  });
  it('limits missing animation retries across render frames and retries after the delay', async () => {
    vi.useFakeTimers(); vi.setSystemTime(10000);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetch = vi.fn(async () => new Response('', { status: 404 })); vi.stubGlobal('fetch', fetch);
    const manager = { gfxV2Stats: { requests: 0, failures: 0 }, _mobileTextures: new Map(),
      _customMobileTextureLoads: new Map(), _gfxV2RetryAt: new Map(), _decodePool: { run: (_, task) => task() } };
    const info = { meta: { customScale: 4, customFile: 'gfxv2/ai4x/hd/mobiles/missing.png', w: 26, h: 60 } };
    await loadCustomMobileFrame(manager, info, '400:0:0:0', 512);
    await Promise.all(Array.from({ length: 60 }, () => loadCustomMobileFrame(manager, info, '400:0:0:0', 512)));
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.setSystemTime(16000);
    await loadCustomMobileFrame(manager, info, '400:0:0:0', 512);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('rejects an HTML fallback served with HTTP 200 instead of decoding it as a sprite', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<!doctype html><title>Client</title>',
      { headers: { 'content-type': 'text/html' } })));
    const decode = vi.fn(); vi.stubGlobal('createImageBitmap', decode);
    const manager = { gfxV2Stats: { requests: 0 } };
    await expect(loadGfxV2Texture(manager, 'gfxv2/ai4x/hd/gump/000c.png',
      { scale: 4, width: 260, height: 237 })).rejects.toThrow(/missing or invalid content type.*000c.png/);
    expect(decode).not.toHaveBeenCalled();
  });
  it('defaults to Classic and persists a valid graphics choice', () => {
    expect(graphicsVersion()).toBe('classic');
    localStorage.setItem('uo.graphicsVersion', 'gfxv2'); expect(graphicsVersion()).toBe('gfxv2');
    localStorage.setItem('uo.graphicsVersion', 'unknown'); expect(graphicsVersion()).toBe('classic');
  });
  it('does not offer a partial build', async () => {
    respond({ ...catalog, complete: false }); expect(await gfxV2Catalog()).toBeNull();
    respond(catalog); expect(await gfxV2Catalog()).toMatchObject({ complete: true });
  });
  it.each(['missing', 'incomplete', 'offline'])('restores Classic when a remembered GFX v2 pack is %s', async state => {
    localStorage.setItem('uo.graphicsVersion', 'gfxv2');
    vi.stubGlobal('fetch', vi.fn(async () => {
      if (state === 'offline') throw new Error('offline');
      return new Response(JSON.stringify({ ...catalog, complete: false }), {
        status: state === 'missing' ? 404 : 200,
        headers: { 'content-type': 'application/json' },
      });
    }));
    const manager = { graphicsVersion: graphicsVersion() };
    expect(await initializeGfxV2(manager, ['gump'])).toBeNull();
    expect(manager.graphicsVersion).toBe('classic');
    expect(localStorage.getItem('uo.graphicsVersion')).toBe('classic');
    expect(manager._gfxV2KindLoads).toBeUndefined();
  });
  it('maps local static IDs without changing logical size or overriding custom shard art', async () => {
    respond(catalog);
    fetchJson.mockResolvedValue({ tiles: { 16396: { file: 'gfxv2/hd/static/400c.png', w: 45, h: 74, scale: 2 } } });
    const manager = { graphicsVersion: 'gfxv2', _assetOverrides: { static: new Map() } };
    await initializeGfxV2(manager, ['static']);
    expect(manager._assetOverrides.static.get(12)).toMatchObject({ width: 45, height: 74, scale: 2, gfxV2: true });
    manager._assetOverrides.static.set(12, { file: 'custom/unique.png', width: 9, height: 9 });
    await initializeGfxV2(manager, ['static']);
    expect(manager._assetOverrides.static.get(12).file).toBe('custom/unique.png');
  });
  it('loads the artistic 4x paperdoll at its original logical size and versions metadata cache', async () => {
    respond({ ...catalog, scale: 4, finishedAt: 'revision-4x', metadata: { gump: 'gfxv2/ai4x/meta/gump.json' } });
    fetchJson.mockResolvedValue({ tiles: { 12: { file: 'gfxv2/ai4x/hd/gump/000c.png', w: 260, h: 237, scale: 4 } } });
    const manager = { graphicsVersion: 'gfxv2', _assetOverrides: { gump: new Map() } };
    await initializeGfxV2(manager, ['gump']);
    expect(manager._assetOverrides.gump.get(12)).toMatchObject({
      file: '/custom/gfxv2/paperdoll-male-v2-4x.png', width: 260, height: 237, scale: 4,
    });
    expect(fetchJson).toHaveBeenCalledWith('/assets/gfxv2/ai4x/meta/gump.json?v=revision-4x');
  });
});
