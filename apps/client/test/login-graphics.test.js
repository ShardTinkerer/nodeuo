import { afterEach, describe, expect, it, vi } from 'vitest';
import { initializeLogin } from '../src/assets/asset-initialization.js';
import { initializeGfxV2 } from '../src/assets/gfxv2.js';
import { originalsStatus, prepareLoginGraphics, probeLoginGraphics } from '../src/assets/login-graphics.js';
import { LoginScene, LoginSteps } from '../src/scenes/login-scene.js';
import { assets } from '../src/assets/asset-manager.js';
import { net } from '../src/net/net-client.js';

const artPath = '/custom/nodeuo-originals/index.json';
const supportPath = '/assets/nodeuo-originals-support/index.json';
const catalog = { schemaVersion: 1, format: 'nodeuo.gfxv2', complete: true, scale: 4, finishedAt: 'v1' };
const art = { schemaVersion: 2, format: 'nodeuo.original-art', updatedAt: 'v1', shards: { first: {} } };
const headers = { 'content-type': 'application/json; charset=utf-8', etag: '"art-v1"' };
const head = () => new Response(null, { headers });

function installPack(index = art) {
  const fetcher = vi.fn(async (path, opts) => {
    if (path === artPath) return opts.method === 'HEAD' ? head() : Response.json(index);
    if (path === supportPath) return Response.json(catalog);
    throw new Error(`Unexpected request for ${path}`);
  });
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('optional login graphics', () => {
  it('shares a pending Originals read between an explicit choice and login and reports the publication', async () => {
    const fetcher = installPack({ ...art, updatedAt: '2026-03-16T12:06:00Z' });
    const manager = { graphicsVersion: 'originals' };
    const probe = await probeLoginGraphics();
    const result = await Promise.all([prepareLoginGraphics(manager, probe), prepareLoginGraphics(manager, probe)]);
    expect(result).toEqual(['originals', 'originals']);
    expect(originalsStatus(manager)).toBe('Originals v2 · 2026-03-16 12:06 UTC');
    expect(fetcher.mock.calls.filter(([url, opts]) => url === artPath && opts.method !== 'HEAD')).toHaveLength(1);
  });

  it.each([
    ['missing', { status: 404 }],
    ['not installed', { status: 204 }],
    ['HTML app shell', { headers: { 'content-type': 'text/html' } }],
    ['missing MIME', {}],
    ['empty index', { headers: { ...headers, 'content-length': '0' } }],
  ])('skips support and auxiliary requests for a %s response', async (_label, init) => {
    const fetcher = vi.fn(async () => new Response(null, init));
    vi.stubGlobal('fetch', fetcher);
    vi.stubGlobal('localStorage', { setItem: vi.fn() });
    const manager = { graphicsVersion: 'originals', cursorsManifest: false };
    await initializeLogin(manager);
    expect(await manager._loginGraphicsProbe).toBeNull();
    expect(manager.graphicsVersion).toBe('classic');
    expect(localStorage.setItem).toHaveBeenCalledWith('uo.graphicsVersion', 'classic');
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(artPath, expect.objectContaining({ method: 'HEAD' }));
  });

  it('does not delay the login form or wait forever for an optional server', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    const manager = { graphicsVersion: 'originals', cursorsManifest: false };
    await initializeLogin(manager);
    expect(manager._loginReady).toBe(true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(await manager._loginGraphicsProbe).toBeNull();
    expect(manager.graphicsVersion).toBe('classic');
  });

  it('handles a quick double-submit during detection with one Classic login', async () => {
    const stored = vi.fn();
    vi.stubGlobal('localStorage', { setItem: stored });
    vi.stubGlobal('location', { protocol: 'http:' });
    vi.spyOn(net, 'connect').mockResolvedValue();
    vi.spyOn(net, 'send').mockReturnValue(true);
    const scene = new LoginScene({});
    const field = { remove: vi.fn() };
    const values = { '#m-host': 'localhost', '#m-port': '2593', '#m-account': 'Example', '#m-password': 'test' };
    scene._panel = { querySelector: key => key === '#m-graphics-choice' ? field : { value: values[key] } };
    scene._setStep = vi.fn();
    assets.graphicsVersion = 'originals';
    assets._loginGraphicsProbe = Promise.resolve(null);
    try {
      await Promise.all([scene._showGraphicsChoice(scene._panel), scene._doConnect(), scene._doConnect()]);
      expect(net.connect).toHaveBeenCalledOnce();
      expect(scene._setStep).toHaveBeenLastCalledWith(LoginSteps.VerifyingAccount);
      expect(field.remove).toHaveBeenCalledOnce();
      expect(assets.graphicsVersion).toBe('classic');
      expect(stored).toHaveBeenCalledWith('uo.graphicsVersion', 'classic');
    } finally {
      assets.graphicsVersion = 'classic';
      assets._loginGraphicsProbe = null;
    }
  });

  it('checks headers for Classic and shares one full index with creation, world and reconnect', async () => {
    const fetcher = installPack();
    const manager = { graphicsVersion: 'classic', cursorsManifest: false };
    await initializeLogin(manager);
    expect(await manager._loginGraphicsProbe).toMatchObject({ catalog });
    expect(fetcher.mock.calls.map(([path, opts]) => [path, opts.method ?? 'GET']))
      .toEqual([[artPath, 'HEAD'], [supportPath, 'GET']]);
    manager.graphicsVersion = 'originals';
    expect(await prepareLoginGraphics(manager, manager._loginGraphicsProbe)).toBe('originals');
    await initializeGfxV2(manager, []);
    await initializeGfxV2(manager, []);
    expect(manager._originalArt).toEqual(art);
    expect(await prepareLoginGraphics(manager)).toBe('originals');
    expect(fetcher.mock.calls.filter(([path, opts]) => path === artPath && opts.method !== 'HEAD')).toHaveLength(1);
  });

  it('does not cache a malformed art catalog behind valid headers', async () => {
    installPack({ ...art, shards: {} });
    const manager = { graphicsVersion: 'originals' };
    expect(await prepareLoginGraphics(manager)).toBe('classic');
    expect(manager._originalArtPromise).toBeUndefined();
    installPack();
    expect(await prepareLoginGraphics(manager)).toBe('originals');
  });

  it('reloads stale graphics before reusing a previous world', async () => {
    const fetcher = installPack();
    const manager = { graphicsVersion: 'originals', _gfxV2Revision: 'old' };
    expect(await prepareLoginGraphics(manager)).toBe('reload');
    expect(fetcher).toHaveBeenCalledTimes(2);
    manager._gfxV2Revision = catalog.finishedAt;
    manager._originalArt = { ...art, updatedAt: 'old' };
    expect(await prepareLoginGraphics(manager)).toBe('reload');
  });

  it('silently accepts an offline installation without changing Classic', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    expect(await probeLoginGraphics()).toBeNull();
  });
});
