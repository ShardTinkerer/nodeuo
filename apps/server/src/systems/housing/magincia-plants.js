// In-world plots are scoped to a shard and saved atomically with the crop
// owner. Growth is derived from elapsed time, including server downtime.
const HOUR = 3600_000;
const DAY = HOUR * 24;
const LEGACY = {};
const harvesting = new WeakSet();
const CROPS = Object.freeze({
  sapling: { itemId: 0x1BDD, name: 'logs' },
  wheat: { itemId: 0x1EBD, name: 'wheat' },
  carrot: { itemId: 0x0C78, name: 'carrots' },
  pumpkin: { itemId: 0x0C6A, name: 'pumpkins' },
  onion: { itemId: 0x0C6D, name: 'onions' },
  cotton: { itemId: 0x0DF8, name: 'cotton' },
  flax: { itemId: 0x1A9C, name: 'flax' },
  heritage: { itemId: 0x0C78, name: 'amber heirloom carrots', hue: 0x0489 },
});
export const DISTRICTS = [
  ['Vesper', 2895, 676], ['Magincia', 3713, 2113], ['Britain', 1495, 1629],
  ['Yew', 633, 858], ['Trinsic', 1846, 2745], ['Minoc', 2479, 439], ['Moonglow', 4406, 1045],
];

function soil(world = LEGACY) {
  return world._farming ??= { version: 1, plots: {}, markets: {} };
}

export function seeds() { return Object.keys(CROPS); }

export function registerPatch(x, y, map, world, now = Date.now()) {
  if (![x, y, map].every(Number.isInteger) || map < 0 || map > 5 || x < 0 || y < 0) return null;
  const plots = soil(world).plots;
  const key = [x, y, map].join(',');
  if (plots[key]) return plots[key];
  if (Object.keys(plots).length >= 4096) return null;
  return plots[key] = {
    x, y, map, _owner: null, _plant: null, _stage: 0, _water: 0,
    _plantedAt: 0, _updated: now, _tended: now, _lastHarvestAt: 0,
  };
}

export function patchAt(x, y, map, world) {
  return soil(world).plots[[x, y, map].join(',')] ?? null;
}

export function listPatches(world) {
  return Object.values(soil(world).plots);
}

export function rentPatch(patch, mob, now = Date.now()) {
  if (!patch || !mob || (patch._owner && patch._owner !== mob.serial)) return false;
  patch._owner = mob.serial;
  patch._tended = now;
  return true;
}

export function rentHere(world, mob, now = Date.now()) {
  const existing = patchAt(mob.x, mob.y, mob.map, world);
  if (!existing && listPatches(world).filter(p => p._owner === mob.serial).length >= 12) return false;
  return rentPatch(existing ?? registerPatch(mob.x, mob.y, mob.map, world, now), mob, now);
}

export function releaseHere(world, mob) {
  const key = [mob.x, mob.y, mob.map].join(',');
  const plots = soil(world).plots;
  const p = plots[key];
  if (p?._owner !== mob.serial || (p._plant && p._stage < 3)) return false;
  delete plots[key];
  return true;
}

export function grow(p, now = Date.now()) {
  if (!p?._plant || p._stage === 3 || now <= p._updated) return;
  const age = Math.max(0, now - p._plantedAt);
  p._water = Math.max(0, p._water - (now - p._updated) / DAY);
  p._updated = now;
  if (p._water < 1e-8 || age >= 36 * HOUR) p._stage = 3;
  else p._stage = Math.min(2, Math.floor(age / (6 * HOUR)));
}

export function plantSeed(patch, mob, seedType, now = Date.now()) {
  if (!patch || patch._owner !== mob?.serial || !Object.hasOwn(CROPS, seedType)) return false;
  if (seedType === 'heritage' && !mob.coastalLegacy?.heritage) return false;
  grow(patch, now);
  if (patch._plant && patch._stage < 3) return false;
  Object.assign(patch, { _plant: seedType, _stage: 0, _water: 1, _plantedAt: now,
    _updated: now, _tended: now, _pollen: null });
  return true;
}

export function waterPatch(patch, mob, now = Date.now()) {
  if (!patch?._plant || patch._owner !== mob?.serial) return false;
  grow(patch, now);
  if (patch._stage === 3) return false;
  patch._water = Math.min(1, patch._water + 0.5);
  patch._tended = now;
  return true;
}

export function pollinate(patch, other, mob, now = Date.now()) {
  grow(patch, now);
  grow(other, now);
  if (!patch || !other || patch._owner !== mob?.serial || other._owner !== mob?.serial
      || patch.map !== other.map || Math.max(Math.abs(patch.x - other.x), Math.abs(patch.y - other.y)) !== 1
      || patch._pollen || patch._plant === other._plant || patch._stage !== 1
      || ![1, 2].includes(other._stage)) return false;
  patch._pollen = other._plant;
  patch._tended = now;
  return true;
}

export function district(point) {
  if (point?.map !== 1) return null;
  return DISTRICTS.find(([, x, y]) => Math.max(Math.abs(x - point.x), Math.abs(y - point.y)) <= 135)?.[0] ?? null;
}

export function regionalMarket(world, point, now = Date.now()) {
  const active = world?._farming?.markets?.[district(point)];
  return active?.until > now ? active : null;
}

export function supplyMarket(world, actor, now = Date.now()) {
  const place = district(actor);
  if (!place || regionalMarket(world, actor, now)) return false;
  const patch = patchAt(actor.x, actor.y, actor.map, world);
  const harvest = harvestPatch(patch, actor, now);
  if (!harvest) return false;
  soil(world).markets[place] = {
    donor: String(actor.name ?? 'A farmer').slice(0, 30), crop: harvest.name, until: now + 2 * HOUR,
  };
  if (place === 'Vesper' && world._vesper) world._vesper.supply = Math.min(100, world._vesper.supply + 10);
  return true;
}

// The delivery callback may allocate an item or a pet. Never destroy the
// crop before it succeeds, even if the player has lost their backpack.
export function harvestPatch(patch, mob, now = Date.now(), deliver = null) {
  grow(patch, now);
  if (!patch || patch._owner !== mob?.serial || patch._stage !== 2 || harvesting.has(patch)) return null;
  const plant = patch._plant;
  const result = {
    ...CROPS[plant], yieldType: plant,
    count: 1 + Math.floor(Math.random() * 3) + (patch._pollen ? 2 : 0) + (plant === 'heritage' ? 1 : 0),
  };
  harvesting.add(patch);
  try {
    if (deliver && !deliver(result)) return null;
    Object.assign(patch, { _plant: null, _stage: 0, _water: 0, _lastHarvestAt: now, _tended: now, _pollen: null });
    return result;
  } finally { harvesting.delete(patch); }
}

export function tick(now = Date.now(), world = LEGACY) {
  if (!world._farming) return;
  const plots = world._farming.plots;
  for (const [key, p] of Object.entries(plots)) {
    if (now - p._tended >= 7 * DAY) delete plots[key];
    else grow(p, now);
  }
}
