import { removeEntity } from '@uo/protocol';
import { nearbyItems, nearbyMobiles, nearbyClients, inRange, clientUpdateRange, MAX_UPDATE_RANGE } from '../world/visibility.js';
import { findStandingZ, resolveStep } from '../world/movement.js';
import { lineOfSight } from '../world/los.js';
import { createItem, destroyItem } from '../world/items.js';
import { museum, remember } from './living-legends.js';
import { townOf } from './living-markets.js';
import { DISTRICTS } from './housing/magincia-plants.js';

const marker = 'civic-marker';
const lived = (w,m) => m && w.mobiles.get(m.serial) === m && m.client?.mobile === m && !m.client._closed
  && m.hp > 0 && !m.ghost && !m.dead && (!m.nodeUOWorldLayer || m.nodeUOWorldLayer === 'base');
function broadcast(world, item, removed = false) {
  for (const viewer of nearbyClients(world, item, null, MAX_UPDATE_RANGE)) {
    const client = viewer.client;
    if (!inRange(viewer, item, clientUpdateRange(client))) continue;
    try {
      if (removed) {
        client.send(removeEntity(item.serial));
        client._visibleItems?.delete?.(item.serial);
      } else client.sendItem?.(item); // preserve per-client house concealment
    } catch { /* resync when the viewer reconnects */ }
  }
}

function anchor(town) {
  if (town === 'Green Acres' || town === 'Green Acres West') {
    return { x: 5782, y: 1132, z: 0, map: town === 'Green Acres' ? 1 : 0 };
  }
  const district = DISTRICTS.find(d => d[0] === town);
  return district && { x: district[1], y: district[2], map: 1, z: 0 };
}
function site(world, origin, allowed, radius) {
  const occupied = new Set();
  for (const i of nearbyItems(world, origin, radius)) {
    occupied.add(i.x + ',' + i.y + ',' + i.z);
  }
  for (const m of nearbyMobiles(world, origin, null, radius)) occupied.add(m.x + ',' + m.y + ',' + m.z);
  for (let r = radius; r > 0; r--) {
    for (const [dx,dy] of [[1,-1],[0,1],[1,0],[0,-1],[-1,0],[-1,1],[-1,-1],[1,1]]) {
      const x = origin.x + r * dx, y = origin.y + r * dy;
      if (!allowed(x, y)) continue;
      const z = findStandingZ(origin.map, x, y, origin.z);
      if (z == null || occupied.has(x + ',' + y + ',' + z) || resolveStep(origin.map, x, y, z, x, y) !== z) continue;
      if (radius <= 2 && (Math.abs(z - origin.z) > 5 || !lineOfSight(origin.map, origin, { x,y,z,map:origin.map }))) continue;
      return { x, y, z, map: origin.map };
    }
  }
  return null;
}

