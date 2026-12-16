import { describe, expect, it, vi } from 'vitest';
import { NodeUOFeature, NodeUOWorldField } from '@uo/nodeuo-protocol';
import { installNodeUOReplication } from '../src/systems/nodeuo-replication.js';
import { EntityDirty, InterestManager } from '../src/world/interest-management.js';
import { trySendNodeUOEntityBatch, trySendNodeUOEntityRemoved } from '../src/net/handlers/nodeuo-modern.js';
import { AIScheduler } from '../src/world/ai.js';

const nextFrame = () => new Promise((resolve) => setImmediate(resolve));

describe('pressure and lifecycle', () => {
  it('retains live revisions but retires evicted removals, including on budget reduction', () => {
    const manager = new InterestManager({ maxDirty: 2048 });
    const seen = [];
    manager.onDirty((serial, mask) => seen.push([serial, mask]));
    manager.mark(1, EntityDirty.Created);
    manager.mark(2, EntityDirty.Removed);
    manager.mark(2, EntityDirty.Created);
    for (let i = 3; i <= 3072; i++) manager.mark(i, EntityDirty.Removed);
    expect(manager.snapshot()).toMatchObject({ pending: 2048, dropped: 1024, trackedRevisions: 2050 });
    manager.maxDirty = 1024;
    expect(manager.snapshot()).toMatchObject({ pending: 1024, dropped: 2048, trackedRevisions: 1026 });
    manager.forget(2049);
    expect(manager.consume(2).map((row) => row.serial)).toEqual([2050, 2051]);
    manager.mark(2050, EntityDirty.Created);
    expect(manager.consume(2048).at(-1).serial).toBe(2050);
    expect(manager.snapshot()).toMatchObject({ trackedRevisions: 3, pending: 0 });
    expect(manager.revision(2)).toBe(2);
    expect(manager.revision(2050)).toBe(1);
    expect(seen).toHaveLength(3074);
  });

  it('drains at most 1024 rows per turn, picks up reentrant work and cancels pending callbacks', async () => {
    const interest = new InterestManager();
    const world = { interest, mobiles: new Map(), items: new Map() };
    const sent = [];
    const state = {
      mobile: { serial: 5000, x: 0, y: 0 },
      ctx: { world },
      _visibleMobiles: new Set([2, 1025, 1026]),
      _nodeUOWorld: { ready: true, baseline: 1, sequence: 1, sent: 0 },
      nodeUOJsonTransport: true,
      nodeUOFeatures: new Map([[NodeUOFeature.WorldDelta, 1]]),
      supportsNodeUO: (feature) => feature === NodeUOFeature.WorldDelta,
      sendNodeUOMessage: (message) => {
        sent.push(...message.payload.entities);
        if (sent.length === 1) interest.mark(1026, EntityDirty.Removed, 'mobile');
        return true;
      },
    };
    const replication = installNodeUOReplication({ world, connections: new Set([state]) });
    try {
      world.mobiles.set(2, { serial: 2, x: 3, y: 5, z: 0, map: 0, body: 17 });
      for (let i = 1; i <= 1025; i++) interest.mark(i, EntityDirty.Removed, 'mobile');
      interest.mark(2, EntityDirty.Created, 'mobile');
      await nextFrame();
      expect(replication.diagnostics()).toMatchObject({
        dirtyRows: 1024,
        pending: 2,
        maxBatchRows: 1024,
        peakDepth: 1025,
      });
      await nextFrame();
      expect(sent.map((row) => row.serial)).toEqual([2, 1025, 1026]);
      expect(sent[0].removed).toBeUndefined();
      expect(sent.slice(1).every((row) => row.removed)).toBe(true);
      interest.mark(2, EntityDirty.Position, 'mobile');
      replication.close();
      await nextFrame();
      expect(replication.diagnostics()).toMatchObject({ dirtyRows: 1026, pending: 0, scheduled: false });
    } finally {
      replication.close();
    }
  });
});

