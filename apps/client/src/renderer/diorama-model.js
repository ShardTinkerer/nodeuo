import { staticEntry, landEntry, isNoDrawStatic } from '../shared/tiledata.js';
import { sampleBuilding, buildingHints } from './diorama-buildings.js';
import { unnamedArt } from './diorama-relief.js';
import { sampleFigure, swatch } from './diorama-life.js';
export { buildDiorama } from './diorama-mesh.js';

export function samplePeople(scene, world, assets, origin) {
  const p = world.player;
  if (!p || world.mapId !== origin.map) return [];
  const people = [sampleFigure(p, world, assets, origin, scene._mobiles?.sprites?.get(p.serial)?._anim)];
  for (const m of world.mobiles.values()) {
    if (people.length >= 80) break;
    if (
      m.serial === p.serial ||
      m.hidden ||
      !Number.isFinite(m.x) ||
      !Number.isFinite(m.y) ||
      Math.abs(m.x - origin.ox) > origin.half ||
      Math.abs(m.y - origin.oz) > origin.half
    )
      continue;
    const mobile = scene._mobiles?.sprites?.get(m.serial);
    const sprite = mobile?.container;
    if (sprite?.visible && sprite.parent && (sprite.worldAlpha ?? sprite.alpha) > 0.1)
      people.push(sampleFigure(m, world, assets, origin, mobile._anim));
  }
  return people;
}
function* nearbyObjects(world, { ox, oz, map, half }) {
  const live = world.itemsNear?.(ox, oz, map, half) ?? world.items.values();
  for (const item of live) {
    if (
      item.parent ||
      (item.map != null && item.map !== map) ||
      Math.abs(item.x - ox) > half ||
      Math.abs(item.y - oz) > half
    )
      continue;
    if (item.multiId == null && (item.hidden || item.flags & 0x80)) continue;
    yield item;
  }
}

// Keep scalar values because the client mutates item instances in place.
// The spatial revision also changes when unrelated objects move off camera.
const visibleFields = ['serial', 'itemId', 'multiId', 'x', 'y', 'z', 'hue', 'amount'];
export function sameScenery(world, origin, previous) {
  let i = 0;
  for (const item of nearbyObjects(world, origin)) {
    for (const field of visibleFields) if (previous[i++] !== item[field]) return false;
  }
  return i === previous.length;
}

// All network data comes from the current UO session. Only transferable
// geometry inputs leave the main thread. Clients keep their native view range.
export function sampleNeighbourhood(
  scene,
  world,
  assets,
  radius = 16,
  custom,
  { capture, includePeople = true } = {},
) {
  const p = world.player;
  if (!p) throw Error('Enter the world first.');
  const ox = p.x | 0,
    oz = p.y | 0,
    map = world.mapId;
  const height = assets.landAt(ox, oz, map)?.z ?? p.z ?? 0;
  const ground = [],
    objects = [],
    houses = [];
  const half = Math.max(6, Math.min(25, radius | 0));
  const origin = { map, ox, oz, height, half };
  const near = (x, z) => Math.abs(x - ox) <= half && Math.abs(z - oz) <= half;
  const y = (h) => ((h ?? height) - height) / 7;
  for (let x = -half; x <= half + 1; x++)
    for (let z = -half; z <= half + 1; z++) {
      const t = assets.landAt(ox + x, oz + z, map);
      const land = t && landEntry(assets.tiledata, t.id);
      ground.push({
        x,
        z,
        y: y(t?.z),
        id: t?.id,
        name: land?.name?.toLowerCase() ?? '',
        flags: land?.flags ?? 0,
        known: !!t,
      });
    }
  let truncated = false;
  const seen = new Map(),
    hints = new Map();
  function add(id, x, z, h, hue, serial, amount) {
    if (!id || !near(x, z) || isNoDrawStatic(assets.tiledata, id)) return;
    if (objects.length >= 9216) {
      truncated = true;
      return;
    }
    const row = staticEntry(assets.tiledata, id);
    const key = [x, z, h, id].join('/');
    if (!row) return;
    // A dynamic door may occupy the exact tile and graphic in statics.
    // Keep the live serial so the opening is still interactive.
    if (seen.has(key)) {
      if (serial) Object.assign(seen.get(key), { serial, amount, hue, color: swatch(assets, hue) });
      return;
    }
    if (!hints.has(id)) {
      const hint = buildingHints(id, assets);
      if (!row.name && unnamedArt(assets, id)) hint.unnamed = true;
      hints.set(id, hint);
    }
    objects.push({
      id,
      x: x - ox,
      z: z - oz,
      y: y(h),
      hue,
      color: swatch(assets, hue),
      serial,
      amount,
      name: row.name?.toLowerCase() ?? '',
      height: row.height ?? 0,
      flags: row.flags ?? 0,
      layer: row.layer ?? 0,
      ...hints.get(id),
    });
    seen.set(key, objects.at(-1));
  }
  // Live targets and nearby blocks take priority over distant statics in
  // unusually dense cities. The old west-to-east cutoff lost whole streets.
  const pending = [];
  for (const item of nearbyObjects(world, origin)) {
    if (capture) for (const field of visibleFields) capture.push(item[field]);
    if (item.multiId == null) {
      pending.push(item);
    } else if (houses.length < 32) {
      const h = sampleBuilding(item, assets, origin, custom?.get(item.serial));
      if (h) houses.push(h);
    }
  }
  for (const item of pending) add(item.itemId, item.x, item.y, item.z, item.hue, item.serial, item.amount);
  let gaps = 0;
  const blocks = [];
  for (let cx = (ox - half) >> 3; cx <= (ox + half) >> 3; cx++)
    for (let cz = (oz - half) >> 3; cz <= (oz + half) >> 3; cz++) {
      blocks.push({ cx, cz, d: (cx * 8 + 3.5 - ox) ** 2 + (cz * 8 + 3.5 - oz) ** 2 });
    }
  for (const { cx, cz } of blocks.sort((a, b) => a.d - b.d)) {
    const entries = assets.staticsAt(cx, cz, map);
    if (entries == null) gaps++;
    for (const a of entries ?? []) add(a.id, cx * 8 + a.x, cz * 8 + a.y, a.z, a.hue);
  }
  return {
    ...origin,
    truncated,
    objects,
    people: includePeople ? samplePeople(scene, world, assets, origin) : [],
    ground,
    houses,
    gaps,
    underground:
      world.lastRegionKind === 'dungeon' ||
      world.lastRegionKind === 'crypt' ||
      ground.some((t) => t.x === 0 && t.z === 0 && t.name === 'cave') ||
      objects.filter((o) => Math.abs(o.x) < 10 && Math.abs(o.z) < 10 && o.name.startsWith('dungeon '))
        .length >= 3,
    night: world.lightLevel >= 12,
  };
}
