import { describe, it, expect, vi } from 'vitest';
import { bus } from '../src/core/event-bus.js';
import { sampleNeighbourhood, samplePeople } from '../src/renderer/diorama-model.js';
import { createSceneryBuilder } from '../src/renderer/diorama-mesh.js';
import { createSceneStream } from '../src/renderer/diorama-stream.js';
import { changedRange, visibleGroups } from '../src/renderer/diorama-visibility.js';
import { cameraFrame, qualityProfile } from '../src/renderer/diorama-gl.js';
import { terrainField } from '../src/renderer/diorama-ground.js';

function setup() {
  const player = { x: 80, y: 80, z: 0, serial: 1, body: 400 };
  const world = { player, items: new Map(), mapId: 1, _itemSpatialRevision: 0 };
  const assets = {
    tiledata: { land: { 3: { name: 'grass' } }, statics: { 0xb20: { name: 'lamp post' } } },
    landAt: (x, y) => ({ id: 3, z: (x + y) % 4 }),
    staticsAt: () => [],
  };
  return { player, world, assets };
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

describe('Sustained 3D travel', () => {
  it('reuses the overlapping rectangle, with exact height and facet isolation', () => {
    const { world, player, assets } = setup();
    const sample = (previous, stats) =>
      sampleNeighbourhood({}, world, assets, 25, null, { includePeople: false, previous, stats });
    const first = sample();
    player.x += 4;
    player.y += 1;
    const stats = { landHits: 0, landReads: 0 };
    const next = sample(first, stats);
    expect(stats.landHits).toBe(48 * 51);
    expect(stats.landReads + stats.landHits).toBe(52 * 52);
    expect(next.ground).toEqual(sample().ground);
    world.mapId = 4;
    assets.landAt = () => ({ id: 3, z: -7 });
    expect(sample(next, stats).ground.every((t) => t.y === 0)).toBe(true);
    expect(stats.landHits).toBe(48 * 51);
  });

  it('shares prop geometry without sharing serials and invalidates on terrain or occupancy edits', () => {
    const { world, assets } = setup();
    for (const serial of [2, 3]) {
      world.items.set(serial, { itemId: 0xb20, serial, x: 79 + serial, y: 80, z: 0 });
    }
    const model = sampleNeighbourhood({}, world, assets, 6, null, { includePeople: false });
    const build = createSceneryBuilder();
    const initial = build(model);
    expect(initial.reuse.props).toBe(1);
    expect(new Set(initial.serials)).toEqual(new Set([0, 2, 3]));
    const again = build(structuredClone(model));
    expect(again.reuse).toMatchObject({ terrain: 1, props: 2 });
    expect(again.reuse.triangles).toBe(again.count);
    expect(again.data).toEqual(initial.data);
    model.ground[5].y = -9;
    expect(build(model).reuse.terrain).toBe(0);
    model.objects.pop();
    expect(build(model).reuse.terrain).toBe(0);
    model.map = 0;
    expect(build(model).reuse.props).toBe(0);
  });

  it.each([true, false])(
    'does not publish late terrain or stall another rebuild (recovery %s)',
    async (recover) => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const post = vi.fn(),
        terminate = vi.fn();
      let worker;
      vi.stubGlobal(
        'Worker',
        class {
          constructor() {
            worker = this;
          }
          postMessage = post;
          terminate = terminate;
        },
      );
      const { world, assets } = setup();
      const seen = [];
      const stream = createSceneStream({
        scene: {},
        world,
        assets,
        apply: (next, mesh) => seen.push([next.ox, mesh.threaded]),
        onError: (e) => {
          throw e;
        },
      });
      try {
        stream.tick(0);
        await settle();
        expect(post).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(6000);
        expect(seen).toEqual([[80, false]]);
        world.player.x = 85;
        stream.tick(6100);
        await settle();
        expect(post).toHaveBeenCalledTimes(1);
        if (recover) worker.onmessage({ data: { stale: true } });
        await vi.advanceTimersByTimeAsync(6000);
        expect(seen).toEqual([
          [80, false],
          [85, false],
        ]);
        world.player.x = 90;
        stream.tick(12500);
        await settle();
        if (recover) {
          expect(post).toHaveBeenCalledTimes(2);
          worker.onmessage({ data: { ms: 1, reuse: { terrain: 0, props: 0, triangles: 0 } } });
          await settle();
        } else {
          expect(terminate).toHaveBeenCalledTimes(1);
          expect(post).toHaveBeenCalledTimes(1);
        }
        expect(seen.at(-1)).toEqual([90, recover]);
        expect(stream.stats).toMatchObject({
          workerTimeouts: 1,
          workerRecoveries: recover ? 1 : 0,
          workerFallbacks: recover ? 0 : 1,
        });
      } finally {
        stream.destroy();
        vi.unstubAllGlobals();
        vi.useRealTimers();
      }
    },
  );

  it('recovers missing chunks without item traffic and resamples edited land', async () => {
    const { world, assets } = setup();
    let missing = true;
    assets.staticsAt = (x, z) => (x === 10 && z === 10 && missing ? null : []);
    const snapshots = [];
    const stream = createSceneStream({
      scene: {},
      world,
      assets,
      apply: (next) => snapshots.push(next),
      onError: (e) => {
        throw e;
      },
    });
    try {
      stream.tick(0);
      await settle();
      expect(stream.stats.gaps).toBe(1);
      missing = false;
      stream.tick(1000);
      await settle();
      expect(stream.stats).toMatchObject({ builds: 2, gaps: 0, retries: 1, landHits: 2704 });
      assets.landAt = () => ({ id: 3, z: 5 });
      bus.emit('chunk:invalidate', { cx: 10, cy: 10, facet: 1 });
      stream.tick(1300);
      await settle();
      expect(snapshots.at(-1).height).toBe(5);
      expect(snapshots.at(-1).ground.every((t) => t.y === 0)).toBe(true);
    } finally {
      stream.destroy();
    }
  });

  it('publishes the new facet without waiting for a stalled old download', async () => {
    const { world, assets } = setup();
    let done;
    const stalled = new Promise((resolve) => {
      done = resolve;
    });
    assets.staticsAt = (x, z, map) => (map === 1 && x === 10 && z === 10 ? null : []);
    assets.fetchStatics = () => stalled;
    const apply = vi.fn();
    const stream = createSceneStream({
      scene: {},
      world,
      assets,
      apply,
      onError: (e) => {
        throw e;
      },
    });
    try {
      stream.tick(0);
      world.mapId = 2;
      stream.tick(10);
      await settle();
      expect(apply.mock.calls[0][0].map).toBe(2);
      done();
      await settle();
      expect(apply).toHaveBeenCalledTimes(1);
      expect(stream.stats.discarded).toBe(1);
    } finally {
      stream.destroy();
    }
  });

  it('keeps the nearest actor even when a crowd was received first', () => {
    const { world, assets } = setup();
    const actors = Array.from({ length: 84 }, (_, i) => ({ x: 92, y: 90, z: 0, body: 400, serial: i + 2 }));
    actors.at(-1).x = actors.at(-1).y = 81;
    const scene = {
      _mobiles: { sprites: { get: () => ({ container: { visible: true, parent: {}, alpha: 1 } }) } },
    };
    world.mobilesNear = () => actors;
    const people = samplePeople(scene, world, assets, { map: 1, ox: 80, oz: 80, half: 25, height: 0 });
    expect(people).toHaveLength(80);
    expect(people[0].self).toBe(true);
    expect(people[1].serial).toBe(actors.at(-1).serial);
  });
});

