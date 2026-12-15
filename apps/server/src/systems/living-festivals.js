// Civic projects, the travelling pageant and two invitation societies.
// Each action is bound to the current district, stage and player. Only the
// server owns the answer, inventories, guest list and completion stamps.
import { mobileIncoming, playSound, removeEntity, staminaUpdate, worldItemSA } from '@uo/protocol';
import { createItem, destroyItem } from '../world/items.js';
import { findStandingZ, resolveStep } from '../world/movement.js';
import { clientUpdateRange, inRange, nearbyClients, nearbyItems, nearbyMobiles, MAX_UPDATE_RANGE } from '../world/visibility.js';
import { canCarry } from '../world/weight.js';
import { resolveBackpack, notifyInventory } from './economy/market-delivery.js';
import { DISTRICTS } from './housing/magincia-plants.js';
import { remember, honour } from './living-legends.js';
import { resourceStack, townOf } from './living-markets.js';

const ROTATION = 45 * 60_000;
const ORDERS = ['The Quiet Bell', 'Lantern Readers'];
const SONG = ['Amber', 'Pearl', 'Jade', 'Ruby'];
const HARP_NOTES = [1181, 1186, 1190, 1196];
const CANOPY = [[0x665,0x600,0x664],[0x5ff,0x608,0x602],[0x666,0x601,0x663]];
const RIDDLES = [
  ['Follow the initials. Every Raven Returns.', 'ERR', 'RER', 'EER'],
  ['Read the last letters of tell, ash, sea.', 'LHA', 'TAS', 'ESH'],
  ['Two places after A, B and C in the alphabet.', 'CDE', 'ABC', 'BCD'],
  ['Read the initials of Oar, Bell, Ash in reverse.', 'ABO', 'OBA', 'BAO'],
];
const PROJECTS = [
  { id: 'beacon', name: 'The Lantern Exchange', benefit: 'All local workshops restock 25% faster.',
    dx: -5, parts: [[0, 0, 0x1224], [-1, 0, 0xb20], [1, 0, 0xb20]],
    costs: [[0, 'iron ingots', 40], [1, 'logs', 30], [2, 'mandrake roots', 20]] },
  { id: 'well', name: 'The Pilgrims’ Grove', benefit: 'Rest for 20 stamina once a minute near the grove.',
    dx: 5, parts: [[0, 0, 0x1225], [0, -1, 0x0c37], [-1, 0, 0x0c37]],
    costs: [[1, 'logs', 40], [3, 'bolts of cloth', 20], [4, 'wheat', 20]] },
];
const lab = t => t === 'Green Acres' || t === 'Green Acres West';
function anchor(town) {
  if (lab(town)) return { x: 5782, y: 1132, map: town === 'Green Acres' ? 1 : 0 };
  // The Minoc district centre lies on a static obstruction. Use the
  // post stop just outside as the public gathering point.
  if (town === 'Minoc') return { x: 2482, y: 442, map: 1 };
  const place = DISTRICTS.find(([name]) => name === town);
  return place ? { x: place[1], y: place[2], map: 1 } : null;
}
const clock = now => Math.floor(now / ROTATION);
const fairTown = (town, now) => lab(town) ? town : DISTRICTS[clock(now) % DISTRICTS.length][0];
const region = (world, mob) => mob && world.mobiles.get(mob.serial) === mob && mob.client?.mobile === mob && !mob.client._closed
  && mob.hp > 0 && !mob.ghost && !mob.dead && (!mob.nodeUOWorldLayer || mob.nodeUOWorldLayer === 'base')
  ? townOf(mob) : null;
