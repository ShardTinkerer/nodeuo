// Vice vs Virtue. The balance and side belong to an account, combat consent
// belongs to an explicitly enrolled character. A public siege lasts up to
// three days. A win closes that window until the next city in the rotation.
import { getItemByTag } from '../../content/items/registry.js';
import { alive, beside, changed, inform, online, showItem, transaction } from '../frontier-common.js';
import { notifyInventory } from '../economy/market-delivery.js';
import { deliverEventItem } from '../rewards/event-delivery.js';
import { accountKey, battleOpponents, onField, participant } from './vvv-rules.js';

const SIDES = Object.freeze(['vice', 'virtue']);
const SITES = {
  britain: [1495, 1629, 10], minoc: [2478, 439, 15], trinsic: [1846, 2745, 0],
  yew: [633, 858, 0], magincia: [3713, 2113, 19], moonglow: [4406, 1045, -2],
  jhelom: [1417, 3821, 0], vesper: [2895, 676, 0], skarabrae: [598, 2148, 0],
};
const CITIES = Object.freeze(Object.keys(SITES));
const SIEGE_INTERVAL_MS = 3 * 24 * 60 * 60 * 1000;
const REJOIN_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;
const HOLD_MS = 300_000;
const STORE = [
  'vvv-crimson-cincture', 'vvv-banner-virtue', 'vvv-banner-vice', 'vvv-trap-kit',
  'vvv-vendor-search-deed', 'vvv-battle-standard', 'vvv-brazier', 'vvv-silver-net',
  'vvv-throne-of-victory', 'vvv-war-horse-token',
];
export const VVV_CONST = Object.freeze({ SIDES, CITIES, SIEGE_INTERVAL_MS, REJOIN_COOLDOWN_MS, HOLD_MS });

// The existing script API has global city lookups. Commands and combat use
// their actor's own world even if a test or a second shard is also loaded.
let primaryWorld = {};
export function attachWorld(world) { primaryWorld = world; }

function ledger(world) {
  return world._vvv ??= { version: 1, people: {}, holders: {}, siege: null, nextAt: 0, rotation: 0 };
}

export function signUp(player, side) {
  if (!SIDES.includes(side)) return { ok: false, reason: 'bad-side' };
  const key = accountKey(player);
  if (!key) return { ok: false, reason: 'no-account' };
  const world = player._world ?? primaryWorld;
  const book = ledger(world);
  const old = book.people[key];
  const now = Date.now();
  if (old?.leftAt && now < old.leftAt + REJOIN_COOLDOWN_MS) {
    return { ok: false, reason: 'cooldown', expiresAt: old.leftAt + REJOIN_COOLDOWN_MS };
  }
  if (old?.side && old.side !== side) return { ok: false, reason: 'other-side' };
  if (old?.characters.includes(player.serial)) return { ok: false, reason: 'already-joined' };
  const row = old ?? { points: 0, characters: [], battles: 0, wins: 0, kills: 0, deaths: 0, captureSeconds: 0, pending: 0 };
  if (!row.side) Object.assign(row, { side, joinedAt: now, leftAt: 0 });
  row.characters.push(player.serial);
  row.name = player.name;
  book.people[key] = row;
  changed(world);
  tick(now, world);
  return { ok: true, side };
}

export function leave(player) {
  const world = player?._world ?? primaryWorld;
  const row = participant(player, world);
  if (!row) return false;
  row.characters = row.characters.filter(id => id !== player.serial);
  if (!row.characters.length) {
    row.leftAt = Date.now();
    row.side = null;
    row.mission = null;
  } else row.name = world.mobiles?.get(row.characters[0])?.name ?? row.name;
  if (world._vvv.siege?.capture?.serial === player.serial) world._vvv.siege.capture = null;
  changed(world);
  return true;
}

export function sideOf(player) {
  return participant(player, player?._world ?? primaryWorld)?.side ?? null;
}

export function points(player) {
  return (player?._world ?? primaryWorld)._vvv?.people[accountKey(player)]?.points ?? 0;
}

function removeMarker(world, siege) {
  const marker = world.items?.get(siege?.marker);
  if (!marker || marker.definitionId !== 'vvv-siege-marker' || marker.parent || marker.movable) return;
  showItem(world, marker, true);
  world.destroyItem(marker.serial);
}

/** Start the next siege. An optional script-supplied sigil remains script-owned. */
export function startSiege(cityName, sigilSerial = null, world = primaryWorld, now = Date.now()) {
  if (!CITIES.includes(cityName)) return false;
  const book = ledger(world);
  const [x, y, z] = SITES[cityName];
  transaction(world, () => {
    removeMarker(world, book.siege);
    book.rotation = (CITIES.indexOf(cityName) + 1) % CITIES.length;
    book.nextAt = now + SIEGE_INTERVAL_MS;
    book.siege = { city: cityName, x, y, z, map: 0, startedAt: now, endsAt: book.nextAt, sigilSerial, capture: null };
    changed(world);
  });
  return true;
}

