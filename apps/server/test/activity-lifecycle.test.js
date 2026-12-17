// Functional coverage for the catalog. Keep payloads consistent with the live
// producers in movement, corpse, combat, crafting, speech and bulk orders.
// No stage indexes, progress, targeting keys or participant scores are edited.
import { it, expect, describe, vi } from 'vitest';
import { fileURLToPath } from 'node:url';
import { RegionRegistry } from '../src/regions.js';
import loadRegions from '../../scripts/src/regions/default.js';
import { World } from '../src/world/world.js';
import { GameSystemRuntime, loadGameSystemCatalog } from '../src/systems/game-systems.js';
import { registerVisitProgress, updateRegion } from '../src/systems/region-onenter.js';
import { childrenOf } from '../src/world/items.js';

const sourceFile = fileURLToPath(new URL('../../scripts/src/data/config/game-systems.json', import.meta.url));
const catalog = loadGameSystemCatalog(sourceFile).definitions;

// Sample interior points and edges because child regions overlap their parents.
const regions = new RegionRegistry();
loadRegions({ regions });
const destinations = new Map();
for (const r of regions.regions)
  for (const d of r.rects ?? []) {
    for (const x of [d.x1, (d.x1 + d.x2) >> 1, d.x2 - 1]) {
      for (const y of [d.y1, (d.y1 + d.y2) >> 1, d.y2 - 1]) {
        if (regions.primary(r.map, x, y)?.name === r.name) destinations.set(r.name, { map: r.map, x, y });
      }
    }
  }
const places = [...destinations.values()];
function player(world, n) {
  const mob = world.createMobile({ name: 'Tester ' + n, str: 100, dex: 100, int: 100, stam: 100, map: 1 });
  mob.isPlayer = true;
  mob.accountName = 'tester-' + n;
  mob.client = { mobile: mob, sendSystemMessage() {} };
  const pack = world.createItem({ itemId: 0xe75, parent: mob.serial, layer: 21, gumpId: 0x3c });
  mob.equipment = new Map([[21, pack]]);
  return mob;
}

function advance(runtime, world, actor, instance, stage, attempt) {
  const serial = 5000 + attempt;
  switch (stage.event) {
    case 'activity:action': {
      const result = runtime.handleRequest(actor.client, {
        operation: 'action',
        instanceId: instance.id,
        actionId: stage.actions[0],
      });
      if (!result.ok) throw Error(stage.id + ': ' + result.error);
      break;
    }
    case 'region:enter':
      expect(places[attempt]).toBeDefined();
      Object.assign(actor, places[attempt]);
      world.sectors.moveMobile(actor);
      updateRegion(actor, (m) => regions.primary(m.map, m.x, m.y)?.name ?? null, { world });
      break;
    case 'speech':
      world.events.emit('speech', {
        speaker: actor,
        state: actor.client,
        text: 'Survey report ' + attempt,
        hue: 33,
        type: 0,
      });
      break;
    case 'mobile:killed':
      world.events.emit(stage.event, { killer: actor, victim: { serial, kind: 'orc' }, corpse: null });
      break;
    case 'combat:damage': {
      const victim = { serial, kind: 'orc' };
      world.events.emit(stage.event, { target: victim, victim, attacker: actor, source: actor, amount: 10 });
      break;
    }
    case 'craft:completed':
      world.events.emit(stage.event, {
        player: actor,
        crafter: actor,
        recipe: { id: 'sword' },
        result: { ok: true, item: { serial } },
      });
      break;
    case 'bod:turnedIn':
      world.events.emit(stage.event, { player: actor, bod: { serial }, vendor: { serial: 4 }, gold: 50 });
      break;
    default:
      throw Error('No producer for ' + stage.event);
  }
}

