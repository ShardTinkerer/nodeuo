import { createGeometry } from './diorama-geometry.js';
import { topple } from './diorama-fall.js';
import { createSceneryCache } from './diorama-scenery-cache.js';
import { groupScenery } from './diorama-visibility.js';
import { indexMesh } from './diorama-index.js';
import { lightField } from './diorama-light-field.js';
import { drawObjectOverrides, drawActorOverride, collectRig, hasRigDeath } from './diorama-overrides.js';
import { drawRig } from './diorama-rig.js';
import { drawTerrain, drawPaths, drawShore, contactField, terrainField } from './diorama-ground.js';
import { drawBuildings } from './diorama-buildings.js';
import { drawLife, drawFigures } from './diorama-life.js';
import { workshopLamp } from './diorama-workshops.js';
import { furnishingLight } from './diorama-furnishings.js';
import { dropLayout } from './diorama-drops.js';
import { airField } from './diorama-air-field.js';

export function sceneLamps(objects) {
  const lights = [];
  for (const o of objects) {
    if (o.hidden) continue;
    const before = lights.length;
    const forge = workshopLamp(o) ?? furnishingLight(o);
    if (forge) lights.push(o.name === 'fireplace' || o.name === 'oven' ? { ...forge, hearth: true } : forge);
    else if (o.name === 'light' && o.flags & 0x800000)
      lights.push({ x: o.x, y: o.y + 0.22, z: o.z, magic: false });
    else if (o.flags & 0x800000 && /^(?:campfire|embers|candle|cande?labra|lantern)$/.test(o.name)) {
      const lift = /cande?labra/.test(o.name)
        ? Math.max(0.69, (o.height || 0) / 7)
        : o.name === 'candle'
          ? 0.4
          : 0.54;
      lights.push({ x: o.x, y: o.y + lift, z: o.z, magic: false });
    } else if (
      [0xb20, 0xb22, 0xb24, 0xf6c, 0x1fd4].includes(o.id) ||
      ((o.flags == null || o.flags & 0x800000) && [0xa07, 0xa0c, 0xa15, 0xa1a, 0xa1d].includes(o.id))
    ) {
      const magic = o.id === 0xf6c || o.id === 0x1fd4;
      const torch = o.id === 0xa07 || o.id === 0xa0c;
      lights.push({
        x: o.x,
        y: o.y + (o.id >= 0xb20 && o.id <= 0xb24 ? 2.6 : magic ? 1.6 : torch ? 0.55 : 1),
        z: o.z,
        magic,
      });
    }
    if (o.serial && lights.length !== before)
      Object.assign(lights[before], {
        serial: o.serial,
        art: o.id,
        baseZ: Math.round(o.y * 7),
      });
  }
  return lights
    .sort((a, b) => a.x * a.x + a.z * a.z - (b.x * b.x + b.z * b.z))
    .slice(0, 48)
    .map((lamp, index) => ({ ...lamp, index }));
}
// Workers construct the neighbourhood once per streamed region. Actor
// geometry lives on a separate stream and never invalidates the static mesh.
export function buildDiorama(model, includePeople = true, cache) {
  const start = performance.now();
  const g = createGeometry(210000);
  const missing = cache ? cache.ground(g, drawTerrain) : drawTerrain(g, model);
  // Live hulls and their model overrides ride in the moving fixture layer.
  // Standalone snapshots and unowned ships still need the complete scene.
  const scenery = drawObjectOverrides(
    g,
    !includePeople && model.houses.some((h) => h.boat && h.serial)
      ? { ...model, houses: model.houses.filter((h) => !h.boat || !h.serial) }
      : model,
  );
  const doorLeaves = includePeople ? undefined : [];
  const unlisted = includePeople ? undefined : [];
  const windows = [];
  const handled = drawBuildings(g, scenery, doorLeaves, windows);
  const layout = dropLayout(scenery, handled);
  drawPaths(g, scenery, handled, layout.onPath);
  const { displays, itemPoses } = layout.place();
  drawLife(g, scenery, handled, doorLeaves, unlisted, cache, displays);
  if (includePeople) {
    const render = model.overrides?.body?.size
      ? (actor, distant, draw) => drawActorOverride(g, actor, distant, model.overrides) || draw()
      : undefined;
    drawFigures(g, model.people, undefined, render);
  }
  const lamps = sceneLamps(model.objects);
  const field = terrainField(model, true);
  drawShore(g, model, field);
  const result = g.finish();
  const shade = lightField(model, lamps);
  return {
    ...result,
    itemPoses,
    doorLeaves,
    unlisted,
    missing,
    lights: lamps.length,
    shade,
    contact: contactField(model, itemPoses, lamps, shade),
    field,
    air: airField(scenery, { field, windows }),
    lamps,
    ms: performance.now() - start,
    limited: result.limited || !!model.truncated,
  };
}

