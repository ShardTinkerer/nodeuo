// Each occupied vessel can roll once per five minutes. A spectral encounter
// first tries to open a passage. Keep the pirate fallback for occupied or
// obstructed channels, and for shards without a passage director.
function water(provider, map, x, y) {
  if (provider?.isWater) return provider.isWater(map, x, y);
  if (!provider?.landAt) return true;
  const id = provider.landAt(map, x, y)?.tileId;
  return (
    (id >= 0xa8 && id <= 0xab) ||
    id === 0x136 ||
    id === 0x137 ||
    provider.staticsAt?.(map, x, y)?.some((s) => s.tileId >= 0x1796 && s.tileId <= 0x17b2)
  );
}
function occupants(world, h) {
  const people = [];
  for (const id of h.boat.riders ?? []) {
    const m = world.mobiles?.get(id);
    if (
      !world.mobiles ||
      (m?.isPlayer &&
        m.client &&
        !m.client._closed &&
        !m.ghost &&
        m.hp > 0 &&
        m.map === h.map &&
        Math.max(Math.abs(m.x - h.x), Math.abs(m.y - h.y)) <= 8 &&
        Math.abs(m.z - h.z) <= 12)
    )
      people.push(id);
  }
  return people;
}

const ENCOUNTER_TYPES = [
  // [kind, weight, count, msg]
  ['sea-serpent', 50, 2, 'A sea serpent rises from the deep!'],
  ['sea-serpent', 25, 3, 'A pod of sea serpents surfaces!'],
  ['kraken', 15, 1, 'A massive kraken emerges from the depths!'],
  ['undead-pirate', 8, 3, 'A spectral ship looms — undead pirates board!'],
  ['water-elemental', 2, 1, 'A water elemental coalesces from the waves.'],
];

const ENCOUNTER_INTERVAL_MS = 5 * 60 * 1000;
const ENCOUNTER_CHANCE = 0.35;
const SPAWN_RADIUS = 6;

/**
 * Pick one encounter from the weight table.
 */
function pickEncounter(rng = Math.random) {
  const total = ENCOUNTER_TYPES.reduce((a, t) => a + t[1], 0);
  let pick = rng() * total;
  for (const t of ENCOUNTER_TYPES) {
    pick -= t[1];
    if (pick <= 0) return { kind: t[0], count: t[2], message: t[3] };
  }
  return { kind: ENCOUNTER_TYPES[0][0], count: ENCOUNTER_TYPES[0][2], message: ENCOUNTER_TYPES[0][3] };
}

/**
 * One pass — iterate boats with at least one rider, roll for encounter.
 * Spawns mobs around the boat tile via deps.spawnFactory. Sends warning
 * speech to all riders.
 *
 * @param {*} world
 * @param {{
 *   spawnFactory: (world: any, kind: string, pos: {x:number,y:number,z:number,map:number}) => any | null,
 *   broadcastNear: (world: any, center: {x,y,z,map}, range: number, payload: any) => void,
 *   landProvider?: { isWater?: (m,x,y)=>boolean }
 * }} deps
 */
export function tickOceanEncounters(world, deps = {}) {
  if (!world?.items || !deps.spawnFactory) return 0;
  let triggered = 0;
  // Find boats with riders. Boats are items with `boat.riders` Set.
  // The runtime reconciles restored hulls once. Fixtures without the
  // boat service still support the standalone encounter API.
  const indexed = world._boatIndexReady && world._boats instanceof Set;
  for (const entry of indexed ? world._boats : world.items.values()) {
    const it = indexed ? world.items.get(entry) : entry;
    if (!it?.boat || it.boat.tideId || it.boat.wrecked) continue;
    const riderSerials = occupants(world, it);
    if (!riderSerials.length) continue;
    // Rate-limit per boat — `_lastEncounterAt`.
    const now = Date.now();
    if (now - (it._lastEncounterAt ?? 0) < ENCOUNTER_INTERVAL_MS) continue;
    it._lastEncounterAt = now;
    // Open-water filter — only spawn if the boat's tile is on water.
    const onWater = water(deps.landProvider, it.map ?? 1, it.x, it.y);
    if (!onWater) continue;
    if (Math.random() > ENCOUNTER_CHANCE) continue;

    const enc = pickEncounter();
    if (enc.kind === 'undead-pirate' && deps.ghostShip?.(it, now)) {
      triggered++;
      continue;
    }
    let spawned = 0;
    for (let i = 0; i < enc.count; i++) {
      const dx = Math.floor((Math.random() - 0.5) * SPAWN_RADIUS * 2);
      const dy = Math.floor((Math.random() - 0.5) * SPAWN_RADIUS * 2);
      const pos = { x: it.x + dx, y: it.y + dy, z: it.z, map: it.map };
      if (!water(deps.landProvider, pos.map, pos.x, pos.y)) continue;
      try {
        const m = deps.spawnFactory(world, enc.kind, pos);
        if (m) {
          spawned++;
          const targetSerial = riderSerials[Math.floor(Math.random() * riderSerials.length)];
          if (targetSerial) m.combatant = targetSerial;
        }
      } catch (e) {
        console.warn('[ocean-enc] spawn failed:', e.message);
      }
    }
    if (spawned > 0) {
      triggered++;
      try {
        deps.broadcastNear?.(world, { x: it.x, y: it.y, z: it.z, map: it.map }, 24, enc.message);
      } catch {
        /* advisory */
      }
    }
  }
  return triggered;
}

export const OCEAN_ENCOUNTER_TYPES = ENCOUNTER_TYPES;
