// Public, cosmetic history shares the shard ledger. It contains no actor,
// item or account references. Snapshots survive restart, WipeWorld drops them.
import { randomUUID } from 'node:crypto';
import { automaticFronts, stopAutomaticFronts } from './regional-weather.js';
import { YARDS, EMBER } from './living-yards.js';
import { marketBook } from './living-markets.js';
import { changed } from './frontier-common.js';
import { clientUpdateRange } from '../world/visibility.js';

const WEATHER = new Set(['rain', 'storm', 'snow', 'fog']);
const TRACES = new Set(['ash', 'scorch', 'bloom', 'frost', 'rubble', 'rut', 'tracks']);
const layerOf = (a) => a.nodeUOWorldLayer || 'base';
const bounded = (x, lo, hi) => Number.isFinite(x) && x >= lo && x <= hi;
const whole = (x, lo, hi) => Number.isInteger(x) && bounded(x, lo, hi);
function point(p) {
  return p && whole(p.map, 0, 255) && whole(p.x, 0, 65535) && whole(p.y, 0, 65535) && whole(p.z, -128, 127);
}
function spec(input, now) {
  const { kind, x, y, z = 0, map, layer = 'base', intensity = 1 } = input ?? {};
  const front = WEATHER.has(kind);
  if (!front && !TRACES.has(kind)) throw Error('Choose a weather front or ground trace.');
  const {
    durationMs = front ? 180000 : 900000,
    radius = front ? 56 : 3,
    dx = front ? 0.33 : 0,
    dy = 0,
  } = input;
  if (!point({ x, y, z, map }) || typeof layer !== 'string' || !/^[a-z0-9][a-z0-9._:-]{0,95}$/u.test(layer))
    throw Error('Invalid regional position or layer.');
  if (
    !whole(radius, 1, front ? 256 : 12) ||
    !whole(durationMs, 1000, 86400000) ||
    !bounded(intensity, 0.01, 1) ||
    !bounded(dx, -4, 4) ||
    !bounded(dy, -4, 4) ||
    !Number.isSafeInteger(now)
  )
    throw Error('Invalid regional size, lifetime or velocity.');
  return {
    id: randomUUID(),
    kind,
    x,
    y,
    z,
    map,
    layer,
    radius,
    intensity,
    dx: front ? dx : 0,
    dy: front ? dy : 0,
    startedAt: now,
    expiresAt: now + durationMs,
  };
}

