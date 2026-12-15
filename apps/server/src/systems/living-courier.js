// The Vesper–Minoc mail run. The two endpoints are on walkable streets,
// close to the inn and the mine. The itinerary is a compact series of
// eight-direction steps. No map files or client graphics are distributed.
import { mobileIncoming, mobileMoving, removeEntity } from '@uo/protocol';
import { nearbyClients, inRange, clientUpdateRange, MAX_UPDATE_RANGE } from '../world/visibility.js';
import { findStandingZ, resolveStep } from '../world/movement.js';
import { findPath } from '../world/pathfind.js';
import { createItem, destroyItem } from '../world/items.js';
import { equipmentFor } from '../net/handlers/equipment-visibility.js';

const outbound =
  '555444444444444466666666666666666655555666666666666666666666666666666666666666666' +
  '666776667676677666666666766766777767667776676766667677777666666767667766666677666' +
  '777766667677777776777677767777666667766667777666666776777677766677677677666676666' +
  '766666676667667667667677777777766677777777777776666667666666666676667777777677777' +
  '677777777766666667667666670000077777777007770777777070000077007070700700000000000' +
  '000000077777770770076007777777777777770000000777707707770070007070077777077777';
const DELTA = [[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1]];
const itinerary = [{ x: 2891, y: 680, map: 1 }];
for (const code of outbound) {
  const { x, y } = itinerary.at(-1), [dx, dy] = DELTA[Number(code)];
  itinerary.push({ x: x + dx, y: y + dy, map: 1 });
}
const distance = outbound.length;
const position = route => itinerary[route.to === 'Minoc' ? route.index : distance - route.index];
const direction = route => route.to === 'Minoc'
  ? Number(outbound[route.index]) : (Number(outbound[distance - route.index - 1]) + 4) % 8;
const visible = (world, point) => !nearbyClients(world, point, null, MAX_UPDATE_RANGE + 2).next().done;

function update(world, mob, previous, remove = false) {
  let arrived, moving;
  for (const other of nearbyClients(world, mob, mob, MAX_UPDATE_RANGE + 1)) {
    const client = other.client;
    const known = client._visibleMobiles ??= new Set();
    const range = clientUpdateRange(client);
    try {
      if (remove || !inRange(other, mob, range)) {
        if (known.delete(mob.serial) || (previous && inRange(other, previous, range))) {
          client.send(removeEntity(mob.serial));
        }
      } else if (known.has(mob.serial)) client.send(moving ??= mobileMoving(mob));
      else {
        client.send(arrived ??= mobileIncoming({ ...mob, equipment: equipmentFor(world, mob) }));
        known.add(mob.serial);
      }
    } catch { /* a closing viewer cannot stop the coach */ }
  }
}

function courier(world, route) {
  const mob = world.mobiles.get(route.serial);
  return mob?._artisan?.courier && !mob.isPlayer && !mob.client ? mob : null;
}

function advance(world, route, mob) {
  const target = position(route);
  const old = { x: mob.x, y: mob.y, map: mob.map };
  const dir = direction(route);
  const [dx,dy] = DELTA[dir];
  let step = dir;
  let z = resolveStep(1, old.x, old.y, mob.z, old.x + dx, old.y + dy);
  if (z == null || old.x !== target.x || old.y !== target.y) {
    // A runtime obstruction may temporarily block the published route.
    // Rejoin a little farther along via bounded A*, never jump past a viewer.
    const seek = route.detour ??= Math.min(distance, route.index + 6);
    const goal = position({ ...route, index: seek });
    const path = findPath({ facet: 1, sx: old.x, sy: old.y, sz: mob.z, gx: goal.x, gy: goal.y,
      maxNodes: 68, goalRadius: 0 });
    if (!path?.length) return false;
    step = path[0];
    const [a,b] = DELTA[step];
    z = resolveStep(1, old.x, old.y, mob.z, old.x + a, old.y + b);
    if (z == null) return false;
    if (path.length === 1) {
      route.index = seek;
      delete route.detour;
    }
  } else route.index++;
  mob.direction = step;
  mob.x += DELTA[step][0];
  mob.y += DELTA[step][1];
  mob.z = z;
  world.sectors.moveMobile(mob);
  update(world, mob, old);
  return true;
}

