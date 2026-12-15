// The only entry point that installs a private flat map and virtual clock.
// The main server never imports this module. Only the preset id crosses in.
import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { World } from '../world/world.js';
import { snapshotWorld, restoreWorld } from '../world/persistence.js';
import { landProvider } from '../world/land-provider.js';
import { buildHandlers } from '../net/handlers.js';
import { NetState } from '../net/net-state.js';
import { scanWorldIntegrity } from './operational-diagnostics.js';
import { BoundedSampleWindow } from './runtime-profiler.js';
import { runtimeGovernor } from './runtime-governor.js';
import { loadProfiles } from './performance-lab.js';

if (isMainThread || !parentPort) throw Error('A replay requires a dedicated worker.');
const profile = loadProfiles.find(p => p.id === workerData.profile);
if (!profile) throw Error('Missing load profile.');
const report = (progress, phase) => parentPort.postMessage({ progress, phase });
const round = value => Number(value.toFixed(3));
let now = 1_800_000_000_000;
Date.now = () => now;
const land = Object.freeze({ tileId: 3, z: 0 });
const empty = Object.freeze([]);
landProvider.landAt = () => land;
landProvider.staticsAt = () => empty;

function fingerprint(world) {
  const sha = createHash('sha256');
  for (const collection of [world.mobiles, world.items]) {
    const rows = [...collection.values()].sort((a,b) => a.serial - b.serial);
    for (const p of rows) {
      sha.update(JSON.stringify([p.serial, p.map, p.x, p.y, p.z, p.itemId ?? p.body,
        p.hp, p.stam, p.amount, p.parent ?? 0]) + '\n');
    }
  }
  return sha.digest('hex').slice(0, 16);
}

// Independent linear oracle, outside the measured movement intervals. Check
// identity as well as size to detect a stale entry displacing another serial.
function matchesWindow(state, collection, seen) {
  if (!seen) return false;
  const { mobile, updateRange } = state;
  let count = 0;
  for (const p of collection.values()) {
    if (p === mobile || p.parent || p.map !== mobile.map || Math.abs(p.x - mobile.x) > updateRange
      || Math.abs(p.y - mobile.y) > updateRange) continue;
    if (!seen.has(p.serial)) return false;
    count++;
  }
  return count === seen.size;
}