function data(world) {
  return world._festivals ??= { version: 1, works: {}, fairs: {} };
}
function announce(world, point, packet) {
  for (const viewer of nearbyClients(world, point, null, MAX_UPDATE_RANGE)) {
    if (!inRange(viewer, point, clientUpdateRange(viewer.client))) continue;
    try { viewer.client.send(packet); } catch { /* resynchronise at the next snapshot */ }
  }
}
function sound(actor, index) {
  try { actor.client.send(playSound({ soundId: HARP_NOTES[index] ?? 0x38 + index, x: actor.x, y: actor.y, z: actor.z })); }
  catch { /* the action has already been accepted */ }
}
function perform(world, actor, game) {
  const listener = actor.client;
  const key = 'fair-score:' + actor.serial;
  function ring(i) {
    if (actor.client !== listener || actor._annals?.game !== game || game.step !== -1
      || region(world, actor) !== game.town || !local(actor, anchor(game.town), 12)) return;
    sound(actor, game.score[i]);
    if (i + 1 < game.score.length) world._scheduler?.once(key, 450, () => ring(i + 1));
  }
  ring(0);
}
function local(actor, point, radius) {
  return point && inRange(actor, point, radius) && Math.abs(actor.z - (point.z ?? actor.z)) <= 10;
}
function site(world, town, dx, dy, parts) {
  const origin = anchor(town);
  const choices = [[0,0],[0,2],[0,-2],[2,0],[-2,0],[1,1],[-1,-1],[3,3],[-3,3]];
  const occupied = new Set();
  for (const it of nearbyItems(world, origin, 12)) occupied.add(it.x + ',' + it.y);
  for (const m of nearbyMobiles(world, origin, null, 12)) occupied.add(m.x + ',' + m.y);
  for (const [a,b] of choices) {
    const points = parts.map(([ox, oy, art]) => {
      const x = origin.x + dx + a + ox;
      const y = origin.y + dy + b + oy;
      if (occupied.has(x + ',' + y)) return null;
      // findStandingZ retains requestedZ on maps with no candidate floor.
      // Verify that the square can actually support a character as well.
      const floor = findStandingZ(origin.map, x, y, 0);
      const z = floor == null ? null : resolveStep(origin.map, x, y, floor, x, y);
      return z == null ? null : { itemId: art, x, y, z, map: origin.map };
    });
    if (points.every(p => p && Math.abs(p.z - points[0].z) <= 3)) return points;
  }
  return null;
}
function build(world, points, name, key) {
  const placed = [];
  try {
    for (const p of points) {
      const item = createItem(world, { ...p, movable: false, name, _noDecay: true, script: 'civic-marker',
        ...(p.itemId === 0xb20 ? { light: 1 } : {}) });
      placed.push(item);
      item._fairSet = key;
      item._noDecay = true;
    }
    return placed;
  } catch {
    for (const i of placed) destroyItem(world, i.serial);
    return null;
  }
}
function refresh(world, items) {
  for (const i of items) announce(world, i, worldItemSA({ ...i, flags: 0 }));
}
function defaults() {
  return { contributions: [0, 0, 0], revision: 0, complete: false };
}
function project(world, actor, town, p, source) {
  const cost = p.costs.find(([, , goal], i) => source.contributions[i] < goal);
  const near = local(actor, source.location ?? anchor(town), source.complete ? 5 : 12);
  const item = cost && near ? resourceStack(world, actor, cost[0]) : null;
  return {
    town, id: p.id, name: p.name, benefit: p.benefit, near, revision: source.revision,
    stack: item?.serial, complete: source.complete, wanted: cost?.[1],
    position: { ...(source.location ?? anchor(town)) },
    costs: p.costs.map(([, resource, goal], i) => ({ resource, goal, deposited: source.contributions[i] })),
  };
}
function contribute(world, actor, town, req, now) {
  const p = PROJECTS.find(entry => entry.id === req.id);
  if (!p || town !== req.town || !local(actor, anchor(town), 12)) return 'Reach the town square first.';
  const registry = data(world);
  const works = registry.works[town] ??= {};
  const row = works[p.id] ??= defaults();
  if (row.complete || row.revision !== req.revision) return 'That work order has changed.';
  const index = p.costs.findIndex(([, , goal], i) => row.contributions[i] < goal);
  const [resource, name, goal] = p.costs[index];
  const item = resourceStack(world, actor, resource, req.stack);
  if (!item || req.stack !== item.serial) return 'The offered materials have moved.';
  const done = index === p.costs.length - 1 && row.contributions[index] + 5 === goal;
  let placed;
  if (done) {
    const points = site(world, town, p.dx, 5, p.parts);
    if (!points) return 'The site is blocked. The order stays open.';
    placed = build(world, points, p.name, 'wonder:' + p.id + ':' + town);
    if (!placed) return 'Construction failed. The order stays open.';
    row.location = { x: points[0].x, y: points[0].y, z: points[0].z, map: points[0].map };
    row.complete = true;
    row.pieces = placed.map(i => i.serial);
  }
  row.revision++;
  row.contributions[index] += 5;
  item.amount -= 5;
  if (!item.amount) destroyItem(world, item.serial);
  else world.markEntityProperties?.(item, 'item');
  world.mutationJournal?.markMetaDirty?.();
  remember(world, actor, town + ' | ' + (done ? 'Completed ' : 'Helped build ') + p.name, now);
  notifyInventory(actor, item, !item.amount);
  if (!done) return 'Contributed five ' + name + '.';
  refresh(world, placed);
  return p.name + ' is open to everyone in ' + town + '.';
}
function rest(world, actor, town, now) {
  const grove = world._festivals?.works?.[town]?.well;
  if (!grove?.complete || !local(actor, grove.location, 5)) return 'Visit the completed grove.';
  if (actor._annals?.restedAt > now - 60_000) return 'Rest again in a minute.';
  if (actor.combatant || actor.warMode || actor._combatant) return 'Find peace before resting.';
  if (actor.stam >= actor.stamMax) return 'You are fully rested.';
  (actor._annals ??= {}).restedAt = now;
  actor.stam = Math.min(actor.stamMax, actor.stam + 20);
  world.markMobileVitals(actor);
  actor.client.send(staminaUpdate({ serial: actor.serial, current: actor.stam, max: actor.stamMax }));
  return 'The grove restores your stamina.';
}

