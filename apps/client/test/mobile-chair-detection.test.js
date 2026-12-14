// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { assets } from '../src/assets/asset-manager.js';
import { detectChairUnder } from '../src/renderer/mobile-renderer.js';

describe('mobile sitting on cached statics', () => {
  const facet = 2;
  const blocksTall = 4;
  const block = 1 * blocksTall + 2;
  const mobile = { x: 12, y: 21, z: 0 };
  const cache = new Map();
  let saved;

  beforeEach(() => {
    saved = {
      slot: assets._facets[facet],
      facet: assets.currentFacet,
      metadata: assets.staticsMeta,
      data: assets._staticsData,
    };
    const staticsMeta = { blocksWide: 4, blocksTall };
    assets.currentFacet = facet;
    assets.staticsMeta = staticsMeta;
    assets._staticsData = null;
    assets._facets[facet] = {
      staticsMeta,
      staidx: new Uint8Array(4 * blocksTall * 8),
      staticsRangeReady: true,
      staticsData: null,
      staticCache: cache,
    };
  });

  afterEach(() => {
    assets._facets[facet] = saved.slot;
    assets.currentFacet = saved.facet;
    assets.staticsMeta = saved.metadata;
    assets._staticsData = saved.data;
    cache.clear();
  });

  it('uses the decoded chair from a warmed byte-range block', () => {
    cache.set(block, [{ id: 0x0b4e, x: 4, y: 5, z: 0 }]);
    expect(detectChairUnder(mobile)).toBe(true);
    expect(detectChairUnder({ ...mobile, y: 20 })).toBe(false);
  });

  it('skips unloaded blocks and smith props', () => {
    expect(detectChairUnder(mobile)).toBe(false);
    for (const id of [0x0fb4, 0x0fb7, 0x0fb8, 0x0fb9]) {
      cache.set(block, [{ id, x: 4, y: 5, z: 0 }]);
      expect(detectChairUnder(mobile)).toBe(false);
    }
  });
});