// Identical indexing, culling and caching on the worker and local fallback.
export function createSceneryBuilder() {
  const begin = createSceneryCache();
  return (model) => {
    const start = performance.now();
    const cache = begin(model);
    const result = groupScenery(buildDiorama(model, false, cache));
    result.boxes = indexMesh(result).boxes;
    result.ms = performance.now() - start;
    result.reuse = cache.stats;
    return result;
  };
}

export function actorStream() {
  const normal = createGeometry(60000);
  let extended, parade, priorBuffer;
  // Only keep offsets and immutable render inputs for the previous frame.
  // The packed vertex array doubles as the cache. Neither actor geometry
  // nor a second copy of the full crowd needs to be allocated.
  let previous = [];
  let lastOverrides, revision;
  return (people, first, overrides, fullCrowd = false) => {
    const g =
      fullCrowd && people.length > 80
        ? (parade ??= createGeometry(92000))
        : people.some((m) => m.rigTime != null)
          ? (extended ??= createGeometry(76000))
          : normal;
    if (lastOverrides !== overrides || g !== priorBuffer || revision !== overrides?.rigRevision)
      previous = [];
    revision = overrides?.rigRevision;
    priorBuffer = g;
    lastOverrides = overrides;
    g.reset();
    const rigs = [],
      changed = [],
      ends = [],
      next = [];
    let dirtyStart = Infinity,
      dirtyEnd = 0,
      resized = false;
    const emit = (actor, distant, draw) => {
      const start = g.count;
      const falls =
        (actor.fall != null && !hasRigDeath(actor, distant, overrides)) || actor.activity === 'sleeping';
      const rig = falls || actor.rigTime == null ? null : collectRig(actor, distant, overrides);
      const old = previous[next.length];
      // Include the complete sampled gear, pose and origin-relative
      // position, even for an in-place mutation with no serial change.
      // The visible pose updates every frame from the GPU palette. The
      // matching CPU shadow/pick mesh only needs a new idle silhouette a
      // few times a second. Never defer locomotion, gear or combat changes.
      const idle = rig && !actor.stride && !actor.lift && !actor.action && !actor.equip;
      const key = JSON.stringify(
        idle ? { ...actor, rigTime: Math.floor(actor.rigTime / 198), breath: 0, blink: 0, idle: 0 } : actor,
      );
      const match = old && old.distant === distant && old.key === key;
      const span = g.section(
        match && old.span,
        // The palette has already been sampled for the GPU pass. Reuse
        // it for the CPU silhouette without advancing gait state twice.
        () =>
          rig
            ? drawRig(g, rig)
            : drawActorOverride(falls ? topple(g, actor) : g, actor, distant, overrides) || draw(),
      );
      if (rig && g.count - start >= rig.mesh.faces.length / 4)
        rigs.push({ ...rig, start, end: start + rig.mesh.faces.length / 4 });
      if (span !== old?.span) {
        if (old?.span.end !== span.end) resized = true;
        dirtyStart = Math.min(dirtyStart, span.start);
        dirtyEnd = span.end;
        // Avoid re-uploading a large static figure standing between two
        // animated ones. Coalesce small gaps and cap driver submissions.
        if (!resized && span.end > span.start) {
          const previous = changed.at(-1);
          if (previous && span.start - previous.end < 4096) previous.end = span.end;
          else changed.push({ start: span.start, end: span.end });
        }
        next.push({ key, distant, span });
      } else next.push(old);
    };
    drawFigures(g, first ? people.filter((p) => !p.self) : people, ends, emit);
    const mesh = g.finish();
    // A partial figure at the cap is never a valid cache entry. Float
    // offsets are half-open, [0,0) means no new vertex data this frame.
    if (resized || previous.length !== next.length || mesh.limited) {
      dirtyStart = 0;
      dirtyEnd = mesh.data.length;
    } else if (changed.length > 1 && changed.length <= 10) {
      mesh.ranges = changed;
    }
    previous = mesh.limited ? [] : next;
    return { ...mesh, rigs, ends, dirtyStart: dirtyEnd ? dirtyStart : 0, dirtyEnd };
  };
}