export function createGalleries({ world, houses }) {
  const dirty = () => world.mutationJournal?.markMetaDirty?.();
  const houseFor = m => houses?.houseAt?.(m.x, m.y, m.map);
  const own = actor => world._museum?.venues?.[actor.serial];
  function live(row) {
    const item = world.items.get(row.serial);
    return item?.script === marker && item._fairSet === row.key ? item : null;
  }
  function valid(row) {
    const item = live(row), house = houses?.get?.(row.house);
    return item && item.parent == null && house && houseFor(item) === house && house.ownerSerial === row.owner
      && house.lockdowns.has(row.serial) && item.lockedDown && !item.movable;
  }
  function erase(row) {
    const item = live(row);
    const house = row.house && houses?.get?.(row.house);
    if (house?.lockdowns.delete(row.serial)) houses.markChanged?.();
    if (item) {
      destroyItem(world, item.serial);
      broadcast(world, item, true);
    }
    dirty();
  }
  function refresh() {
    // At most 64 house records and nine stones, independent of world size.
    const book = world._museum;
    if (!book) return;
    if (houses) {
      for (const [owner,row] of Object.entries(book.venues ?? {})) {
        if (valid(row)) continue;
        erase(row);
        delete book.venues[owner];
      }
    }
    for (const [town,row] of Object.entries(book.stones ?? {})) {
      if (live(row) && book.memorials.some(m => m.town === town)) continue;
      erase(row);
      delete book.stones[town];
    }
  }
  function memorial(actor) {
    const town = townOf(actor), origin = anchor(town);
    if (!origin) return null;
    const stones = museum(world).stones ??= {};
    if (stones[town] && live(stones[town])) return town;
    const location = site(world, origin, (x,y) => !houses?.houseAt?.(x, y, origin.map), 10);
    if (!location) return null;
    const key = 'memorial:' + town;
    const stone = createItem(world, { ...location, script: marker, name: 'Fallen heroes of ' + town,
      itemId: 0x0ed4, hue: 0x0489, movable: false, _noDecay: true, _fairSet: key });
    stones[town] = { serial: stone.serial, key, location };
    dirty();
    broadcast(world, stone);
    return town;
  }
  function gallery(actor) {
    const house = actor && houseFor(actor);
    const venue = actor && own(actor);
    const stone = actor && world._museum?.stones?.[townOf(actor)];
    return {
      eligible: lived(world, actor) && house?.ownerSerial === actor.serial && !house.editing,
      house: house?.id, count: world._museum?.exhibits.filter(e => e.curator === actor.serial).length ?? 0,
      venue: venue && valid(venue) ? structuredClone(venue) : null,
      stone: stone && live(stone) ? { ...stone.location } : null,
    };
  }
  function curate(actor, req, now = Date.now()) {
    if (!lived(world, actor) || !houses) return 'Return to your home.';
    const current = own(actor);
    if (req.action === 'close') {
      if (!current || req.serial !== current.serial) return 'The gallery changed.';
      delete world._museum.venues[actor.serial];
      erase(current);
      return 'Your museum has closed. Your public records remain available.';
    }
    const house = houseFor(actor);
    if (req.action !== 'open' || !house || house.ownerSerial !== actor.serial ||
        req.house !== house.id || house.editing) return 'Stand inside a house that you own.';
    const title = Array.from(String(req.title ?? '').replace(/[\p{C}<>{}]/gu, '').trim()).slice(0, 27).join('');
    if (!title) return 'Choose a name for your exhibition.';
    const book = museum(world);
    if (!book.exhibits.some(e => e.curator === actor.serial)) return 'First exhibit a keepsake from Items.';
    if (current) return 'Close the existing museum before opening another.';
    const venues = book.venues ??= {};
    if (Object.keys(venues).length >= 64) return 'The registry is full.';
    if (!houses.canLockDown(house, actor)) return 'The house needs a free lockdown.';
    const location = site(world, actor, (x,y) => houses.houseAt(x, y, actor.map) === house, 2);
    if (!location) return 'Find clear floor space for your display.';
    const key = 'venue:' + house.id + ':' + actor.serial;
    const lectern = createItem(world, { ...location, itemId: 0x0b0c, hue: 0x0489,
      name: title + ' / museum', script: marker, _fairSet: key, _noDecay: true,
      lockedDown: true, house: house.id, movable: false });
    venues[actor.serial] = { title, owner: actor.serial, house: house.id, serial: lectern.serial, key, location };
    house.lockdowns.add(lectern.serial);
    houses.markChanged?.();
    remember(world, actor, 'Opened a museum, ' + title, now);
    dirty();
    broadcast(world, lectern);
    return 'Your museum is open. Visitors may double-click the display.';
  }
  function visit(actor, serial) {
    const item = world.items.get(serial);
    if (!item || item.script !== marker || !lived(world, actor) || item.parent != null ||
        !inRange(actor, item, 3) || Math.abs(actor.z - item.z) > 6 || !lineOfSight(actor.map, actor, item)) return null;
    const gallery = world._museum;
    const stone = gallery?.stones?.[townOf(item)];
    if (stone && stone.serial === serial && live(stone)) {
      const town = townOf(item);
      return { title: 'The fallen of ' + town,
        memorials: gallery.memorials.filter(m => m.town === town).map(m => ({ at: m.at, text: m.text })) };
    }
    const owner = houseFor(item)?.ownerSerial;
    const row = gallery?.venues?.[owner];
    if (!row || row.serial !== serial || !valid(row)) return null;
    const house = houses.get(row.house);
    const role = houses.roleOf(house, actor.serial);
    if (houseFor(actor) !== house || role === 'banned' || (role === 'visitor' && !house.isPublic) ||
        actor.client.ctx?.wards?.concealed?.(house, actor)) return null;
    return { title: row.title, exhibits: gallery.exhibits.filter(e => e.curator === owner)
      .map(e => ({ title: e.title, author: e.author, entries: structuredClone(e.entries), art: e.art, hue: e.hue })) };
  }
  return { memorial, refresh, gallery, curate, visit };
}
