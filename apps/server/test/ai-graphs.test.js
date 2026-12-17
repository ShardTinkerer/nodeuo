import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { World } from '../src/world/world.js';
import { AIScheduler } from '../src/world/ai.js';
import { AIBehaviorGraphRegistry, validateAIGraph } from '../src/world/ai-graphs.js';
import { snapshotWorld, restoreWorld } from '../src/world/persistence.js';
import { MonsterRegistry } from '../src/world/monsters.js';
import { applyXmlProperty, applySpawnDirectives } from '../src/systems/xml-spawner.js';

const dirs = [];
afterEach(() => { for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true }); });

function setup() {
  const world = new World();
  const ai = new AIScheduler(world, {
    mobileMovingPacket: () => new Uint8Array(), unicodeSpeechPacket: () => new Uint8Array(),
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nodeuo-ai-'));
  dirs.push(dir);
  return { world, ai, registry: new AIBehaviorGraphRegistry(ai, dir), dir };
}

const graph = {
  id: 'hunter', name: 'Hunter', start: 'start', nodes: [
    { id: 'start', type: 'start', next: 'find' },
    { id: 'find', type: 'acquire-player', next: 'wait', fail: 'end', params: { range: 12 } },
    { id: 'wait', type: 'wait', next: 'end', params: { ms: 50 } },
    { id: 'end', type: 'end' },
  ],
};

describe('visual AI behavior graphs', () => {
  it('rejects dangling edges and unknown executable node types', () => {
    expect(validateAIGraph({ id: 'bad', start: 'x', nodes: [{ id: 'x', type: 'eval-js', next: 'missing' }] })).toMatchObject({ ok: false });
  });

  it('persists, hot-registers and attaches a data-only graph', () => {
    const { world, ai, registry, dir } = setup();
    expect(registry.save(graph).ok).toBe(true);
    expect(fs.existsSync(path.join(dir, 'ai-graphs.json'))).toBe(true);
    expect(ai.behaviors.has('graph:hunter')).toBe(true);
    const npc = world.createMobile({ name: 'hunter', x: 100, y: 100, map: 1 });
    const player = world.createMobile({ name: 'player', x: 102, y: 100, map: 1 });
    player.client = { send() {} };
    ai.tracing = true;
    expect(registry.attach(player, 'hunter')).toBe(false);
    expect(registry.attach(npc, 'hunter')).toBe(true);
    ai._tickAll();
    expect(ai.bindings.get(npc.serial).state.targetSerial).toBe(player.serial);
    expect(registry.executions.get(npc).steps.map(s=>s.id+'/'+s.edge)).toEqual(['start/next','find/next','wait/running']);
    player.hidden = true;
    ai.behaviors.get('graph:hunter').tick({world,now:Date.now()},npc,ai.bindings.get(npc.serial).state);
    expect(ai.bindings.get(npc.serial).state.targetSerial).toBe(0);
  });

  it('loads validated graphs after restart', () => {
    const first = setup(); first.registry.save(graph);
    const secondAi = new AIScheduler(first.world, {
      mobileMovingPacket: () => new Uint8Array(), unicodeSpeechPacket: () => new Uint8Array(),
    });
    const restored = new AIBehaviorGraphRegistry(secondAi, first.dir);
    expect(restored.load()).toBe(1);
    expect(restored.get('hunter')?.name).toBe('Hunter');
  });

  it('restores a custom NPC graph and returns to the previous behavior when it is deleted', () => {
    const first = setup();
    first.registry.save(graph);
    const npc = first.world.createMobile({ name: 'Ranger', x: 120, y: 120, map: 1 });
    const previous = { name: 'ranger', initState: () => ({ nextStep: 5 }), tick() {} };
    first.ai.registerBehavior(previous);
    first.ai.attach(npc, 'ranger');
    expect(first.registry.attach(npc, 'hunter')).toBe(true);
    const restored = setup();
    const registry = new AIBehaviorGraphRegistry(restored.ai, first.dir);
    registry.load();
    restoreWorld(restored.world, JSON.parse(JSON.stringify(snapshotWorld(first.world))));
    restored.ai.registerBehavior(previous);
    expect(registry.restoreBindings()).toEqual({ restored: 1, missing: 0 });
    const mob = restored.world.mobiles.get(npc.serial);
    expect(restored.ai.bindings.get(mob.serial).state.graphNode).toBe('start');
    expect(registry.delete('hunter')).toBe(true);
    expect(mob.aiBehavior).toBe('ranger');
    expect(mob.graphFallback).toBeUndefined();
    expect(restored.ai.bindings.get(mob.serial)).toMatchObject({ behavior: 'ranger', state: { nextStep: 5 } });
  });

  it('falls back to the catalog when a graph was removed offline and protects controlled pets', () => {
    const { registry, world, ai } = setup();
    const monsters = new MonsterRegistry();
    monsters.register({ kind: 'seer', body: 400, ai: 'mage' });
    ai.registerBehavior({ name: 'mage', tick() {} });
    const mob = world.createMobile({ kind: 'seer' });
    mob.aiBehavior = 'graph:missing';
    expect(registry.restoreBindings(monsters)).toEqual({ restored: 0, missing: 1 });
    expect(ai.bindings.get(mob.serial).behavior).toBe('mage');
    registry.save(graph);
    Object.assign(mob, { controlled: true, controlMaster: 8 });
    expect(registry.attach(mob, 'hunter')).toBe(false);
    expect(mob.aiBehavior).toBe('mage');
  });

  it('ignores obstructed candidates and forgets a removed player during a wait', () => {
    const { registry, world, ai } = setup();
    registry.save(graph);
    const mob = world.createMobile({ map: 1, x: 50, y: 50 });
    const blocked = world.createMobile({ map: 1, x: 51, y: 50 });
    const visible = world.createMobile({ map: 1, x: 52, y: 50 });
    blocked.client = visible.client = {};
    ai.canSee = (_mob, actor) => actor !== blocked;
    registry.attach(mob, 'hunter');
    const binding = ai.bindings.get(mob.serial);
    const b = ai.behaviors.get(binding.behavior);
    b.tick({ world, now: 1 }, mob, binding.state);
    expect(mob.combatant).toBe(visible.serial);
    world.mobiles.delete(visible.serial);
    b.tick({ world, now: 2 }, mob, binding.state);
    expect(mob.combatant).toBe(0);
    expect(binding.state.targetSerial).toBe(0);
  });

  it('applies XML AI aliases to the live binding while rejecting unknown or owned overrides', () => {
    const { ai, world } = setup();
    world._ai = ai;
    ai.registerBehavior({ name: 'archer', tick() {}, initState: () => ({ nextSwingAt: 0 }) });
    ai.registerBehavior({ name: 'aggressive', tick() {} });
    const mob = world.createMobile({ kind: 'orc', x: 8, y: 9 });
    ai.attach(mob, 'aggressive');
    applySpawnDirectives(mob, { world, entry: { raw: 'Orc/AI/AIType.AI_Archer' } });
    expect(mob.aiBehavior).toBe('archer');
    expect(mob.xmlAiOverride).toBe('archer');
    expect(ai.bindings.get(mob.serial)).toMatchObject({
      behavior: 'archer', state: { nextSwingAt: 0, kind: 'orc', home: { x: 8, y: 9 } },
    });
    expect(applyXmlProperty(mob, 'AI', 'invalid', { world })).toBe(false);
    Object.assign(mob, { controlled: true, controlMaster: 10 });
    expect(applyXmlProperty(mob, 'AI', 'AI_Melee', { world })).toBe(false);
    expect(mob.aiBehavior).toBe('archer');
  });

  it('derives caster pools from intelligence and honors deliberately empty or partial pools', () => {
    const monsters = new MonsterRegistry();
    const register = (data) => {
      monsters.register({ kind: 'adept', body: 400, ai: 'mage', int: 175, ...data });
      return monsters.get('adept');
    };
    expect(register({})).toMatchObject({ mana: 175, manaMax: 175 });
    expect(register({ mana: 4, manaMax: 60 })).toMatchObject({ mana: 4, manaMax: 60 });
    expect(register({ manaMax: 0 })).toMatchObject({ mana: 0, manaMax: 0 });
    expect(register({ ai: 'melee' }).manaMax).toBeUndefined();
  });
});