export function captureCity(cityName, side, world = primaryWorld) {
  if (!SIDES.includes(side) || !CITIES.includes(cityName)) return false;
  const book = ledger(world);
  if (book.siege?.city !== cityName) return false;
  transaction(world, () => {
    removeMarker(world, book.siege);
    book.holders[cityName] = side;
    book.siege = null;
    changed(world);
  });
  return true;
}

export function holderOf(cityName, world = primaryWorld) {
  return CITIES.includes(cityName) ? world._vvv?.holders[cityName] ?? null : null;
}

export function activeSiege(cityName, world = primaryWorld) {
  const s = world._vvv?.siege;
  return s?.city === cityName ? s : null;
}

export function citiesUnderSide(side, world = primaryWorld) {
  return SIDES.includes(side) ? CITIES.filter(c => holderOf(c, world) === side) : [];
}

function missions(s) {
  return !s ? [] : [
    { id: 'capture-' + s.city + '-stronghold', title: 'Capture ' + s.city, event: 'capture',
      goal: 'Hold the standard for five minutes', count: 1, value: 200 },
    { id: 'slay-3-enemy-guards', title: 'Break the enemy line', event: 'kill',
      goal: 'Defeat three enemy players on the field', count: 3, value: 50 },
    { id: 'defend-the-banner', title: 'Defend the banner', event: 'contest',
      goal: 'Interrupt two enemy holds of at least 30s', count: 2, value: 100 },
  ];
}

function enter(row, siege) {
  if (row.lastBattle === siege.startedAt) return;
  row.lastBattle = siege.startedAt;
  row.battles++;
}

function advance(row, siege, player, event) {
  const m = row.mission;
  if (!m || m.done || m.battle !== siege.startedAt || m.event !== event) return;
  m.progress++;
  if (m.progress < m.count) return;
  m.done = true;
  row.pending += m.value;
  inform(player, `Mission complete! Use [vvv claim for ${m.value} points.`);
}

/** Score only opposing accounts on the open field. A victim cannot be farmed. */
export function recordKill(killer, victim, now = Date.now()) {
  const siege = victim?._world?._vvv?.siege;
  if (siege?.capture && siege.capture.serial === victim.serial) {
    siege.capture = null;
    changed(victim._world);
  }
  if (!battleOpponents(killer, victim, now)) return 0;
  const world = killer._world;
  const win = participant(killer), loss = participant(victim);
  changed(world);
  if (now < loss.nextScoreAt) return 0;
  loss.nextScoreAt = now + 300_000;
  enter(win, siege);
  enter(loss, siege);
  win.kills++;
  loss.deaths++;
  const tier = loss.points < 100 ? 1 : loss.points < 500 ? 2 : 3;
  win.points += tier;
  advance(win, siege, killer, 'kill');
  inform(killer, `VvV victory over ${victim.name} (+${tier} points).`);
  return tier;
}

function canHold(player, siege) {
  return alive(player) && online(player._world, player) && !player.hidden && !(player.flags & 0x80)
    && !player.invulnerable && onField(player, siege, 5) && beside(player, siege, 5);
}

/** One constant-time check per second. No world scans, including during a hold. */
export function tick(now = Date.now(), world = primaryWorld) {
  const book = ledger(world);
  if (now >= book.nextAt) startSiege(CITIES[book.rotation], null, world, now);
  const s = book.siege;
  if (!s?.capture) return;
  const holder = world.mobiles.get(s.capture.serial);
  const row = participant(holder, world);
  if (!row || row.side !== s.capture.side || !canHold(holder, s)) {
    s.capture = null;
    changed(world);
    inform(holder, 'VvV capture interrupted.');
    return;
  }
  if (now < s.capture.startedAt + HOLD_MS) return;
  row.wins++;
  row.captureSeconds += HOLD_MS / 1000;
  row.pending += 100;
  advance(row, s, holder, 'capture');
  captureCity(s.city, row.side, world);
  inform(holder, `${row.side} captured ${s.city}! Use [vvv claim to collect your points.`);
}

/** Buy an artifact at a faction vendor. Reject zero, negative and untrusted numeric values. */
export function buyArtifact(player, cost) {
  const world = player?._world ?? primaryWorld;
  const row = participant(player, world);
  if (!row || !Number.isSafeInteger(cost) || cost <= 0 || row.points < cost) return false;
  row.points -= cost;
  changed(world);
  return true;
}

function reward(tag) {
  const def = STORE.includes(tag) && getItemByTag(tag);
  return Number.isSafeInteger(def?.battleCost) && def.battleCost > 0 ? def : null;
}

function purchase(world, player, row, tag) {
  const def = reward(tag);
  if (!def) return 'That item is not sold here.';
  if (row.points < def.battleCost) return 'Not enough battle points.';
  return transaction(world, () => {
    const item = deliverEventItem(world, player, { definitionId: tag, weight: def.weight });
    if (!item) return 'Make room in your backpack.';
    if (!buyArtifact(player, def.battleCost)) {
      world.destroyItem(item.serial);
      return 'Purchase cancelled.';
    }
    notifyInventory(player, item);
    return `Received ${item.name}. You have ${row.points} battle points left.`;
  });
}

