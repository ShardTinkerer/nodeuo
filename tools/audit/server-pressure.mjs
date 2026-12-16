// CPU-only microbenchmarks. Use mixed-shard.mjs for real transport timings.
import assert from 'node:assert/strict';
import { AIScheduler } from '../../apps/server/src/world/ai.js';
import { EntityDirty, InterestManager } from '../../apps/server/src/world/interest-management.js';
import { installNodeUOReplication } from '../../apps/server/src/systems/nodeuo-replication.js';

function npcPulse(size, active) {
  let now = Date.now();
  const clock = Date.now;
  const world = {
    hasOnlineMobiles: () => true,
    mobiles: new Map(),
    sectors: { mobileSerialsNear() {}, nearestOnlineDistance: (_, map, x) => (x <= active ? 12 : Infinity) },
    _onlineMobilesAuthoritative: true,
  };
  const ai = new AIScheduler(world, { tickBudgetMs: 1000, maxTicksPerPulse: Math.max(active, 500) });
  ai.registerBehavior({ name: 'standing', tick() {} });
  for (let serial = 1; serial <= size; serial++) {
    const mob = { serial, map: 0, x: serial, y: 0 };
    world.mobiles.set(serial, mob);
    ai.attach(mob, 'standing');
  }
  Date.now = () => now;
  const samples = [];
  try {
    for (let i = 0; i < 30; i++) {
      ai._tickAll();
      now += 503;
    }
    const before = ai.runtimeSnapshot();
    for (let i = 0; i < 128; i++) {
      const start = performance.now();
      ai._tickAll();
      samples.push(performance.now() - start);
      now += 503;
    }
    const after = ai.runtimeSnapshot();
    const ticked = after.ticked - before.ticked;
    assert.equal(ticked, active * samples.length);
    samples.sort((a, b) => a - b);
    return {
      size,
      active,
      sleepSkips: after.sleepSkips - before.sleepSkips,
      checked: after.checked - before.checked,
      ticked,
      mean: samples.reduce((a, b) => a + b) / samples.length,
      p50: samples[64],
      p95: samples[121],
      p99: samples[126],
    };
  } finally {
    Date.now = clock;
  }
}

async function replication(viewers) {
  const interest = new InterestManager();
  const world = { interest, mobiles: new Map(), items: new Map() };
  const replication = installNodeUOReplication({ world, connections: new Set(viewers?[{}]:[]) });
  try {
    for (let i = 1; i <= 120000; i++) {
      interest.mark(i, EntityDirty.Created, 'mobile');
      interest.mark(i, EntityDirty.Removed, 'mobile');
    }
    const start = performance.now();
    while (replication.diagnostics().pending) await new Promise((resolve) => setImmediate(resolve));
    const drainMs = performance.now() - start;
    while (interest.consume(2048).length) {
      /* exercise production chunk sizes */
    }
    const { pending, trackedRevisions, dropped } = interest.snapshot();
    assert.equal(pending, 0);
    assert.equal(trackedRevisions, 0);
    assert.equal(dropped, 20000);
    assert.equal(replication.diagnostics().maxBatchRows, viewers?1024:0);
    return { drainMs, trackedRevisions, dropped, ...replication.diagnostics() };
  } finally {
    replication.close();
  }
}

console.table([npcPulse(160, 160), npcPulse(12000, 120)]);
console.log({empty:await replication(false), connected:await replication(true)});
