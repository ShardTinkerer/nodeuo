import {
  approach,
  changed,
  distance,
  ground,
  inform,
  release,
  showItem,
  stand,
  transaction,
  traveller,
} from './frontier-common.js';
import { createWatch, clearWatch, dockWatch } from './harbour-watch.js';
import { placeGalleon } from './boats.js';
import { nearbyClients, MAX_UPDATE_RANGE } from '../world/visibility.js';
import { marketBook } from './living-markets.js';
import { check, localStorm, onDeck, rotateDeck } from './tide-trade.js';
import { playSound } from '@uo/protocol';

export function course(points, x, y) {
  check(Array.isArray(points) && points.length > 0 && points.length <= 12, 'Draw one to twelve waypoints.');
  let length = 0,
    a = 0,
    b = 0;
  const path = points.map((p) => {
    const { dx, dy } = p ?? {};
    check(
      Number.isInteger(dx) &&
        Number.isInteger(dy) &&
        Math.abs(dx) <= 32 &&
        Math.abs(dy) <= 32 &&
        x + dx >= 0 &&
        x + dx <= 7167 &&
        y + dy >= 0 &&
        y + dy <= 4095,
      'Waypoint outside the chart.',
    );
    length += Math.abs(dx - a) + Math.abs(dy - b);
    a = dx;
    b = dy;
    return { dx, dy };
  });
  check(length <= 128, 'Keep the course within 128 steps.');
  return path;
}
export function darkWater(ctx, p, now) {
  return (
    localStorm(ctx, p, now) ||
    ctx.world._livingWorld?.regional?.some(
      (f) =>
        f.kind === 'fog' &&
        f.map === p.map &&
        f.startedAt <= now &&
        f.expiresAt > now &&
        Math.hypot(
          f.x + (f.dx * (now - f.startedAt)) / 1000 - p.x,
          f.y + (f.dy * (now - f.startedAt)) / 1000 - p.y,
        ) <= f.radius,
    ) === true
  );
}
export function tideLedger(w) {
  return w._livingWorld?.tide;
}
export function moorings(w) {
  return w._livingWorld?.moorings ?? [];
}
export function vessel(w, t = tideLedger(w)) {
  const h = w.items.get(t?.hull);
  return t?.id && h?.boat?.tideId === t.id ? h : null;
}
export function bell(ctx, p) {
  const pkt = playSound({ soundId: 0x1f2, volume: 0xff, ...p });
  for (const m of nearbyClients(ctx.world, p, null, 18)) m.client.send(pkt);
}
function refresh(ctx, p) {
  for (const m of nearbyClients(ctx.world, p, null, MAX_UPDATE_RANGE))
    ctx.handlers?.refreshSurroundings?.(m.client);
}
function mark(ctx, t) {
  const h = vessel(ctx.world, t);
  if (h) ctx.world.markEntityProperties?.(h, 'item');
  changed(ctx.world);
}
const costume = [
  [4, 0x1539, 0x455],
  [5, 0x1517, 0x482],
  [20, 0x1515, 0x490],
];
// The registry, hull, passengers and movable items share a persistence
// boundary even when the journal has already reached its soft row limit.
export function launch(ctx, p, kind, path, expires, now = Date.now()) {
  return transaction(ctx.world, () => depart(ctx, p, kind, path, expires, now));
}
function depart(ctx, p, kind, path, expires, now) {
  const { world } = ctx,
    book = marketBook(world);
  check(!book.tide, 'A passage is already running.');
  check(
    kind === 'caravan' || moorings(world).length < 8,
    'Clear the occupied event vessels before another departure.',
  );
  const id = (book.tideSequence ?? 0) + 1;
  const t = {
    id,
    kind,
    origin: { ...p },
    path: course(path, p.x, p.y),
    step: 0,
    expires,
    next: now + (kind === 'ferry' ? 12000 : 1000),
    assets: [],
    people: [],
    returns: {},
    clues: 0,
    ending: '',
    hull: null,
  };
  if (kind === 'caravan') {
    const spot = stand(p.x, p.y, p.z, p.map);
    check(spot && !ctx.houses?.houseAt?.(spot.x, spot.y, spot.map), 'Use a clear public road.');
    const leader = traveller(world, spot, 'Ada the wharf porter', 'porter', 401, [
      [4, 0x1539, 0x45e],
      [5, 0x1517, 0x488],
      [6, 0x1540, 0x555],
    ]);
    t.people.push([leader.serial, 'porter']);
  } else {
    check(p.z === -5, 'Set the ship origin to sea level (Z -5).');
    const h = placeGalleon(
      { world, landProvider: ctx.landProvider },
      {
        ...p,
        kind: 'large',
        name:
          kind === 'haunt' ? 'The Pale Meridian' : kind === 'watch' ? 'The Amber Tern' : 'The Night Ferry',
        ownerSerial: 0xffffffff,
      },
    );
    h.boat.tideId = id;
    t.hull = h.serial;
    if (kind === 'haunt') h.hue = 0x47e;
  }
  book.tideSequence = id;
  book.tide = t;
  try {
    if (kind === 'caravan') {
      const mule = traveller(world, p, 'Freight mule', 'freighter', 0x123);
      t.people.push([mule.serial, 'freighter']);
    } else {
      const h = vessel(world, t),
        ghost = kind === 'haunt';
      for (const [x, y, name] of [
        [0, 3, ghost ? 'Edda, drowned captain' : 'Edda the pilot'],
        [-1, 1, 'Orin the bosun'],
        [1, -2, 'Tam the lookout'],
      ]) {
        const npc = traveller(
          world,
          { x: p.x + x, y: p.y + y, z: p.z + 3, map: p.map },
          name,
          'meridian',
          x ? 400 : 401,
          ghost ? [...costume, [22, 0x1f03, x ? 0x4ab : 0x47e], [11, x ? 0x203b : 0x203c, 0x47e]] : costume,
        );
        t.people.push([npc.serial, 'meridian']);
        h.boat.riders.add(npc.serial);
      }
      if (kind === 'watch') createWatch(ctx, t, now);
      refresh(ctx, p);
      bell(ctx, p);
    }
    mark(ctx, t);
    return id;
  } catch (e) {
    retire(ctx, id);
    throw e;
  }
}
function furnish(ctx, t, h) {
  const place = (dx, dy, art, name, hue = 0) => {
    [dx, dy] = rotateDeck(h, dx, dy);
    const item = ground(ctx.world, { x: h.x + dx, y: h.y + dy, z: h.z + 3, map: h.map }, art, name, hue);
    t.assets.push([item.serial, art, name]);
  };
  // Local offsets are relative to the final heading.
  if (t.kind === 'haunt') {
    place(-1, 3, 0xff1, 'Log of the Pale Meridian');
    place(-1, -2, 0xe77, 'Salt barrel');
    place(1, 2, 0xe80, 'Sealed hold');
    place(0, -3, 0x3eae, 'A hidden scuttle');
    place(1, 4, 0xa15, 'The widow’s lantern', 0x47e);
  } else {
    if (t.kind === 'watch') {
      place(-1, -2, 0xa15, 'The bow lantern');
      place(-1, 3, 0xa15, 'The stern lantern');
    }
    place(0, 3, 0xe3c, 'Mail for the islands');
    place(-1, 1, 0x14f8, 'Coil of rope');
  }
}
export function join(ctx, m, h, dx, dy) {
  const spot = { x: h.x + dx, y: h.y + dy, z: h.z + 3, map: h.map };
  check(
    ctx.boats.footprintAt(h).some(([x, y]) => x === spot.x && y === spot.y),
    'No planking there.',
  );
  check(ctx.game.mobile.teleport(m, spot, { state: m.client, refresh: true }), 'The deck is out of reach.');
  const previous = ctx.world.items.get(m._boardedBoat);
  if (previous?.boat?.riders?.delete(m.serial) && previous !== h)
    ctx.world.markEntityProperties?.(previous, 'item');
  m._boardedBoat = h.serial;
  h.boat.riders.add(m.serial);
  ctx.world.markEntityProperties?.(h, 'item');
}
export function disembark(ctx, m, t) {
  const { world } = ctx,
    home = world.items.get(t.returns[m.serial]);
  const h = vessel(world, t);
  check(h && onDeck(ctx, m, h), 'Return to the deck first.');
  if (home?.boat && !home.boat.wrecked && distance(home, h) <= 24) {
    join(ctx, m, home, ...rotateDeck(home, 0, 1));
  } else {
    const p = stand(1444, 1698, 0, m.map);
    check(
      p && ctx.game.mobile.teleport(m, p, { state: m.client, refresh: true }),
      'No safe landing. Ask the harbour master.',
    );
    delete m._boardedBoat;
  }
  h.boat.riders.delete(m.serial);
  delete t.returns[m.serial];
  mark(ctx, t);
}
export function retire(ctx, id) {
  return transaction(ctx.world, () => clearPassage(ctx, id));
}
function clearPassage(ctx, id) {
  const { world } = ctx,
    t = tideLedger(world)?.id === id ? tideLedger(world) : moorings(world).find((p) => p.id === id);
  if (!t) return;
  const h = vessel(world, t);
  if (!t.retiring) {
    if (t.watch?.fogId) ctx.regionalScenes?.remove(t.watch.fogId);
    clearWatch(world, t);
    t.retiring = true;
    for (const [serial, k] of t.people) {
      h?.boat.riders.delete(serial);
      release(world, world.mobiles.get(serial), k);
    }
    for (const [serial, art, name] of t.assets) {
      const o = world.items.get(serial);
      if (
        o &&
        o.itemId === art &&
        o.name === name &&
        o.parent == null &&
        o.movable === false &&
        distance(o, h) <= 9
      ) {
        showItem(world, o, true);
        world.destroyItem(serial);
      }
    }
    t.people = [];
    t.assets = [];
  }
  if (h) {
    h.boat.anchored = true;
    h.boat.sailState = 'stop';
    for (const n of new Set([...h.boat.riders, ...Object.keys(t.returns).map(Number)])) {
      const m = world.mobiles.get(n);
      if (!m || !onDeck(ctx, m, h)) {
        h.boat.riders.delete(n);
        delete t.returns[n];
      } else if (m.client && t.returns[n]) {
        try {
          disembark(ctx, m, t);
        } catch {
          inform(m, 'Use [tide to return to land.');
        }
      }
    }
    // Never destroy an occupied hull. A logged-out visitor can still leave.
    if (!ctx.boats.removeEditorBoat(h.serial).ok) {
      // A closed vessel can stay in the water without reserving the
      // global event slot. Its passengers can return after reconnecting.
      const book = marketBook(world);
      if (book.tide === t) {
        (book.moorings ??= []).push(t);
        delete book.tide;
      }
      t.next = Date.now() + 15000;
      mark(ctx, t);
      return;
    }
  }
  const book = marketBook(world);
  if (book.tide === t) delete book.tide;
  else if (book.moorings) book.moorings = book.moorings.filter((r) => r.id !== id);
  changed(world);
}
export function advance(ctx, now) {
  const w = ctx.world,
    t = tideLedger(w);
  for (const old of w._livingWorld?.moorings ?? []) if (old.next <= now) retire(ctx, old.id);
  if (!t || (t.retiring && t.next > now)) return;
  if (t.retiring || now >= t.expires) return retire(ctx, t.id);
  if (t.arrived || t.next > now || (t.kind === 'watch' && !t.watch?.complete)) return;
  return transaction(w, () => movePassage(ctx, t, now));
}
function movePassage(ctx, t, now) {
  const w = ctx.world;
  const h = vessel(w, t),
    car = t.kind === 'caravan',
    actor = car ? w.mobiles.get(t.people[0][0]) : h;
  if (!actor || h?.boat.wrecked) return retire(ctx, t.id);
  t.next = now + (localStorm(ctx, actor, now) ? 2000 : 1000);
  let q;
  while (t.step < t.path.length) {
    const p = t.path[t.step];
    q = { ...t.origin, x: t.origin.x + p.dx, y: t.origin.y + p.dy };
    if (distance(q, actor) > 0) break;
    t.step++;
    q = null;
  }
  if (!q) {
    t.arrived = true;
    if (h) {
      h.boat.anchored = true;
      furnish(ctx, t, h);
      if (t.kind === 'watch') dockWatch(w, now);
      bell(ctx, h);
      refresh(ctx, h);
    }
    mark(ctx, t);
    return;
  }
  const stop = (x, y) => !!ctx.houses?.houseAt?.(x, y, q.map);
  if (car) {
    const pack = w.mobiles.get(t.people[1][0]),
      prev = { x: actor.x, y: actor.y, z: actor.z, map: actor.map };
    if (!stop(q.x, q.y) && approach(w, actor, q, stop)) {
      w.markEntityProperties?.(actor, 'mobile');
      if (pack && approach(w, pack, prev, stop)) w.markEntityProperties?.(pack, 'mobile');
    }
  } else {
    const face = q.x < h.x ? 'W' : q.x > h.x ? 'E' : q.y < h.y ? 'N' : 'S';
    if (h.boat.facing === face || ctx.boats.setFacing(h, face)) {
      h.boat.anchored = false;
      try {
        ctx.boats.sailOnce(h);
      } finally {
        h.boat.anchored = true;
      }
    }
  }
  mark(ctx, t);
}