export function roadReport(world, freight = false) {
  const route = world._livingWorld?.[freight ? 'freight' : 'road'];
  if (!route) return null;
  const point = courier(world, route) ?? position(route);
  return { from: route.from, to: route.to, x: point.x, y: point.y, map: 1,
    progress: Math.floor(100 * route.index / distance), visible: !!route.serial, delay: route.delay ?? 0,
    cargo: route.cargo?.label };
}

// Two independent actors run in opposite directions. A freight manifest
// survives unloading the NPC, so re-entering range cannot mint materials.
export function travelRoad(world, ledger, write, now, freight) {
  const route = freight
    ? ledger.freight ??= { from: 'Minoc', to: 'Vesper', at: now - 1000, index: 0 }
    : ledger.road ??= { from: 'Vesper', to: 'Minoc', at: now - 1000, index: 0 };
  if (now < route.at + 1000) return;
  let mob = courier(world, route);
  if (mob && !visible(world, mob)) {
    // The four non-container outfit items have no descendants. Walk only
    // this rider's slots, even on shards with millions of ground items.
    for (const serial of world._childrenByParent.get(mob.serial) ?? []) destroyItem(world, serial);
    world.removeMobile(mob.serial);
    delete route.serial;
    delete route.detour;
    mob = null;
    world.mutationJournal?.markMetaDirty?.();
  }
  if (route.index === distance) {
    [route.from, route.to] = [route.to, route.from];
    route.index = 0;
    delete route.dispatch;
  }
  if (!route.index) {
    if (freight) {
      if (route.cargo === undefined) route.cargo = freight.load(route, now);
      route.dispatch = (route.cargo?.label ?? 'Trade papers') + ' for ' + route.to + '!';
    } else route.dispatch ??= ledger.news.find(r => r.town === route.from && !r.relay)?.text;
  }
  const elapsed = Math.floor((now - route.at) / 1000);
  route.at = now;
  const before = route.index;
  if (!mob && !visible(world, position(route))) {
    // With no eyewitnesses the mail advances as one integer, including
    // catch-up after restart. Never replay a backlog of overdue arrivals.
    route.index = Math.min(distance, route.index + elapsed);
  } else {
    if (!mob) {
      const point = position(route);
      const z = findStandingZ(1, point.x, point.y, 0);
      if (z == null || resolveStep(1, point.x, point.y, z, point.x, point.y) == null) return;
      mob = world.createMobile({ ...point, z, name: freight ? 'Tomas the trader' : 'Alys the post rider',
        body: freight ? 0x190 : 0x191, hue: freight ? 0x83ef : 0x83ea, notoriety: 7, direction: direction(route) });
      mob.invulnerable = true;
      mob._artisan = { courier: true };
      route.serial = mob.serial;
      const colours = freight ? [0x421, 0x485] : [0x48f, 0x489];
      for (const [layer, itemId, hue] of [[3,0x170d,0x455], [6,0x1714,colours[1]],
        [22,0x1f03,colours[0]], [20,0x152c,colours[1]]]) {
        createItem(world, { itemId, layer, hue, parent: mob.serial, map: mob.map, movable: false });
      }
      update(world, mob);
    }
    const moved = advance(world, route, mob);
    route.delay = moved ? 0 : (route.delay ?? 0) + 1;
    if (!moved && route.delay % 10 === 1) world._ai?._broadcastSpeech?.(mob, 'The road is blocked. Send word to ' + route.to + '!', 53);
    if (moved && route.index % 40 === 2) world._ai?._broadcastSpeech?.(mob, route.dispatch || 'Letters for ' + route.to + '!', 70);
  }
  if (route.index === distance) {
    const report = freight ? freight.unload(route, now)
      : route.dispatch ? 'Word from ' + route.from + ' — ' + route.dispatch
      : 'The mail from ' + route.from + ' has reached the inn.';
    write(world, route.to, report, now, true);
    if (mob) world._ai?._broadcastSpeech?.(mob, report, 70);
    route.at = now + 20_000;
  }
  if (mob || route.index === distance || Math.floor(before / 30) !== Math.floor(route.index / 30)) {
    world.mutationJournal?.markMetaDirty?.();
  }
}
export { itinerary as northRoad, update as showTraveller };