function replay({ players, npcs, items, steps, side }) {
  report(2, 'Building private world');
  const handlers = buildHandlers();
  const world = new World();
  const ctx = { world, config: {} };
  const clients = [];
  let seed = 0x94fd52;
  const random = size => Math.floor(((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296) * size);
  const position = (margin = 0) => ({
    map: 1, x: 5700 + margin + random(side - 2 * margin), y: 1120 + margin + random(side - 2 * margin), z: 0,
  });
  const ground = [];
  for (let i = 0; i < items; i++) {
    ground.push(world.createItem({ ...position(), itemId: 0x0eed, amount: i % 20 + 1 }));
  }
  for (let i = 0; i < npcs; i++) world.createMobile({ ...position(), name: 'Resident ' + i });

  const counts = new Uint32Array(256);
  let bytes = 0, requests = 0, mismatches = 0, displacements = 0;
  for (let i = 0; i < players; i++) {
    const mobile = world.createMobile({
      ...position(16), name: 'Runner ' + i, direction: (i % 4) * 2, stam: 100, stamMax: 100, str: 80,
    });
    mobile.isPlayer = true;
    const client = mobile.client = {
      ctx, id: i + 1, stage: 'inWorld', account: { accessLevel: 'Player' }, mobile,
      seq: 0, packetForItem: NetState.prototype.packetForItem,
      send(packet) {
        counts[packet[0]]++;
        bytes += packet.byteLength;
        if (packet[0] === 0x22 && packet[1] !== this.seq) mismatches++;
      },
    };
    clients.push(client);
  }
  world.enableSpatialIndexes();
  world.enableOnlineMobileIndex();
  clients.forEach((state, i) => handlers[0xc8](state, Uint8Array.of(0xc8, i % 2 ? 18 : 24)));

  function walk(state, facing) {
    requests++;
    state.seq = state.seq % 255 + 1;
    handlers[0x02](state, Uint8Array.of(2, facing | (state.id % 3 ? 0x80 : 0), state.seq, 0, 0, 0, 0));
  }
  function pulse(step) {
    // All players receive enough virtual time for a legal walk. Directions
    // change every 12 steps, including the separate UO turn request.
    now += 400;
    const moved = ground[step % ground.length];
    Object.assign(moved, position());
    world.sectors.moveItem(moved);
    for (const state of clients) {
      const { mobile } = state;
      const dir = (mobile.direction + (step > 0 && step % 12 === 0 ? 2 : 0)) & 7;
      if ((mobile.direction & 7) !== dir) walk(state, dir);
      const { x, y } = mobile;
      walk(state, dir);
      if (Math.abs(mobile.x - x) + Math.abs(mobile.y - y) === 1) displacements++;
    }
  }

  report(6, 'Warming packet paths');
  for (let i = 0; i < 4; i++) pulse(i);
  counts.fill(0);
  bytes = requests = mismatches = displacements = 0;
  const before = runtimeGovernor.visibilityCache.snapshot();
  const pulses = new BoundedSampleWindow(steps);
  const trace = [];
  let windows = 0, stale = 0;
  function verify(state) {
    windows += 2;
    if (!matchesWindow(state, world.items, state._visibleItems)) stale++;
    if (!matchesWindow(state, world.mobiles, state._visibleMobiles)) stale++;
  }
  for (let i = 0; i < steps; i++) {
    const start = performance.now();
    pulse(i + 4);
    const duration = performance.now() - start;
    pulses.observe(duration);
    trace.push(round(duration));
    if ((i + 1) % 8 === 0) {
      for (let j = 0; j < 4; j++) verify(clients[random(players)]);
      report(Math.round(8 + 78 * (i + 1) / steps), 'Streaming movement');
    }
  }
  for (const state of clients) verify(state);
  const after = runtimeGovernor.visibilityCache.snapshot();
  const hits = after.hits - before.hits, misses = after.misses - before.misses;
  report(90, 'Verifying restore');
  const digest = fingerprint(world);
  const copy = new World();
  const saveStart = performance.now();
  const json = JSON.stringify(snapshotWorld(world));
  const saved = performance.now();
  restoreWorld(copy, JSON.parse(json));
  const restored = performance.now();
  const checks = {
    acknowledgements: requests === counts[0x22] && counts[0x21] === 0 && mismatches === 0,
    steps: displacements === players * steps,
    broadcast: counts[0x77] > 0 && counts[0x78] > 0 && counts[0x1d] > 0 && counts[0xf3] > 0 && counts[0xa3] > 0,
    visibility: stale === 0,
    integrity: scanWorldIntegrity(world).ok && scanWorldIntegrity(copy).ok,
    restored: fingerprint(copy) === digest && copy.mobiles.size === players + npcs && copy.items.size === items,
  };
  return {
    ok: Object.values(checks).every(Boolean), checks, digest, windows, stale, displacements, requests,
    pulses: pulses.snapshot(), trace, elapsedMs: round(pulses.total),
    stepsPerSecond: Math.round(1000 * displacements / Math.max(0.001, pulses.total)),
    packets: [...counts].reduce((a,b) => a + b, 0), bytes,
    distribution: Object.fromEntries([...counts.entries()].filter(([,n]) => n).map(([id,n]) =>
      ['0x' + id.toString(16).padStart(2, '0').toUpperCase(), n])),
    cache: { hits, misses, percent: round(100 * hits / Math.max(1, hits + misses)) },
    save: { bytes: Buffer.byteLength(json), writeMs: round(saved - saveStart), restoreMs: round(restored - saved) },
  };
}

parentPort.postMessage({ result: replay(profile) });
