import { randomUUID } from 'node:crypto';
import { marketBook, reportMarket, townOf, resourceStack } from './living-markets.js';
import { changed, inform, online, alive, consume, transaction, beside } from './frontier-common.js';
import { nearbyClients } from '../world/visibility.js';
import { districtState } from './realm-district.js';

function announce(ctx, d, text, now) {
  reportMarket(ctx.world, townOf(d) || 'Frontier', text, now);
  for (const viewer of nearbyClients(ctx.world, d, null, 18)) inform(viewer, text);
}
function marker(ctx, d, now) {
  if (d.trace) ctx.regionalScenes?.remove(d.trace);
  const kind = d.phase === 'festival' ? 'bloom' : d.phase === 'occupied' ? 'rubble' : 'rut';
  if (ctx.houses?.houseAt?.(d.x, d.y, d.map)) return;
  d.trace = ctx.regionalScenes.trigger(
    { kind, x: d.x, y: d.y, z: d.z, map: d.map, radius: 4, durationMs: Math.max(1000, d.until - now) },
    now,
  ).id;
}
export function districtOutcome(ctx, p, defended, now = Date.now()) {
  const w = ctx.world;
  if (ctx.houses?.houseAt?.(p.x, p.y, p.map)) throw Error('Choose a public square for the outcome.');
  const book = marketBook(w);
  const list = (book.districts ??= []);
  if (
    list.length >= 16 ||
    list.some((d) => d.map === p.map && Math.max(Math.abs(d.x - p.x), Math.abs(d.y - p.y)) <= 44)
  )
    throw Error('A nearby district is still recovering.');
  const unit = ctx.laboratory ? 1000 : 60000;
  const d = {
    id: randomUUID(),
    ...p,
    phase: defended ? 'festival' : 'occupied',
    delivered: 0,
    unit,
    at: now,
    until: now + unit * (defended ? 90 : 180),
  };
  marker(ctx, d, now);
  list.push(d);
  announce(
    ctx,
    d,
    defended
      ? 'The watch held! A market holiday has begun.'
      : 'The square fell. Use [relief to help rebuild.',
    now,
  );
  changed(w);
  return d;
}
export function retireDistrict(ctx, d) {
  const list = ctx.world._livingWorld?.districts;
  if (!list?.includes(d)) return;
  if (d.trace) ctx.regionalScenes?.remove(d.trace);
  list.splice(list.indexOf(d), 1);
  changed(ctx.world);
}
export function recoverDistricts(ctx, now) {
  const districts = ctx.world._livingWorld?.districts;
  if (!districts?.length) return;
  for (let i = districts.length - 1; i >= 0; i--) {
    const d = districts[i];
    if (now >= d.until) {
      retireDistrict(ctx, d);
      announce(
        ctx,
        d,
        d.phase === 'festival' ? 'The market holiday has ended.' : 'The square has reopened.',
        now,
      );
    } else if (d.phase === 'occupied' && now >= d.at + 30 * d.unit) {
      d.phase = 'repair';
      marker(ctx, d, now);
      announce(ctx, d, 'The watch has returned. Bring logs to the square and use [relief donate.', now);
      changed(ctx.world);
    }
  }
}

export function relief(ctx, m, donate, now = Date.now()) {
  const w = ctx.world;
  if (!online(w, m) || !alive(m)) return;
  const d = districtState(w, m, now);
  if (!d) return inform(m, 'There is no relief effort here.');
  if (d.phase === 'festival') return inform(m, 'Market holiday. Local workshops restock faster.');
  if (d.phase === 'occupied')
    return inform(
      m,
      'The square is occupied. Relief begins in ' +
        Math.ceil((d.at + 30 * d.unit - now) / 1000) +
        ' seconds.',
    );
  if (!donate || !beside(m, d, 5) || ctx.houses?.houseAt?.(m.x, m.y, m.map))
    return inform(
      m,
      `Relief · ${d.delivered}/20 logs. Bring five logs to ${d.x}, ${d.y} and use [relief donate.`,
    );
  transaction(w, () => {
    const stack = resourceStack(w, m, 1);
    if (!stack || !consume(w, m, 1, stack.serial))
      return inform(m, 'Keep five ordinary logs in your backpack.');
    d.delivered += 5;
    changed(w);
    if (d.delivered >= 20) {
      d.phase = 'festival';
      d.until = now + 90 * d.unit;
      marker(ctx, d, now);
      announce(ctx, d, 'The last beam is in place! The market holiday has begun.', now);
    } else inform(m, 'The builders now have ' + d.delivered + ' of 20 logs.');
  });
}