function packFair(world, fair) {
  for (const serial of fair.pieces) {
    const item = world.items.get(serial);
    if (!item || item._fairSet !== fair.key || item.parent != null) continue;
    destroyItem(world, serial);
    announce(world, item, removeEntity(serial));
  }
  const host = world.mobiles.get(fair.host);
  if (host?._fairGuest === fair.key && !host.isPlayer && !host.client) {
    world.removeMobile(host.serial);
    announce(world, host, removeEntity(host.serial));
  }
}
function arrive(world, town, now) {
  const fair = data(world).fairs;
  if (fair[town]) return fair[town];
  const points = site(world, town, 0, -4, [[0, 0, 0xeb1], [-2, 0, 0xb20], [2, 0, 0xb20], [1, 1, 0x1810]]);
  if (!points) return null;
  const { x, y, z, map } = points[0];
  // A small open-front striped marquee. The roof sits above the lamp
  // posts and all nine components belong to this particular performance.
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    points.push({ x: x + i - 1, y: y + j - 1, z: z + (i === 1 && j === 1 ? 24 : 16), map,
      itemId: CANOPY[j][i], hue: (i + j) % 2 ? 0x489 : 0x48f });
  }
  const key = 'fair:' + clock(now) + ':' + town;
  const pieces = build(world, points, 'The Seven Bells / [carnival', key);
  if (!pieces) return null;
  const host = world.createMobile({ name: 'Lumi the Festival Wisp', x, y, z: z + 4, map, body: 58, hue: 0x48f, notoriety: 7 });
  host.invulnerable = true;
  host._fairGuest = key;
  fair[town] = { key, round: clock(now), host: host.serial, pieces: pieces.map(i => i.serial) };
  world.mutationJournal?.markMetaDirty?.();
  refresh(world, pieces);
  announce(world, host, mobileIncoming({ ...host, equipment: [] }));
  return fair[town];
}
function retire(world, now) {
  for (const [town, fair] of Object.entries(world._festivals?.fairs ?? {})) {
    if (fair.round === clock(now)) continue;
    delete world._festivals.fairs[town];
    packFair(world, fair);
    world.mutationJournal?.markMetaDirty?.();
  }
  const town = process.env.UO_LAB_CHILD === '1' ? 'Green Acres' : fairTown(null, now);
  if (!world._festivals?.fairs?.[town] && !nearbyClients(world, anchor(town), null, 30).next().done) {
    arrive(world, town, now);
  }
}
function play(world, actor, town, req, now, rng) {
  const round = clock(now);
  if (req.round !== round || town !== fairTown(town, now) || !local(actor, anchor(town), 12)) {
    return 'The carnival has moved. Visit the town on the playbill.';
  }
  const record = actor._annals ??= {};
  if (record.won === round) return 'You already won the prize for this visit.';
  if (req.action === 'begin') {
    if (record.game?.at > now - 3000) return 'Let the bells fall silent.';
    retire(world, now);
    if (!arrive(world, town, now)) return 'The square is blocked. Find the next fair.';
    const score = Array.from({ length: 5 }, () => Math.floor(rng() * SONG.length));
    record.game = { at: now, round, town, score, step: -1 };
    world.markEntityProperties(actor, 'mobile');
    perform(world, actor, record.game);
    return 'Remember the five lanterns. Then close the score and repeat the tune.';
  }
  const run = record.game;
  if (!run || run.round !== round || run.town !== town || req.at !== run.at || req.step !== run.step
    || now - run.at >= 90_000) return 'That score has expired. Start a new tune.';
  if (req.action === 'hide' && run.step === -1) {
    run.step = 0;
  } else if (req.action === 'note' && run.step >= 0) {
    if (run.score[run.step] !== req.note) {
      delete record.game;
      world.markEntityProperties(actor, 'mobile');
      return 'Wrong bell. Try a new tune.';
    }
    if (run.step === run.score.length - 1) {
      const pack = resolveBackpack(world, actor);
      if (!pack || !canCarry(world, actor, 1)) return 'Make room in your backpack and ring the last bell again.';
      const prize = createItem(world, { itemId: 0x1810, name: 'The Seven Bells of ' + town, hue: 0x48f,
        parent: pack.serial, map: actor.map, gridX: 45, gridY: 45, weight: 1, stackable: false,
        _legend: { version: 1, revision: 1, bearer: actor.serial, triumphs: 0, signature: 'Lumi',
          entries: [{ at: now, kind: 'trophy', text: 'Won by ' + actor.name + ' in ' + town + ' / show ' + round }] } });
      record.won = round;
      delete record.game;
      remember(world, actor, 'Played the five lanterns in ' + town, now);
      honour(world, actor, 'Bellkeeper', now);
      notifyInventory(actor, prize);
      sound(actor, 7);
      return 'You won a commemorative glass! Look in your pack.';
    }
    sound(actor, req.note);
    run.step++;
  } else return 'Close the score before playing.';
  world.markEntityProperties(actor, 'mobile');
  return '';
}

