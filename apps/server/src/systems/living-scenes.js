import { NodeUODelivery, NodeUOJsonKind } from '@uo/nodeuo-protocol';
import { sendNodeUOFeature } from '../net/handlers/nodeuo-modern.js';
import { canQueryMobile, queryTarget } from '../net/handlers/query-visibility.js';
import { clientUpdateRange, inWorldLayer } from '../world/visibility.js';
import { clean, distance, online } from './frontier-common.js';
import { partItem } from './living-yards.js';

export const negotiated = (state) => !!state?.nodeUOJsonTransport && !!state.supportsNodeUO?.('world.living');

export function homeOf({ houses, wards }, m) {
  const h = houses?.houseAt?.(m.x, m.y, m.map);
  if (!h || h.editing || wards?.concealed?.(h, m) || !inWorldLayer(m, h)) return null;
  const role = houses.roleOf(h, m.serial);
  if (role === 'banned' || (!h.isPublic && !['owner', 'coowner', 'friend'].includes(role))) return null;
  return h;
}

export function homeRecord(ctx, house) {
  const site = house && ctx.world._livingWorld?.places?.homes[house.id];
  return site &&
    house.ownerSerial === site.owner &&
    site.map === house.map &&
    ctx.houses.houseAt(site.x, site.y, site.map) === house
    ? site
    : null;
}

function viewOf(site, parts, actor) {
  const { id, name, x, y, z, map, radius, phase, health, spell } = site;
  const history = site.owner && site.owner !== actor.serial ? [] : site.history.slice(0, 5);
  return { id, name, x, y, z, map, radius, phase, health, spell, history, parts };
}
function visibleSites(ctx, state) {
  const { mobile: actor } = state,
    ledger = ctx.world._livingWorld?.places;
  if (!ledger) return [];
  const sites = [];
  const home = homeRecord(ctx, homeOf(ctx, actor));
  if (home?.spell && distance(actor, home) <= home.radius && Math.abs(actor.z - home.z) <= 8)
    sites.push(viewOf(home, [], actor));
  for (const yard of Object.values(ledger.yards)) {
    if (distance(actor, yard) > clientUpdateRange(state) || Math.abs(actor.z - yard.z) > 16) continue;
    const parts = [];
    for (const part of yard.parts) {
      if (!state._visibleItems?.has(part.serial)) continue;
      const item = partItem(ctx, part);
      if (!item || queryTarget(state, item.serial) !== item) continue;
      const { serial, kind, x, y, z, phase } = part;
      parts.push({ serial, kind, x, y, z, phase });
    }
    if (parts.length) sites.push(viewOf(yard, parts, actor));
  }
  return sites;
}

// Resolve a merchant at most once per pulse, even in a crowded market. The
// register deliberately omits private memories, coins, kin and customer data.
export function observe(ctx, state, now, cache = new Map()) {
  const { mobile: actor } = state;
  const residents = [];
  const sites = visibleSites(ctx, state);
  for (const serial of state._visibleMobiles ?? []) {
    if (residents.length >= 24) break;
    const m = ctx.world.mobiles.get(serial);
    if (!m?.vendorKind || !canQueryMobile(state, m) || m.flags & 0x80 || m.hidden) continue;
    if (ctx.wards?.concealed && ctx.houses?.houseAt) {
      const house = ctx.houses.houseAt(m.x, m.y, m.map);
      if (house && ctx.wards.concealed(house, actor)) continue;
    }
    if (!cache.has(serial))
      cache.set(serial, ctx.systems?.livingWorld?.inspect(serial, now, undefined, undefined, true));
    const r = cache.get(serial);
    if (!r) continue;
    const { x, y, z, map } = r.destination;
    const house = ctx.houses?.houseAt?.(x, y, map);
    if (house && house !== homeOf(ctx, actor)) continue;
    residents.push({
      serial,
      name: clean(r.name),
      activity: clean(r.duty ?? r.activity, 54),
      mode: r.mode,
      destination: { x, y, z, map },
      next: clean(r.next, 52),
    });
  }
  return { viewer: actor.serial, map: actor.map, sites, residents };
}

export function createSceneSender(ctx) {
  const last = new WeakMap();
  function publish(actor, now, cache) {
    const state = actor.client;
    if (!state || !negotiated(state) || !online(ctx.world, actor)) {
      if (state) last.delete(state);
      return;
    }
    const before = last.get(state);
    const payload = observe(ctx, state, now, cache);
    if (!payload.sites.length && !payload.residents.length && !before?.active) return;
    const key = JSON.stringify(payload);
    if (before?.key === key && before.until > now) return;
    // Keep an empty removal alive through one heartbeat in case the latest
    // update was dropped, then let idle connections cost zero bandwidth.
    const active = !!(payload.sites.length || payload.residents.length);
    if (
      sendNodeUOFeature(state, {
        feature: 'world.living',
        kind: NodeUOJsonKind.Snapshot,
        payload,
        delivery: NodeUODelivery.Latest,
        replace: 'world.living',
        ttlMs: 5000,
      })
    )
      last.set(state, { key, until: now + 12000, active: active || !!before?.populated, populated: active });
  }
  return {
    publish,
    tick(now) {
      const cache = new Map();
      for (const actor of ctx.world.onlineMobiles()) {
        try {
          publish(actor, now, cache);
        } catch (error) {
          if (!actor.client?._closed) ctx.log?.warn?.('Living scene delivery failed', error);
        }
      }
    },
  };
}
