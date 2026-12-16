import { marketBook } from './living-markets.js';
import { changed } from './frontier-common.js';

const choose = (v, lo, hi) => {
  if (!Number.isInteger(v) || v < lo || v > hi) throw Error(`Expected an integer between ${lo} and ${hi}.`);
  return v;
};
export function calendarRequest(world, request, now = Date.now()) {
  const saved = world._livingWorld?.calendar;
  if (request.op === 'read') return { calendar: saved ?? null };
  if (request.op !== 'set') throw Error('Unknown calendar action.');
  const c = request.calendar;
  if (c === null) {
    if (saved) {
      delete world._livingWorld.calendar;
      changed(world);
    }
    return { calendar: null };
  }
  if (!c || !Array.isArray(c.regions) || c.regions.length > 24)
    throw Error('Choose at most 24 climate zones.');
  const durationMs = choose(c.minutes, 1, 525600) * 60000;
  const regions = c.regions.map((r) => ({
    map: choose(r.map, 0, 5),
    x: choose(r.x, 0, 7167),
    y: choose(r.y, 0, 4095),
    radius: choose(r.radius, 1, 1024),
    season: choose(r.season, -1, 3),
  }));
  const start = choose(c.start, 0, 3);
  const epoch =
    saved && saved.start === start && saved.durationMs === durationMs && !c.restart ? saved.epoch : now;
  const calendar = { start, epoch, durationMs, regions, fauna: c.fauna === true };
  marketBook(world).calendar = calendar;
  changed(world);
  return { calendar };
}

// A zone can hold a single season or opt out entirely, e.g. a desert.
// The timestamp is constant for a whole season. Clients interpolate locally.
export function calendarAt(world, m, now) {
  const c = world._livingWorld?.calendar;
  if (!c || (m.map > 1 && !c.regions.some((r) => r.map === m.map))) return;
  for (const r of c.regions) {
    if (r.map !== m.map || (r.x - m.x) ** 2 + (r.y - m.y) ** 2 > r.radius * r.radius) continue;
    return r.season < 0 ? undefined : { index: r.season, at: 0, span: 0 };
  }
  if (m.map > 1) return;
  const cycles = Math.floor((now - c.epoch) / c.durationMs);
  return {
    index: (((c.start + cycles) % 4) + 4) % 4,
    at: c.epoch + c.durationMs * cycles,
    span: c.durationMs,
  };
}