function chamber(town, order) {
  const target = anchor(town);
  if (lab(town)) return { ...target, x: order === 0 ? 5760 : 5738, y: order === 0 ? 1152 : 1132 };
  // Level patches for each tapestry and both braziers on Trammel.
  const [dx,dy] = town === 'Britain' && !order ? [14,3]
    : town === 'Yew' && !order ? [12,7]
    : town === 'Minoc' && order ? [-12,5]
    : [order === 0 ? 12 : -12, town === 'Moonglow' ? 4 : 6];
  return { ...target, x: target.x + dx, y: target.y + dy };
}
// A lodge is a real set of non-blocking world decorations. The client
// receives its serials only after admission. The membership check is also
// used by normal movement streaming, resync and direct object queries.
function unveil(world, town, order, actor) {
  const rooms = data(world).lodges ??= {};
  const key = 'lodge:' + town + ':' + order;
  const center = chamber(town, order);
  if (!rooms[key]) {
    const floor = findStandingZ(center.map, center.x, center.y, actor.z) ?? actor.z;
    const points = [
      [-1,-2,0xeaa], [0,-2,0xeab], [1,-2,0xeac], [-1,0,0xa28], [1,0,0xa28],
      [0,-1,order ? 0xff1 : 0xeb1], [-1,1,0x1f14], [1,1,0x1f14],
    ].map(([dx,dy,itemId]) => ({
      itemId, x: center.x + dx, y: center.y + dy, z: floor, map: center.map,
      hue: order ? 0x489 : 0x48f, _lodgeOrder: order,
    }));
    const pieces = build(world, points, ORDERS[order] + ' / [society', key);
    if (!pieces) return;
    rooms[key] = { order, pieces: pieces.map(p => p.serial) };
    world.mutationJournal?.markMetaDirty?.();
  }
  for (const serial of rooms[key].pieces) {
    const item = world.items.get(serial);
    if (item?._lodgeOrder !== order || item._fairSet !== key) continue;
    for (const viewer of nearbyClients(world, item, null, MAX_UPDATE_RANGE)) {
      if (viewer._annals?.order?.id !== order || !inRange(viewer, item, clientUpdateRange(viewer.client))) continue;
      try {
        viewer.client.send(worldItemSA({ ...item, flags: 0 }));
        viewer.client._visibleItems?.add(serial);
      } catch { /* resync when the member reconnects */ }
    }
  }
}
function conceal(world, actor, order) {
  for (const room of Object.values(world._festivals?.lodges ?? {})) {
    if (room.order !== order) continue;
    for (const serial of room.pieces) {
      const item = world.items.get(serial);
      if (item?._lodgeOrder !== order) continue;
      if (!actor.client._visibleItems?.delete?.(serial) && !inRange(actor, item, MAX_UPDATE_RANGE)) continue;
      try { actor.client.send(removeEntity(serial)); } catch { /* already disconnected */ }
    }
  }
}
function trial(world, actor, town, req, now, rng, night) {
  const ledger = actor._annals ??= {};
  if (req.action === 'resign') {
    if (!ledger.order || req.order !== ledger.order.id) return 'No matching membership.';
    conceal(world, actor, ledger.order.id);
    delete ledger.order;
    world.markEntityProperties(actor, 'mobile');
    return 'You returned your seal.';
  }
  if (ledger.order) {
    const membership = ledger.order;
    if (req.action !== 'watch' || !night || req.order !== membership.id
      || !local(actor, chamber(town, membership.id), 6)) return 'Attend the hidden watch after dark.';
    if (membership.watchAt > now - 24 * 60_000) return 'A new watch begins after 24 minutes.';
    membership.watchAt = now;
    membership.duties = Math.min(membership.duties + 1, 9999);
    unveil(world, town, membership.id, actor);
    if (membership.duties === 7) honour(world, actor, 'Keeper of the Seal', now);
    const circles = data(world).circles ??= [[], []];
    const circle = circles[membership.id];
    circle.unshift({ town, at: now, name: String(actor.name).slice(0, 26) });
    circle.length = Math.min(circle.length, 20);
    world.mutationJournal?.markMetaDirty?.();
    world.markEntityProperties(actor, 'mobile');
    return 'Your watch has been entered in the order’s private ledger.';
  }
  if (req.action === 'seek') {
    if (!Number.isInteger(req.order) || !ORDERS[req.order] || !local(actor, anchor(town), 12)) {
      return 'Find the town square to request a cipher.';
    }
    if (ledger.cipher?.at > now - 20_000) return 'Wait for the next messenger.';
    ledger.cipher = { id: req.order, town, at: now, index: Math.floor(rng() * RIDDLES.length),
      shift: Math.floor(rng() * 3) };
    world.markEntityProperties(actor, 'mobile');
    return 'Take the cipher to the meeting place at night.';
  }
  const cipher = ledger.cipher;
  if (req.action !== 'solve' || !cipher || req.at !== cipher.at || cipher.town !== town || now - cipher.at >= 1800_000
    || !night || !local(actor, chamber(town, cipher.id), 6)) return 'Return with a valid cipher between 21:00 and 06:00.';
  if (!Number.isInteger(req.answer) || req.answer < 0 || req.answer >= 3) return 'Invalid seal.';
  if ((req.answer + cipher.shift) % 3 !== 0) {
    cipher.at = now;
    cipher.failed = true;
    world.markEntityProperties(actor, 'mobile');
    return 'The seal is broken. Request another cipher in twenty seconds.';
  }
  if (cipher.failed) return 'That seal was broken.';
  ledger.order = { id: cipher.id, duties: 0 };
  unveil(world, town, ledger.order.id, actor);
  delete ledger.cipher;
  world.markEntityProperties(actor, 'mobile');
  sound(actor, 6);
  return 'Welcome to ' + ORDERS[ledger.order.id] + '.';
}