it('sends position overflow on later frames, respecting visibility, removal and independent reliable fields', () => {
  vi.useFakeTimers();
  try {
    const sent = [];
    const world = { mobiles: new Map(), items: new Map() };
    for (let i = 1; i <= 6; i++)
      world.mobiles.set(i, { serial: i, x: i, y: 0, z: 0, map: 0, body: 17, hp: 100 });
    const state = {
      ctx: { world },
      mobile: world.mobiles.get(1),
      _visibleMobiles: new Set([2, 3, 4, 5, 6]),
      _nodeUOWorld: { ready: true, baseline: 1, sequence: 1, sent: 0 },
      _nodeUOAdaptiveSubscription: { rateHz: 10, maxEntities: 1, components: [], fields: [] },
      nodeUOJsonTransport: true,
      nodeUOFeatures: new Map([[NodeUOFeature.WorldDelta, 1]]),
      supportsNodeUO: (feature) => feature === NodeUOFeature.WorldDelta,
      sendNodeUOMessage: (msg) => {
        sent.push(msg);
        return true;
      },
    };
    const update = (mask, ...serials) =>
      trySendNodeUOEntityBatch(
        state,
        serials.map((serial) => ({ serial, mask })),
      );
    expect(update(NodeUOWorldField.Position, 1, 2, 3, 4, 5, 6)).toBe(true);
    expect(sent).toHaveLength(1);
    world.mobiles.get(2).x = 19;
    update(NodeUOWorldField.Position, 2);
    update(NodeUOWorldField.Vitals, 2, 5);
    expect(sent).toHaveLength(3);
    trySendNodeUOEntityRemoved(state, 3);
    state._visibleMobiles.delete(4);
    vi.advanceTimersByTime(600);
    expect(sent.map((m) => m.payload.entities[0].serial)).toEqual([1, 2, 5, 3, 2, 5, 6]);
    expect(sent[4].payload.entities[0].components.position.x).toBe(19);
    expect(state._nodeUOReplicationPending.size).toBe(0);
    expect(state._nodeUOReplicationTimer).toBeNull();
    state.ws = { bufferedAmount: 1200 };
    state.backpressureLimits = { soft: 1000 };
    state._nodeUOAdaptiveSubscription = null;
    update(NodeUOWorldField.Position, 2);
    update(NodeUOWorldField.Position, 5);
    world.mobiles.get(2).x = 21;
    vi.advanceTimersByTime(200);
    expect(sent).toHaveLength(7);
    state.ws.bufferedAmount = 0;
    vi.advanceTimersByTime(50);
    expect(sent[7].payload.entities.map((entity) => entity.serial)).toEqual([2, 5]);
    expect(sent[7].payload.entities[0].components.position.x).toBe(21);
    expect(state._nodeUOReplicationPending.size).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

function setupAI() {
  const ticks = [];
  const world = {
    hasOnlineMobiles: () => true,
    mobiles: new Map(),
    _onlineMobilesAuthoritative: true,
    sectors: { mobileSerialsNear: () => [1], nearestOnlineDistance: () => Infinity },
  };
  const ai = new AIScheduler(world, { tickBudgetMs: 1000, maxTicksPerPulse: 200 });
  for (const name of ['old', 'new'])
    ai.registerBehavior({ name, tick: (_ctx, mob) => ticks.push([mob.serial, name]) });
  const add = (serial) => {
    const mob = { serial, map: 0, x: 1, y: 1 };
    world.mobiles.set(serial, mob);
    ai.attach(mob, 'old');
    return mob;
  };
  return { world, ai, add, ticks };
}

describe('AI pulse under load', () => {
  it('rechecks proximity exactly at the four second boundary, respecting direct combat and movement wakes', () => {
    const date = vi.spyOn(Date, 'now').mockReturnValue(10000);
    try {
      const { ai, add, world, ticks } = setupAI();
      add(1);
      const enemy = add(2);
      add(3);
      ai._tickAll();
      date.mockReturnValue(10500);
      ai._tickAll();
      expect(ai.runtimeSnapshot().sleepSkips).toBe(3);
      date.mockReturnValue(14000);
      ai._tickAll();
      expect(ticks).toEqual([]);
      date.mockReturnValue(14500);
      enemy.combatant = 100;
      ai.bindings.get(3).state.targetSerial = 101;
      world.sectors.nearestOnlineDistance = () => 5;
      ai.wakeNear(enemy);
      ai._tickAll();
      expect(ticks).toEqual([
        [1, 'old'],
        [2, 'old'],
        [3, 'old'],
      ]);
    } finally {
      date.mockRestore();
    }
  });
  it('keeps behavior rebinds and removals consistent across order compaction', () => {
    const { ai, add, ticks } = setupAI();
    const mobs = Array.from({ length: 100 }, (_, i) => add(i + 1));
    for (const mob of mobs.slice(0, 70)) ai.detach(mob);
    for (const mob of mobs.slice(70)) mob._aiForceActive = true;
    ai.attach(mobs[99], 'new');
    ai._tickAll();
    expect(ai.runtimeSnapshot().orderSlots).toBe(30);
    expect(ticks).toHaveLength(30);
    expect(ticks.at(-1)).toEqual([100, 'new']);
    ai.detach(mobs[99]);
    expect(ai.bindings.has(100)).toBe(false);
  });
});

it('avoids empty-shard work and promotes combat ahead of a backlog without starving terrain', async () => {
  const interest=new InterestManager();
  const world={interest,mobiles:new Map(),items:new Map()};
  const connections=new Set();
  const r=installNodeUOReplication({world,connections});
  try {
    interest.mark(1,EntityDirty.Position,'mobile');
    expect(r.diagnostics()).toMatchObject({pending:0,scheduled:false});
    connections.add({});
    for(let i=1;i<=2000;i++)interest.mark(i,EntityDirty.Properties,'item');
    for(let i=2001;i<=3000;i++){
      interest.mark(i,EntityDirty.Appearance,'mobile');
      interest.mark(i,EntityDirty.Vitals,'mobile');
    }
    expect(r.diagnostics()).toMatchObject({pending:3000,priorityPending:1000});
    await nextFrame();
    expect(r.diagnostics()).toMatchObject({pending:1976,priorityPending:232});
    await nextFrame();
    expect(r.diagnostics()).toMatchObject({pending:952,priorityPending:0});
    await nextFrame();
    expect(r.diagnostics()).toMatchObject({pending:0,scheduled:false});
  } finally {r.close()}
});
