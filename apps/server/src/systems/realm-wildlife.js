import { landProvider } from '../world/land-provider.js';
import { tileDataTable } from '../world/movement.js';
import { nearbyClients, nearbyMobiles } from '../world/visibility.js';
import { approach, changed, distance, freeNpc, point, release, stand, traveller } from './frontier-common.js';
import { regionalStorm } from './regional-weather.js';

// Prefer actual canopy and public roofs in rough weather. Sample only
// a handful of nearby cells per occupied site and cache the result briefly.
function shelters(ctx, p) {
  const found = [],
    data = tileDataTable().statics;
  for (let step = 0; step < 48 && found.length < 3; step++) {
    const angle = step * 2.4,
      r = 2 + step * 0.14;
    const x = Math.round(Math.cos(angle) * r),
      y = Math.round(Math.sin(angle) * r);
    const a = p.x + x,
      b = p.y + y;
    if (ctx.houses?.houseAt?.(a, b, p.map)) continue;
    const cover = landProvider.staticsAt(p.map, a, b).some((t) => {
      const flags = data?.[t.tileId]?.flags ?? 0;
      return (
        (!!(flags & 0x10000000) && t.z >= p.z + 6 && t.z < p.z + 40) ||
        (!!(flags & 0x20000) && Math.abs(t.z - p.z) < 16)
      );
    });
    if (cover && stand(a, b, p.z, p.map)) found.push({ x, y });
  }
  return found;
}

const sites = [
  ['dock', point(1488, 1760, -2)],
  ['quay', point(2891, 680)],
  ['grove', point(664, 859)],
];
const outfit = [
  [3, 0x170b, 0x455],
  [4, 0x152e, 0x47e],
  [5, 0x1517, 0x489],
  [20, 0x1515, 0x59d],
];
const roles = {
  gull: ['a harbour bird', 6],
  deer: ['a hind', 0xed],
  hart: ['a great hart', 0xea],
  bat: ['a night bat', 0x13d],
  pack: ['a caravan horse', 0x123],
  courier: ['a travelling factor', 401, outfit],
  porter: ['a dock porter', 400, [...outfit.slice(0, 3), [6, 0x1540, 0x489], [2, 0xe3c, 0]]],
  guard: ['a watch patrol', 400, outfit],
  mason: ['a guild carpenter', 401, outfit.slice(0, 3)],
  sentry: ['a sentry of the occupying force', 400, [...outfit.slice(0, 3), [20, 0x1515, 0x66d]]],
};
const kind = 'wayside';
// Stored slots are references, never authority over a controlled creature.
// Only inspected sites consume pathfinding work. Rotate the first one for fairness.
export function createWildlife(ctx, lab = false) {
  let next = 0,
    cursor = 0;
  const w = ctx.world;
  const refuge = new Map();
  return function visit(now) {
    const ledger = w._livingWorld;
    if (now < next || !ledger) return;
    next = now + 1200;
    const fauna = ledger.calendar?.fauna;
    if (!fauna && !ledger.wayside && !ledger.districts?.length) return;
    const want = new Map(),
      slots = ledger.wayside ?? {};
    const hour = ctx.dayNight?.hourOfDay?.(now) ?? 12,
      night = hour < 6 || hour >= 20;
    const seen = (p) => !nearbyClients(w, p, null, 30).next().done;
    const storm = (p) =>
      !!regionalStorm(w, p, now) ||
      ([1, 3].includes(ctx.dayNight?.weatherKind) && ctx.dayNight.weatherIntensity > 20);
    function add(id, p, types, hide = false, follow = false) {
      if (!seen(p)) return;
      let cover;
      if (hide) {
        const previous = refuge.get(id);
        if (!previous || previous.until <= now)
          refuge.set(id, { until: now + 30000, spots: shelters(ctx, p) });
        cover = refuge.get(id).spots;
      }
      types.forEach((role, i) => {
        const phase = Math.floor(now / 9000 + i * 1.6) + p.y;
        const x = hide ? -3 + i : follow ? -2 - i : Math.round(Math.cos(phase) * (4 + i));
        const y = hide ? -4 : follow ? i : Math.round(Math.sin(phase) * (4 + i));
        const spot = cover?.[i];
        want.set(id + '.' + i, { p, role, x: spot?.x ?? x, y: spot?.y ?? y });
      });
    }
    if (fauna) {
      for (const [id, p] of sites) {
        const grove = id === 'grove';
        if (!grove && !night && !storm(p) && seen(p)) {
          const phase = Math.floor(now / 14000) & 1;
          // A short shuttle between the quay and the warehouses, using
          // the same six-move budget and collision filters as regular fauna.
          for (let i = 0; i < 2; i++)
            want.set(id + '.stevedore.' + i, { p, role: 'porter', x: phase === i ? -3 : 3, y: i * 2 - 1 });
        }
        add(id, p, grove ? (night ? ['bat', 'bat'] : ['deer', 'hart']) : ['gull', 'gull', 'gull'], storm(p));
      }
      const trader = w.mobiles.get(ledger.freight?.serial);
      if (freeNpc(trader)) add('trade', trader, ['pack', 'guard'], false, true);
      if (lab)
        add(
          'moon',
          point(5760, 1152),
          night ? ['bat', 'guard'] : ['courier', 'pack', 'gull'],
          storm(point(5760, 1152)),
        );
    }
    for (const d of ledger.districts ?? [])
      if (now < d.until)
        add(
          d.id,
          d,
          d.phase === 'occupied'
            ? ['sentry', 'sentry']
            : d.phase === 'repair'
              ? ['mason', 'guard']
              : ['courier', 'guard'],
        );
    let dirty = false;
    for (const [key, slot] of Object.entries(slots)) {
      const m = w.mobiles.get(slot.serial),
        target = want.get(key);
      if (
        target?.role === slot.role &&
        m?.kind === 'frontier-' + kind &&
        freeNpc(m) &&
        distance(m, target.p) < 16
      )
        continue;
      release(w, m, kind);
      delete slots[key];
      dirty = true;
    }
    let budget = 6;
    const entries = [...want];
    for (let n = 0; n < entries.length && budget > 0; n++) {
      const [key, { p, role, x, y }] = entries[(cursor + n) % entries.length];
      const m = w.mobiles.get(slots[key]?.serial);
      if (m && m.x === p.x + x && m.y === p.y + y) continue;
      budget--;
      const unavailable = (a, b) =>
        a < 0 ||
        b < 0 ||
        a > 7167 ||
        b > 4095 ||
        !!ctx.houses?.houseAt?.(a, b, p.map) ||
        !!w.multiSpatial?.blockersAt?.(p.map, a, b)?.length ||
        !nearbyMobiles(w, { x: a, y: b, z: p.z, map: p.map }, m, 0).next().done;
      let goal;
      for (const [dx, dy] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ]) {
        const a = p.x + x + dx,
          b = p.y + y + dy;
        if (!unavailable(a, b) && (goal = stand(a, b, p.z, p.map))) break;
      }
      if (!goal) continue;
      if (m) {
        approach(w, m, goal, unavailable);
        continue;
      }
      const [name, body, gear] = roles[role];
      const actor = traveller(w, goal, name, kind, body, gear);
      slots[key] = { role, serial: actor.serial };
      dirty = true;
    }
    cursor = (cursor + 6) % Math.max(1, entries.length);
    if (dirty) {
      if (Object.keys(slots).length) ledger.wayside = slots;
      else delete ledger.wayside;
      changed(w);
    }
  };
}
