// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Container, Texture } from 'pixi.js';
import { assets } from '../src/assets/asset-manager.js';
import { world } from '../src/world/world.js';
import { MobileRenderer } from '../src/renderer/mobile-renderer.js';
import { MobileAnimation, Action } from '../src/renderer/mobile-animation.js';
import { TileRenderer } from '../src/renderer/tile-renderer.js';
import { warmArrival } from '../src/renderer/chunk-texture-batch.js';

afterEach(() => vi.restoreAllMocks());

describe('arrival and sprite streaming', () => {
  it.each(['classic', 'originals'])(
    'coalesces repeated cold pose loads in %s without mixing wearer banks',
    async (pack) => {
      const manager = new assets.constructor();
      manager.graphicsVersion = pack;
      manager.configureMobileAtlas({ bodies: {} });
      const gate = Promise.withResolvers();
      const load = vi.spyOn(manager, '_warmMobileCycle').mockReturnValue(gate.promise);
      const jobs = Array.from({ length: 64 }, () => manager.prefetchMobileCycle(469, 23, 1, 400));
      expect(new Set(jobs).size).toBe(1);
      jobs.push(manager.prefetchMobileCycle(469, 23, 1));
      jobs.push(manager.prefetchMobileCycle(469, 23, 1, 401));
      jobs.push(manager.prefetchMobileCycle(469, 24, 1, 400));
      jobs.push(manager.prefetchMobileCycle(469, 23, 2, 400));
      expect(load).toHaveBeenCalledTimes(5);
      expect(manager.mobileFrameStats).toMatchObject({ cycles: 5, sharedCycles: 63 });
      gate.resolve();
      await Promise.all(jobs);
      expect(manager._cycleLoads.size).toBe(0);
      await manager.prefetchMobileCycle(469, 23, 1, 400);
      expect(load).toHaveBeenCalledTimes(6);
    },
  );

  it('discards a cold cycle that completed under a different atlas', async () => {
    const manager = new assets.constructor();
    manager.configureMobileAtlas({ bodies: {} });
    const gate = Promise.withResolvers();
    vi.spyOn(manager, 'ensureMobileBody').mockReturnValue(gate.promise);
    const callback = vi.spyOn(manager, 'mobileFrameTexture').mockResolvedValue(null);
    const before = manager.prefetchMobileCycle(200, 2, 1);
    manager.configureMobileAtlas({ bodies: {} });
    const current = manager.prefetchMobileCycle(200, 2, 1);
    gate.resolve();
    await Promise.all([before, current]);
    expect(callback).toHaveBeenCalledTimes(1);
  });

  it('starts only the final bank when body, facing and mount context change together', async () => {
    const prefetch = vi.spyOn(assets, 'prefetchMobileCycle').mockResolvedValue();
    const animation = new MobileAnimation();
    animation.setBody(400);
    animation.setDirection(4);
    animation.setAction(Action.Walk);
    animation.setContext({ isMounted: true });
    await Promise.resolve();
    expect(prefetch.mock.calls).toEqual([[400, 23, 1]]);
  });

  it('samples shorter hair and clothing cycles by wearer phase without changing native frame lookups', () => {
    const manager = new assets.constructor();
    manager.configureMobileAtlas({
      bodies: {
        469: {
          actions: {
            23: { dirs: { 1: Array.from({ length: 3 }, () => ({ w: 24, h: 60 })) } },
          },
        },
      },
    });
    const sample = (frames) =>
      Array.from({ length: 6 }, (_, i) => manager._mobileFrameMeta(469, 23, 1, i, 400, frames).frame);
    expect(sample(6)).toEqual([0, 0, 1, 1, 2, 2]);
    expect(sample(3)).toEqual([0, 1, 2, 0, 1, 2]);
    expect(sample(undefined)).toEqual([0, 1, 2, 0, 1, 2]);
  });

  it('locks the horse gait to the rider after a cold turn and a freeze', () => {
    const rider = new MobileAnimation(),
      horse = new MobileAnimation();
    Object.assign(rider, { _frameCount: 5, frame: 3, _frameAt: 0.04 });
    Object.assign(horse, { _frameCount: 5, frame: 0, _currentTex: {} });
    horse.followStride(rider);
    expect(horse).toMatchObject({ frame: 3, _frameAt: 0.04, _currentTex: null });
    horse._frameCount = 10;
    horse.followStride(rider);
    expect(horse.frame).toBe(6);
    rider.frozen = true;
    horse.followStride(rider);
    expect(horse.frame).toBe(0);
  });

  it.each(['classic', 'originals'])(
    'warms a whole rider while the body is cold in %s and drops incompatible art',
    async (pack) => {
      const old = assets.graphicsVersion,
        player = world.player;
      assets.graphicsVersion = pack;
      const renderer = new MobileRenderer(new Container());
      const mob = (world.player = Object.assign(world.ensureMobile(0x1712), {
        body: 400,
        map: 1,
        direction: 4,
        isPlayer: true,
      }));
      const cold = new Set([400]);
      const texture = new Texture({ source: Texture.WHITE.source });
      const prefetch = vi.spyOn(assets, 'prefetchMobileCycle').mockResolvedValue();
      vi.spyOn(assets, 'resolveEquipAnim').mockImplementation((body, itemId, hue) => ({
        animBody: itemId,
        hue,
      }));
      vi.spyOn(assets, 'mobileActionExists').mockReturnValue(true);
      vi.spyOn(assets, 'mobileFrameTextureSync').mockImplementation((id) =>
        cold.has(id) ? null : { texture, w: 24, h: 60, cx: 12, cy: -4, frameCount: 5 },
      );
      try {
        for (const [layer, itemId] of [
          [11, 538],
          [13, 513],
          [25, 0x3e9f],
        ]) {
          world.equipOnMobile(mob, layer, { serial: 0x40001700 + layer, itemId, hue: 0 });
        }
        renderer.update(0, 1000);
        expect(prefetch).toHaveBeenCalledWith(538, 25, 1, 400);
        expect(prefetch).toHaveBeenCalledWith(513, 25, 1, 400);
        expect(prefetch.mock.calls.some(([id]) => id === 200)).toBe(true);
        cold.clear();
        renderer.update(0, 1016);
        const sprite = renderer.sprites.get(mob.serial);
        expect(sprite._mountSprite.visible).toBe(true);
        expect(sprite._equipSprites.get(11).visible).toBe(true);
        mob.body = 200;
        cold.add(200);
        renderer.update(0, 1032);
        expect(sprite._sprite.visible).toBe(false);
        expect(sprite._mountSprite).toBeNull();
        expect(sprite._equipSprites.size).toBe(0);
        cold.clear();
        renderer.update(0, 1048);
        expect(sprite._sprite.visible).toBe(true);
        await Promise.resolve();
      } finally {
        renderer.destroy();
        for (const layer of [11, 13, 25]) world.unequipFromMobile(mob, layer);
        world.removeEntity(mob.serial);
        world.player = player;
        assets.graphicsVersion = old;
        texture.destroy(false);
      }
    },
  );

  it('bounds destination work, respects map edges and ignores an abandoned destination', async () => {
    const manager = {
      mapMeta: { blocksWide: 8, blocksTall: 8 },
      fetchBlock: vi.fn(),
      fetchStatics: vi.fn(async () => Array.from({ length: 20 }, (_, i) => ({ id: 100 + i }))),
      staticTexture: vi.fn(async () => ({})),
    };
    await warmArrival(
      manager,
      16,
      16,
      () => false,
      (id) => id,
    );
    expect(manager.fetchBlock).toHaveBeenCalledTimes(9);
    expect(manager.fetchStatics).toHaveBeenCalledTimes(4);
    expect(manager.staticTexture).toHaveBeenCalledTimes(8);
    manager.fetchBlock.mockClear();
    manager.fetchStatics.mockClear();
    await warmArrival(
      manager,
      0,
      0,
      () => true,
      (id) => id,
    );
    expect(manager.fetchBlock).toHaveBeenCalledTimes(4);
    expect(manager.fetchStatics).toHaveBeenCalledTimes(1);
    expect(manager.staticTexture).toHaveBeenCalledTimes(8);
  });

  it('releases old population slots on teleport without counting late completions against new work', async () => {
    const renderer = new TileRenderer(new Container());
    const old = Promise.withResolvers(),
      next = Promise.withResolvers();
    const chunk = (x, gate) => ({
      cx: x,
      cy: x,
      populate: () => gate.promise,
      destroy() {
        this._destroyed = true;
      },
    });
    const before = chunk(1, old),
      after = chunk(50, next);
    try {
      renderer._maxChunkPopulates = 1;
      renderer.visuals.set((1 << 16) | 1, before);
      renderer._chunkPopulateQueue.push(before);
      renderer._drainChunkPopulateQueue();
      expect(renderer._chunkPopulateActive).toBe(1);
      renderer._evictDistantChunksHard(400, 400, 20);
      expect(renderer._chunkPopulateActive).toBe(0);
      renderer.visuals.set((50 << 16) | 50, after);
      renderer._chunkPopulateQueue.push(after);
      renderer._drainChunkPopulateQueue();
      old.resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(renderer._chunkPopulateActive).toBe(1);
      next.resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(renderer._chunkPopulateActive).toBe(0);
    } finally {
      renderer.destroy();
    }
  });

  it('reuses one prepared wall texture across an entire multi without per-piece shimmer', async () => {
    const renderer = new TileRenderer(new Container());
    const texture = new Texture({ source: Texture.WHITE.source });
    vi.spyOn(assets, 'multiTiles').mockReturnValue(
      Array.from({ length: 80 }, (_, x) => ({
        id: 0x80,
        x,
        y: 1,
        z: 2,
        visible: true,
      })),
    );
    const art = vi.spyOn(assets, 'staticTextureSync').mockReturnValue(texture);
    const shimmer = vi.spyOn(renderer, '_playItemSpawnShimmer');
    try {
      await renderer._mountItem({ serial: 0x40000001, multiId: 1, x: 10, y: 10, z: 2, hue: 0 });
      expect(art).toHaveBeenCalledTimes(1);
      expect(shimmer).not.toHaveBeenCalled();
      expect(renderer.items.get(0x40000001).children.map((sp) => sp._worldX)).toEqual(
        Array.from({ length: 80 }, (_, i) => i + 10),
      );
    } finally {
      renderer.destroy();
      texture.destroy(false);
    }
  });
});