export function createFestivals({ world, dayNight, rng = Math.random }) {
  let busy = false;
  const night = now => {
    const hour = dayNight?.hourOfDay?.(now) ?? 12;
    return hour >= 21 || hour < 6;
  };
  return {
    retire: now => retire(world, now),
    festivalMarker(actor, item) {
      const town = region(world, actor);
      if (!town || !item || item.parent != null || world.items.get(item.serial) !== item || !local(actor, item, 3)) return null;
      const data = world._festivals;
      const lodge = data?.lodges?.[item._fairSet];
      if (lodge && lodge.order === actor._annals?.order?.id && lodge.pieces.includes(item.serial)) return 'society';
      if (data?.fairs?.[town]?.pieces.includes(item.serial)) return 'carnival';
      if (Object.values(data?.works?.[town] ?? {}).some(p => p.pieces?.includes(item.serial))) return 'wonders';
      return null;
    },
    projects(actor) {
      const town = region(world, actor);
      if (!town) return [];
      return PROJECTS.map(p => project(world, actor, town, p, world._festivals?.works?.[town]?.[p.id] ?? defaults()));
    },
    carnival(actor, now = Date.now()) {
      const district = region(world, actor);
      const town = fairTown(district, now);
      const round = clock(now);
      const run = actor._annals?.game;
      const near = town === district && local(actor, anchor(town), 12);
      const active = near && run?.round === round && run.town === town && now - run.at < 90_000;
      return {
        town, round, near, point: anchor(town), next: fairTown(district, now + ROTATION),
        remaining: Math.ceil(((round + 1) * ROTATION - now) / 60_000), won: actor._annals?.won === round,
        bells: [...SONG], step: active ? run.step : null, at: active ? run.at : null,
        score: active && run.step === -1 ? run.score.map(i => SONG[i]) : null,
      };
    },
    society(actor, now = Date.now()) {
      const town = region(world, actor);
      const cipher = actor._annals?.cipher;
      const member = actor._annals?.order;
      const common = { town, night: night(now), orders: [...ORDERS], square: town ? anchor(town) : null };
      if (member) return { ...common, member: { ...member }, chamber: town ? chamber(town, member.id) : null,
        messages: structuredClone(world._festivals?.circles?.[member.id]?.slice(0, 4) ?? []) };
      if (cipher && !cipher.failed && now - cipher.at < 1800_000) {
        const [clue, ...choices] = RIDDLES[cipher.index];
        return { ...common, clue, at: cipher.at, target: cipher.town, chamber: chamber(cipher.town, cipher.id),
          order: cipher.id, choices: choices.map((_, i) => choices[(i + cipher.shift) % 3]) };
      }
      return common;
    },
    festivalAction(actor, req, now = Date.now()) {
      const town = region(world, actor);
      if (busy || !town || !req) return 'Visit a town on Trammel or Green Acres.';
      const commit = () => {
        switch (req.action) {
          case 'build': return contribute(world, actor, town, req, now);
          case 'rest': return rest(world, actor, town, now);
          case 'begin': case 'hide': case 'note': return play(world, actor, town, req, now, rng);
          case 'seek': case 'solve': case 'resign': case 'watch': return trial(world, actor, town, req, now, rng, night(now));
          default: return 'Unknown action.';
        }
      };
      busy = true;
      try { return world.mutationJournal?.withWorldMeta ? world.mutationJournal.withWorldMeta(commit) : commit(); }
      finally { busy = false; }
    },
  };
}