describe('all shipped activities, from joining to the first reward', () => {
  it.each(catalog.map((d) => [d.id, d]))('%s', (id, definition) => {
    let time = Date.UTC(2026, 0, 1, 12);
    const world = new World();
    // The tests exercise the common runtime only. Optional legacy engine
    // callbacks are not part of this fixture and do not award any progress.
    const systems = Object.fromEntries(catalog.map((d) => [d.adapter, {}]));
    Object.assign(systems, { itemRegistry: {}, trace: {} });
    const options = { world, systems, sourceFile, now: () => time, random: () => 0 };
    let runtime = new GameSystemRuntime(options);
    const players = Array.from({ length: definition.party.min }, (_, i) => player(world, i));
    const actor = players[0];
    const pack = actor.equipment.get(21);
    const off = registerVisitProgress({
      get gameSystems() {
        return runtime;
      },
    });
    try {
      if (definition.clientMode === 'enhanced') expect(runtime.join(actor, id).requiresNodeUO).toBe(true);
      for (const m of players)
        expect(runtime.handleRequest(m.client, { operation: 'join', systemId: id }).ok).toBe(true);
      const key = runtime.instanceForPlayer(actor, id).id;
      for (const [index, stage] of definition.stages.entries()) {
        const instance = runtime.instances.get(key);
        expect(instance.status).toBe('active');
        expect(instance.stageIndex).toBe(index);
        for (let i = 0; i < stage.goal + 1 && instance.stageIndex === index; i++) {
          time += Math.max(3000, definition.cooldownSeconds * 1000 || 0);
          actor.stam = 100;
          runtime.tick();
          advance(runtime, world, actor, instance, stage, i);
        }
        expect(instance.stageIndex, stage.event + ' stalled at ' + instance.progress + '/' + stage.goal).toBe(
          index + 1,
        );
        if (index === 0) {
          world._persistedGameSystems = JSON.parse(JSON.stringify(runtime.serialize()));
          runtime.dispose();
          delete actor.equipment;
          runtime = new GameSystemRuntime(options);
        }
      }
      expect(runtime.instances.get(key).status).toBe('completed');
      expect(actor.gameSystems.completions[id]).toBe(1);
      expect(actor.gameSystems.tokens).toBeGreaterThan(0);
      const rewards = () => [...childrenOf(world, pack.serial)].map((item) => item.itemId);
      const expected = definition.reward.items.filter((i) => i.chancePermille > 0).map((i) => i.artId);
      expect(rewards()).toEqual(expected);
      for (const item of childrenOf(world, pack.serial))
        if (item.accountBound) expect(item.boundAccount).toBe(actor.accountName);
      runtime.tick();
      runtime.playerSnapshot(actor);
      expect(rewards()).toEqual(expected);
      expect(runtime.join(actor, id, { allowEnhanced: true }).ok).toBe(false);
    } finally {
      off();
      runtime.dispose();
    }
  });
});

it('keeps processing crossings after one quest listener fails and follows hot reloads', () => {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
  const chains = { recordVisit: vi.fn() };
  const systems = {
    quests: {
      notifyEvent() {
        throw Error('Quest failed');
      },
    },
    questChains: chains,
    gameSystems: { notifyRegion: vi.fn() },
  };
  const dispose = registerVisitProgress(systems);
  const mob = { activeQuests: [] };
  try {
    updateRegion(mob, () => 'Minoc');
    expect(spy).toHaveBeenCalledOnce();
    expect(chains.recordVisit).toHaveBeenCalledWith(mob, 'Minoc');
    expect(systems.gameSystems.notifyRegion).toHaveBeenCalledWith(mob, 'Minoc');
    systems.questChains = { recordVisit: vi.fn() };
    updateRegion(mob, () => 'Britain');
    expect(chains.recordVisit).toHaveBeenCalledOnce();
    expect(systems.questChains.recordVisit).toHaveBeenCalledWith(mob, 'Britain');
    dispose();
    updateRegion(mob, () => 'Yew');
    expect(systems.gameSystems.notifyRegion).toHaveBeenCalledTimes(2);
  } finally {
    dispose();
    spy.mockRestore();
  }
});