// Moving fronts are few. Index potentially more numerous traces on the
// server once per pulse. Recheck interior privacy at delivery as houses move.
export function createRegionalScenes(ctx, { auto = false, lab = false } = {}) {
  const anchors = lab ? [EMBER] : YARDS;
  const { world } = ctx;
  let previousFreight;
  function rows() {
    return world._livingWorld?.regional ?? [];
  }
  function store(records) {
    marketBook(world).regional = records;
    changed(world);
  }
  function list(now = Date.now()) {
    return rows()
      .filter((r) => r.expiresAt > now)
      .map((r) => ({ ...r }));
  }
  function trigger(input, now = Date.now()) {
    const p = spec(input, now);
    const weather = WEATHER.has(p.kind);
    const limit = weather ? 16 : 96;
    if (!weather && ctx.houses?.houseAt?.(p.x, p.y, p.map))
      throw Error('Ground traces require a public outdoor tile.');
    let count = 1;
    const records = rows().filter(
      (r) => r.expiresAt > now && (weather !== WEATHER.has(r.kind) || ++count <= limit),
    );
    records.unshift(p);
    store(records);
    return { ...p };
  }
  function remove(id) {
    const before = rows(),
      next = before.filter((r) => r.id !== id);
    if (before.length === next.length) return false;
    store(next);
    return true;
  }
  function clear() {
    const count = rows().length;
    if (count) store([]);
    return count;
  }
  function trace(location, kind, now = Date.now()) {
    if (
      !point(location) ||
      location.hidden ||
      location.visible === false ||
      location._lodgeOrder != null ||
      location.flags & 0x80 ||
      layerOf(location) !== 'base' ||
      location._boardedBoat ||
      ctx.houses?.houseAt?.(location.x, location.y, location.map)
    )
      return;
    if (
      rows().some(
        (r) =>
          r.kind === kind &&
          r.map === location.map &&
          r.layer === 'base' &&
          r.expiresAt > now &&
          Math.max(Math.abs(r.x - location.x), Math.abs(r.y - location.y)) < 4 &&
          Math.abs(r.z - location.z) <= 8,
      )
    )
      return;
    const { x, y, z, map } = location;
    trigger(
      { kind, x, y, z, map, durationMs: kind === 'rut' ? 180000 : 900000, radius: kind === 'rut' ? 2 : 3 },
      now,
    );
  }
  const unsubscribe = world.events?.on?.('mobile:killed', ({ victim, killer }) => {
    if (
      !victim ||
      victim.isPlayer ||
      !killer ||
      killer.hidden ||
      killer.visible === false ||
      killer.flags & 0x80 ||
      killer._lodgeOrder != null ||
      layerOf(killer) !== 'base'
    )
      return;
    trace(victim, 'tracks');
  });
  function prepare(now = Date.now()) {
    const freight = world.mobiles?.get(world._livingWorld?.freight?.serial);
    if (
      freight &&
      (!previousFreight ||
        previousFreight.serial !== freight.serial ||
        Math.max(Math.abs(previousFreight.x - freight.x), Math.abs(previousFreight.y - freight.y)) >= 5)
    ) {
      previousFreight = { serial: freight.serial, x: freight.x, y: freight.y };
      trace(freight, 'rut', now);
    } else if (!freight) previousFreight = null;
    const all = rows();
    const records = all.some((r) => r.expiresAt <= now) ? all.filter((r) => r.expiresAt > now) : all;
    if (records !== all) store(records);
    const forecast = auto ? automaticFronts(world, now, anchors, records, ctx.dayNight?.weatherKind) : [];
    if (!records.length && !forecast.length) return null;
    const fronts = [],
      cells = new Map();
    for (const p of forecast.length ? records.concat(forecast) : records) {
      if (WEATHER.has(p.kind)) {
        const seconds = Math.max(0, now - p.startedAt) * 0.001;
        fronts.push({ p, cx: p.x + p.dx * seconds, cy: p.y + p.dy * seconds });
      } else {
        if (ctx.houses?.houseAt?.(p.x, p.y, p.map)) continue;
        const key = p.map * 16777216 + (p.y >> 5) * 2048 + (p.x >> 5);
        let cell = cells.get(key);
        if (!cell) cells.set(key, (cell = []));
        cell.push(p);
      }
    }
    return { fronts, cells, now };
  }
  return {
    trigger,
    remove,
    clear,
    list,
    trace,
    prepare,
    dispose: () => {
      unsubscribe?.();
      stopAutomaticFronts(world);
    },
  };
}

export function visibleRegion(state, pulse) {
  if (!pulse) return;
  const m = state.mobile;
  const layer = layerOf(m);
  const reach = clientUpdateRange(state);
  const fronts = [],
    scars = [];
  for (const { p, cx, cy } of pulse.fronts) {
    if (p.map !== m.map || p.layer !== layer) continue;
    const d = Math.hypot(m.x - cx, m.y - cy);
    if (d <= p.radius + reach) fronts.push({ p, weight: p.intensity * Math.max(0, 1 - d / p.radius) });
  }
  if (fronts.length > 4) fronts.sort((a, b) => b.weight - a.weight);
  if (pulse.cells.size) {
    const map = m.map * 16777216;
    for (let y = Math.max(0, m.y - reach) >> 5; y <= Math.min(65535, m.y + reach) >> 5; y++)
      for (let x = Math.max(0, m.x - reach) >> 5; x <= Math.min(65535, m.x + reach) >> 5; x++) {
        const cell = pulse.cells.get(map + y * 2048 + x);
        if (cell)
          for (const p of cell)
            if (
              p.layer === layer &&
              Math.abs(m.z - p.z) <= 16 &&
              Math.max(Math.abs(p.x - m.x), Math.abs(p.y - m.y)) <= reach
            )
              scars.push(p);
      }
  }
  if (!scars.length && !fronts.length) return;
  const distance = (p) => (m.x - p.x) ** 2 + (m.y - p.y) ** 2;
  if (scars.length > 12) scars.sort((a, b) => distance(a) - distance(b));
  return { fronts: fronts.slice(0, 4).map((row) => row.p), scars: scars.slice(0, 12) };
}