describe('3D draw budgets', () => {
  it('uploads only the changed range and never loses a newly appended tail', () => {
    const a = new Float32Array([1, 2, 3, 4]);
    expect(changedRange(a, a)).toEqual({ start: 4, end: 4 });
    expect(changedRange(a, [1, 6, 3, 4])).toEqual({ start: 1, end: 2 });
    expect(changedRange(a, [1, 2, 3, 4, 5])).toEqual({ start: 4, end: 5 });
    expect(changedRange(a, [1, 2])).toEqual({ start: 2, end: 2 });
  });
  it('keeps manual quality independent of automatic limits and culls only complete upper storeys', () => {
    expect(qualityProfile('high', 1024).pixels).toBe(1920);
    expect(qualityProfile('auto', 1190).pixels).toBe(1190);
    expect(qualityProfile('low', 1920).lamps).toBeLessThan(qualityProfile('ultra', 1920).lamps);
    const cam = cameraFrame({ first: true, eye: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, zoom: 1 }, 1280, 720);
    const cell = { center: [0, 1, -6], extent: [1, 1, 1], lo: [-1, 0, -7], radius: 2 };
    expect(visibleGroups([cell], cam, [], -1)).toHaveLength(0);
    expect(visibleGroups([cell], cam, [], 0.1)).toHaveLength(1);
  });
  it('stores the highest local cover for rain while preserving canopy gaps', () => {
    const model = {
      ground: [],
      objects: [{ x: 0, y: -1, z: 0, name: 'plank' }],
      houses: [{ tiles: [{ x: 0, y: 3, z: 0, name: 'slate roof' }] }],
    };
    const field = terrainField(model, true);
    const k = (32 * 64 + 32) * 4 + 2;
    expect(field[k]).toBe(128 + 3 * 7);
    expect(field[k + 4]).toBe(0);
  });
});