/** All game-changing actions other than sign-up and withdrawal. */
export function act(player, action, arg) {
  const world = player._world;
  const row = participant(player);
  if (!row) return 'Enlist with [vvv join vice or [vvv join virtue first.';
  if (!online(world, player) || !alive(player)) return 'You must be alive to participate.';
  const now = Date.now();
  tick(now, world);
  if (action === 'buy') return purchase(world, player, row, arg);
  if (action === 'claim') {
    if (!row.pending) return 'No battle reward available.';
    const reward = row.pending;
    row.points += reward;
    row.pending = 0;
    changed(world);
    return `Claimed ${reward} points. Balance: ${row.points}.`;
  }
  const s = world._vvv.siege;
  if (!s) return 'No active siege.';
  if (action === 'mission') {
    const offer = missions(s).find(m => m.id === arg);
    if (!offer) return 'No such mission in this battle.';
    if (row.mission?.battle === s.startedAt) return 'You have already taken a mission for this siege.';
    row.mission = { ...offer, battle: s.startedAt, progress: 0, done: false };
    enter(row, s);
    changed(world);
    return 'Mission accepted: ' + offer.goal + '.';
  }
  if (action !== 'capture' && action !== 'contest') return 'Unknown battle action.';
  if (!canHold(player, s)) return `Stand visible within 5 tiles of ${s.city} (${s.x}, ${s.y}) in Felucca.`;
  if (action === 'contest') {
    const holder = world.mobiles.get(s.capture?.serial);
    if (!battleOpponents(player, holder, now)) return 'There is no opposing capture to contest.';
    enter(row, s);
    if (now - s.capture.startedAt >= 30_000) advance(row, s, player, 'contest');
    s.capture = null;
    changed(world);
    inform(holder, `${player.name} interrupted your hold!`);
    return 'Enemy hold broken. Use [vvv capture to begin your hold.';
  }
  if (s.capture) return 'The standard is already in play.';
  if (s.endsAt - now < HOLD_MS) return 'There is no time left for a full hold.';
  if (!s.sigilSerial && !world.items.has(s.marker)) {
    transaction(world, () => {
      const marker = world.createItem({
        x: s.x, y: s.y, z: s.z, map: 0, movable: false, itemId: 0x15a0, hue: 0x47e,
        definitionId: 'vvv-siege-marker', name: 'Contested standard — [vvv standard',
      });
      s.marker = marker.serial;
      changed(world);
      showItem(world, marker);
    });
  }
  enter(row, s);
  s.capture = { startedAt: now, serial: player.serial, side: row.side };
  changed(world);
  return 'Hold the standard for five minutes. Stay visible within five tiles.';
}

/** Return only public, view-specific fields, never account keys or character serials. */
export function panel(player, view, page = 1) {
  const world = player._world, now = Date.now();
  tick(now, world);
  const book = world._vvv, s = book.siege;
  const row = participant(player), side = row?.side;
  const data = { side: side ?? 'none', points: row?.points ?? 0, cities: citiesUnderSide(side, world) };
  if (view === 'rewards') {
    data.rewards = STORE.map(reward).filter(Boolean).map(def => ({
      tag: def.tagId, name: def.name, cost: def.battleCost,
    }));
  } else if (view === 'missions') {
    const selected = row?.mission?.battle === s?.startedAt ? row?.mission : null;
    data.missions = missions(s).map(m => ({
      id: m.id, title: m.title, goal: m.goal, reward: m.value + ' points',
      active: !!row && !selected, progress: selected?.id === m.id ? selected.progress + '/' + m.count : '',
    }));
  } else if (view === 'stats') {
    const { battles = 0, wins = 0, kills = 0, deaths = 0, captureSeconds = 0 } = row ?? {};
    data.stats = { battles, wins, kills, deaths, captureSeconds, points: data.points,
      rank: wins >= 10 ? 'Marshal' : wins > 0 ? 'Standard bearer' : 'Initiate' };
  } else if (view === 'members') {
    const rows = side ? Object.values(book.people).filter(r => r.side === side) : [];
    data.pages = Math.max(1, Math.ceil(rows.length / 14));
    data.page = Math.max(1, Math.min(data.pages, page | 0));
    data.members = rows.slice((data.page - 1) * 14, data.page * 14).map(({ name, kills, deaths, points }) =>
      ({ name, kills, deaths, points }));
  } else {
    const status = {
      city: s?.city, x: s?.x, y: s?.y, owner: holderOf(s?.city, world),
      captureProgress: s?.capture ? Math.min(100, Math.floor(100 * (now - s.capture.startedAt) / HOLD_MS)) : 0,
      contestedBy: s?.capture?.side, rewardAvailable: !!row?.pending, pending: row?.pending ?? 0,
      nextAt: book.nextAt,
    };
    if (view === 'standard') data.sigil = status;
    else {
      status.virtueCount = status.viceCount = 0;
      for (const r of Object.values(book.people)) {
        if (r.side) status[r.side + 'Count']++;
      }
      data.status = status;
    }
  }
  return data;
}
