import { bus } from '../core/event-bus.js';
import { loadDioramaOverrides, workerModels } from './diorama-overrides.js';
import { sampleNeighbourhood, buildDiorama, sameScenery } from './diorama-model.js';

export function needsOrigin(origin, player, map, range = 4) {
  return (
    !origin ||
    origin.map !== map ||
    Math.max(Math.abs(origin.ox - player.x), Math.abs(origin.oz - player.y)) >= range
  );
}
// Warm only local map blocks. The game server still decides which entities
// this player receives. Requests share the isometric renderer’s range cache.
async function warm(assets, world, radius) {
  const { x, y } = world.player,
    map = world.mapId;
  const jobs = [];
  for (let cx = (x - radius) >> 3; cx <= (x + radius + 1) >> 3; cx++)
    for (let cy = (y - radius) >> 3; cy <= (y + radius + 1) >> 3; cy++) {
      if (cx < 0 || cy < 0) continue;
      if (!assets.landAt(cx * 8, cy * 8, map)) jobs.push(assets.fetchBlock?.(cx, cy, map));
      if (!assets.staticsAt(cx, cy, map)) jobs.push(assets.fetchStatics?.(cx, cy, map));
    }
  if (jobs.length) await Promise.allSettled(jobs);
}
export function createSceneStream({ scene, world, assets, custom, apply, onError }) {
  let worker = null,
    threaded = typeof Worker === 'function',
    closed = false,
    pending = false,
    dirty = true,
    last = -Infinity;
  let revision = -1,
    previous = [],
    origin = null,
    waiter = null;
  const invalidate = () => {
    dirty = true;
  };
  const overrides = loadDioramaOverrides(invalidate);
  const offs = ['house:design', 'facet:changed', 'chunk:invalidate'].map((name) => bus.on(name, invalidate));
  function finish(value) {
    if (waiter) {
      clearTimeout(waiter.timer);
      waiter.resolve(value);
      waiter = null;
    }
  }
  function stopWorker() {
    threaded = false;
    worker?.terminate();
    worker = null;
    finish(null);
  }
  function background(model) {
    if (!threaded) return null;
    try {
      if (!worker) {
        worker = new Worker(new URL('./diorama-worker.js', import.meta.url), { type: 'module' });
        worker.onmessage = (e) => finish(e.data);
        worker.onerror = worker.onmessageerror = stopWorker;
      }
      return new Promise((resolve) => {
        waiter = { resolve, timer: setTimeout(stopWorker, 6000) };
        try {
          worker.postMessage(workerModels(model));
        } catch {
          stopWorker();
        }
      });
    } catch {
      stopWorker();
      return null;
    }
  }
  async function rebuild() {
    pending = true;
    dirty = false;
    try {
      const half = 25;
      await warm(assets, world, half);
      if (closed || !world.player) return;
      revision = world._itemSpatialRevision;
      previous.length = 0;
      const start = performance.now(),
        model = sampleNeighbourhood(scene, world, assets, half, custom, {
          includePeople: false,
          capture: previous,
        });
      model.overrides = overrides.value;
      const preparation = performance.now() - start;
      const result = await background(model);
      if (closed || !world.player) return;
      if (needsOrigin(model, world.player, world.mapId, 10)) {
        dirty = true;
        last = -Infinity;
        return;
      }
      const mesh = result ?? buildDiorama(model, false);
      mesh.ms += preparation;
      mesh.threaded = !!result;
      origin = model;
      apply(model, mesh);
    } catch (e) {
      if (!closed) onError(e);
    } finally {
      pending = false;
    }
  }
  function tick(now) {
    if (closed || pending || !world.player) return;
    const shifted = needsOrigin(origin, world.player, world.mapId);
    if (!dirty && !shifted && revision === world._itemSpatialRevision) return;
    if (now - last < (dirty ? 140 : shifted ? 300 : 750)) return;
    last = now;
    if (!dirty && !shifted && !origin.gaps && sameScenery(world, origin, previous)) {
      revision = world._itemSpatialRevision;
      return;
    }
    void rebuild();
  }
  return {
    tick,
    refresh() {
      overrides.reload();
      dirty = true;
      last = -Infinity;
      tick(performance.now());
    },
    destroy() {
      closed = true;
      overrides.destroy();
      stopWorker();
      for (const off of offs) off();
      origin = null;
    },
  };
}
