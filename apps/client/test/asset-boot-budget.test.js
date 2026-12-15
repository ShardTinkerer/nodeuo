// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assets } from '../src/assets/asset-manager.js';
import { fetchJson, fetchJsonOptional, fetchJsonVerified } from '../src/assets/asset-fetch.js';

vi.mock('../src/assets/asset-fetch.js', async (original) => ({
  ...(await original()),
  fetchJson: vi.fn(),
  fetchJsonOptional: vi.fn(),
  fetchJsonVerified: vi.fn(),
}));
vi.mock('../src/renderer/light-points.js', () => ({ configurePointLightArt: vi.fn() }));

afterEach(() => vi.resetAllMocks());

// Use the same shard boundaries as an extracted Classic atlas. Fixtures
// exercise the manager's actual deduplication, verification and frame lookup.
function classicManager() {
  const manager = new assets.constructor();
  manager.graphicsVersion = 'classic';
  const shards = {};
  const groups = {};
  for (const body of [9, 226, 400, 401, 545, 970]) {
    const group = Math.floor(body / 64);
    const bodies = (groups[group] ??= {});
    bodies[body] = { actions: { 2: { dirs: { 0: [{ w: 20, h: 30, page: 0 }] } } } };
  }
  for (let i = 0; i < 16; i++) shards[i] = { file: `bank-${i}.json` };
  fetchJsonVerified.mockImplementation(async (url) => {
    const group = Number(url.match(/bank-(\d+)/)[1]);
    return { schemaVersion: 1, group, shardSize: 64, bodies: groups[group] ?? {} };
  });
  manager.configureMobileAtlas({ shardSize: 64, shards, bodies: {}, aliases: { 524: { trueBody: 545 } } });
  return manager;
}

describe('Classic world entry requests', () => {
  it('keeps the player and wearables off the animal bank while resolving aliases', async () => {
    const manager = classicManager();
    await Promise.all([
      manager.ensureMobileBody(400),
      manager.ensureMobileBody(401),
      manager.ensureMobileBody(524, true),
    ]);
    expect(fetchJsonVerified.mock.calls.map(([url]) => url)).toEqual([
      '/assets/bank-6.json',
      '/assets/bank-8.json',
    ]);
    expect(manager._mobileFrameMeta(400, 2, 0, 0).realBody).toBe(400);
    expect(manager._mobileFrameMeta(524, 2, 0, 0, true).realBody).toBe(545);
    expect(manager._mobileFrameMeta(525, 2, 0, 0, true)).toBeNull();
  });

  it.each([
    [199, 9],
    [300, 226],
    [402, 970],
  ])('preserves the fallback frame for body %i', async (body, expected) => {
    const manager = classicManager();
    await manager.ensureMobileBody(body);
    expect(manager._mobileFrameMeta(body, 2, 0, 0).realBody).toBe(expected);
    expect(manager.mobileShardStats.loaded).toBe(2);
  });

  it('overlaps lights with world manifests and reuses the loaded character palette', async () => {
    const manager = new assets.constructor();
    manager.graphicsVersion = 'classic';
    const hues = { count: 42 };
    manager.huesMeta = hues;
    manager.huesTexture = {};
    let finish;
    const blocked = new Promise((resolve) => {
      finish = resolve;
    });
    fetchJson.mockImplementation(async (path) =>
      path === '/assets/tiledata.json' ? blocked : { tiles: {} },
    );
    const lights = { entries: [] };
    fetchJsonOptional.mockImplementation(async (path) => (path === '/assets/lights.json' ? lights : null));
    const entering = manager.init();
    expect(fetchJson).toHaveBeenCalledWith('/assets/tiledata.json');
    expect(fetchJsonOptional).toHaveBeenCalledWith('/assets/lights.json');
    expect(fetchJson).not.toHaveBeenCalledWith('/assets/hues.json');
    finish({ statics: [] });
    await entering;
    expect(manager.huesMeta).toBe(hues);
    expect(manager.lights).toBe(lights);
  });
});
