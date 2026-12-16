// Run from the repository root with node tools/audit/movement-visibility.mjs.
// Use real movement packets with in-memory recipients, without TCP or timers.
import { World } from '../../apps/server/src/world/world.js';
import { AIScheduler } from '../../apps/server/src/world/ai.js';
import { viewerNotoriety } from '../../apps/server/src/notoriety.js';
import {
  clientUpdateRange,
  nearbyClients,
  inRange,
  MAX_UPDATE_RANGE,
} from '../../apps/server/src/world/visibility.js';
import { runtimeGovernor } from '../../apps/server/src/systems/runtime-governor.js';
import {
  mobileMoving,
  mobileIncoming,
  removeEntity,
  healthUpdate,
} from '../../packages/protocol/src/index.js';

const players = 128,
  movers = 64,
  pulses = 100;
const warmup = 20;
function run(mode) {
  const world = new World();
  const make = (x, y) => world.createMobile({ map: 1, x, y, z: 0, hp: 50, hpMax: 50, body: 400 });
  const listeners = [];
  let packets = 0,
    recipients = 0;
  for (let i = 0; i < players; i++) {
    const viewer = make(256 + ((i * 37) % 57) - 28, 256 + ((i * 17) % 55) - 27);
    viewer.client = {
      mobile: viewer,
      updateRange: i % 2 ? 18 : 24,
      _visibleMobiles: new Set(),
      send(p) {
        packets++;
        let hash = this.hash;
        for (let i = 0; i < p.length; i++) hash = (Math.imul(hash, 31) + p[i]) >>> 0;
        this.hash = hash;
      },
      hash: 0,
    };
    listeners.push(viewer);
  }
  world.enableOnlineMobileIndex();
  const actors = Array.from({ length: movers }, (_, i) => make(255, 244 + (i % 24)));
  const ai = new AIScheduler(world, {
    mobileMovingPacketFor: (m, v) =>
      mobileMoving({
        serial: m.serial,
        body: m.body,
        x: m.x,
        y: m.y,
        z: m.z,
        direction: m.direction,
        notoriety: viewerNotoriety(m, v, world),
      }),
    mobileIncomingPacketFor: (m, v) =>
      mobileIncoming({
        serial: m.serial,
        body: m.body,
        x: m.x,
        y: m.y,
        z: m.z,
        direction: m.direction,
        notoriety: viewerNotoriety(m, v, world),
      }),
    healthUpdatePacket: (m) => healthUpdate({ serial: m.serial, current: m.hp, max: m.hpMax }),
    removeEntityPacket: removeEntity,
  });
  const times = [];
  let base;
  for (let step = -warmup; step < pulses; step++) {
    if (step === 0) {
      base = runtimeGovernor.visibilityCache.snapshot();
      packets = recipients = 0;
    }
    const start = performance.now();
    for (let i = 0; i < movers; i++) {
      const npc = actors[i];
      npc.x = step % 2 ? 255 : 256;
      world.sectors.moveMobile(npc);
      if (mode === 'npc') ai._broadcastMove(npc);
      else {
        // The exact candidate and per-client range gates used by player movement.
        const sender = listeners[i];
        sender.x += step % 2 ? -1 : 1;
        world.sectors.moveMobile(sender);
        for (const viewer of nearbyClients(world, sender, sender, MAX_UPDATE_RANGE + 1)) {
          if (inRange(viewer, sender, clientUpdateRange(viewer.client))) recipients++;
        }
      }
    }
    if (step >= 0) times.push(performance.now() - start);
  }
  const cache = runtimeGovernor.visibilityCache.snapshot();
  times.sort((a, b) => a - b);
  const q = (n) => Number(times[Math.ceil(n * times.length) - 1].toFixed(3));
  return {
    mode,
    p50: q(0.5),
    p95: q(0.95),
    p99: q(0.99),
    cacheHits: cache.hits - base.hits,
    cacheMisses: cache.misses - base.misses,
    ...(mode === 'npc'
      ? { packets, signature: listeners.reduce((total, m) => total + m.client.hash, 0) }
      : { recipients }),
  };
}
console.log(
  JSON.stringify({
    node: process.version,
    players,
    movers,
    pulses,
    results: [run('npc'), run('player-neighbors')],
  }),
);
