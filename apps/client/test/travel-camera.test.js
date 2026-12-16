import { afterEach, describe, expect, it, vi } from 'vitest';
import { Camera } from '../src/renderer/camera.js';
import { LensZoom } from '../src/renderer/field-layout.js';
import { aheadChunks, strideLead } from '../src/renderer/stream-health.js';
import { TileRenderer } from '../src/renderer/tile-renderer.js';
import { assets } from '../src/assets/asset-manager.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('travel lens', () => {
  it('changes direction from a director shot without jumping back to normal zoom', () => {
    const camera = new Camera();
    camera.zoom = 55 / 22;
    camera.zoomIn();
    expect(camera.zoom).toBe(3);
    camera.zoom = 14 / 22;
    camera.zoomOut();
    expect(camera.zoom).toBe(0.5);
  });
  it('keeps overlapping wheel transitions on a whole-pixel grid and honors reduced motion', () => {
    const camera = new Camera();
    const lens = new LensZoom(camera);
    lens.step(1, true, 0);
    lens.step(1, true, 50);
    expect(camera.zoom).toBeGreaterThan(1);
    let previous = camera.zoom;
    for (let now = 51; now < 340; now += 7) {
      lens.tick(now, true);
      expect(camera.zoom).toBeGreaterThanOrEqual(previous);
      expect(camera.zoom * 22).toBeCloseTo(Math.round(camera.zoom * 22));
      previous = camera.zoom;
    }
    expect(camera.zoom).toBe(1.5);
    lens.step(-1, true, 400);
    lens.tick(401, false);
    expect(camera.zoom).toBe(28 / 22);
    expect(lens.target).toBeNull();
  });
});

describe('adaptive data prefetch', () => {
  const previous = { x: 100, y: 100, facet: 1 };
  const player = { x: 101, y: 100, offsetStartAt: 1000, offsetEndAt: 1100 };
  const view = { viewW: 880, viewH: 440, zoom: 1 };
  it.each([
    [100, 4],
    [200, 2],
    [400, 1],
    [800, 1],
  ])('projects an active %i ms step into the leading edge', (duration, tiles) => {
    const lead = strideLead(previous, { ...player, offsetEndAt: 1000 + duration }, 1, 1020, view);
    expect(lead.tiles).toBe(tiles);
    expect(lead.reach).toBe(10 + 2 + tiles);
    const diagonal = strideLead(previous, { ...player, y: 101, offsetEndAt: 1000 + duration }, 1, 1020, view);
    expect(diagonal.reach).toBe(5 + 2 + tiles);
    const chunks = aheadChunks(previous, 101, 100, 1, lead.reach, 100, 100, tiles >= 3);
    expect(chunks.length).toBe(tiles >= 3 ? 6 : 3);
  });
  it('ignores a stationary player, a rewind, a facet change and a teleport', () => {
    expect(strideLead(previous, { ...player, x: 100 }, 1, 1020, view)).toBeNull();
    expect(strideLead(previous, player, 1, 1100, view)).toBeNull();
    expect(strideLead(previous, player, 0, 1020, view)).toBeNull();
    expect(strideLead(previous, { ...player, x: 111 }, 1, 1020, view)).toBeNull();
  });
  function harness() {
    const tasks = [];
    const renderer = Object.create(TileRenderer.prototype);
    Object.assign(renderer, {
      visuals: new Map(),
      _prefetchDataKeys: new Set(),
      _prefetchEpoch: 0,
      _streamFrameEma: 16,
      _streamScheduler: { schedule: (_key, run) => tasks.push(run) },
    });
    const block = vi.spyOn(assets, 'fetchBlock').mockResolvedValue(null);
    const statics = vi.spyOn(assets, 'fetchStatics').mockResolvedValue([]);
    return { renderer, tasks, block, statics };
  }
  it('bounds async reads separately from the CPU scheduler, reserving room for movement', async () => {
    const { renderer, tasks, statics } = harness();
    for (let i = 0; i < 10; i++) renderer._scheduleDataPrefetch(i, 1, 3);
    for (let i = 0; i < 10; i++) renderer._scheduleDataPrefetch(i, 2, 2);
    for (const run of tasks) run();
    expect(statics).toHaveBeenCalledTimes(4);
    expect(renderer._prefetchInFlight).toBe(4);
    await Promise.resolve();
    await Promise.resolve();
    expect(renderer._prefetchInFlight).toBe(0);
    expect(renderer._prefetchWaiting.size).toBe(12);
    expect(renderer._scheduleDataPrefetch(9, 2, 2)).toBe(true);
    renderer._resumePrefetch();
    expect(renderer._prefetchWaiting.size).toBe(11);
    tasks.at(-1)();
    expect(statics).toHaveBeenCalledTimes(5);
    renderer._invalidatePrefetch();
    expect(renderer._prefetchWaiting.size).toBe(0);
  });
  it('drops stale and over-budget hints without suppressing a later retry', () => {
    const { renderer, tasks, block } = harness();
    renderer._scheduleDataPrefetch(4, 4, 2);
    renderer._invalidatePrefetch();
    tasks[0]();
    renderer._scheduleDataPrefetch(4, 4, 2);
    renderer._streamFrameEma = 28;
    tasks[1]();
    expect(block).not.toHaveBeenCalled();
    expect(renderer._scheduleDataPrefetch(4, 4, 2)).toBe(true);
  });
});
