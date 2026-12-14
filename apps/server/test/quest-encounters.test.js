import { existsSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as protocol from '@uo/protocol';
import { World } from '../src/world/world.js';
import { MonsterRegistry } from '../src/world/monsters.js';
import { AIScheduler } from '../src/world/ai.js';
import { Spawner } from '../src/spawner.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import { CommandRegistry } from '../src/net/commands.js';
import { landProvider } from '../src/world/land-provider.js';
import { resolveStep } from '../src/world/movement.js';
import { snapshotWorld, restoreWorld } from '../src/world/persistence.js';
import * as corpse from '../src/corpse.js';
import monsters from '../../scripts/src/data/config/monsters.json';
import aggressive from '../../scripts/src/npcs/ai/aggressive.js';
import archer from '../../scripts/src/npcs/ai/archer-ai.js';
import mage from '../../scripts/src/npcs/ai/mage-ai.js';
import necro from '../../scripts/src/npcs/ai/necro-ai.js';
import quests from '../../scripts/src/quests/chain-loader.js';
import commands from '../../scripts/src/commands/quest/chain.js';
import encounters, { QUEST_ENCOUNTERS } from '../../scripts/src/spawns/quest-encounters.js';

const cleanup = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()();
  vi.restoreAllMocks();
});

function setup(world = new World()) {
  const api = {
    world, game: createScriptGameApi({ world, protocol }), corpse, protocol,
    events: world.events, lifecycle: { event: (bus, name, fn) => fn ? bus.on(name, fn) : world.events.on(bus, name) },
    systems: {}, ctx: {}, ai: new AIScheduler(world, {}), combat: { animate: vi.fn(), damage: vi.fn() },
    commands: new CommandRegistry(), monsters: new MonsterRegistry(),
  };
  api.spawner = new Spawner(world, (...args) => api.ctx.spawnFactory(...args));
  for (const row of monsters) api.monsters.register(row);
  cleanup.push(() => api.spawner.dispose(), aggressive(api), archer(api), mage(api), necro(api),
    quests(api), commands(api), encounters(api));
  return api;
}

function playerAt(api, position) {
  const player = api.world.createMobile({ ...position, body: 400, name: 'Tracker' });
  player.isPlayer = true;
  player.client = { mobile: player, send() {}, sendSystemMessage: vi.fn(), account: { accessLevel: 'Player' } };
  api.world.markMobileOnline(player);
  return player;
}

function mockFlatLand() {
  vi.spyOn(landProvider,'landAt').mockReturnValue({ tileId: 3, z: 0 });
  vi.spyOn(landProvider,'staticsAt').mockReturnValue([]);
}

const groupFor = (api, kind) => api.spawner.groups.get('quest-encounter:' + kind);
const seedFor = api => api.systems.worldContentSeeds.get('quest-encounters');
const assets = name => new URL('../../client/public/assets/' + name, import.meta.url);

describe('server quest encounters', () => {
  it('provides location hints, loads only requested facets and removes groups without touching players', () => {
    const api = setup();
    expect(api.spawner.groups.size).toBe(0);
    const seed = seedFor(api);
    const umbra = QUEST_ENCOUNTERS.find(row => row.kind === 'restless-corpse');
    const count = QUEST_ENCOUNTERS.filter(row => row.map === umbra.map).length;
    expect(seed.apply({ facets: [umbra.map] })).toEqual({ added:count, failed:0 });
    expect(seed.apply({ facets: [umbra.map] }).added).toBe(0);
    expect(seed.apply().added).toBe(29-count);
    expect(seed.apply().added).toBe(0);
    const sender = playerAt(api,umbra);
    const state = sender.client;
    for (const action of ['start','status']) {
      state.sendSystemMessage.mockClear();
      api.commands.dispatch('chain ' + action + ' dark-tides', {state,sender,world:api.world});
      expect(state.sendSystemMessage).toHaveBeenCalledWith(expect.stringContaining('Umbra / Corrupted Forest (Malas, 2186, 1236)'));
    }
    expect(seed.remove({facets:[umbra.map]}).removed).toBe(count);
    expect(seed.remove().removed).toBe(29-count);
    expect(api.world.mobiles.get(sender.serial)).toBe(sender);
    cleanup.pop()();
    expect(api.systems.questEncounters).toBeUndefined();
  });

  it('preserves active serials across reload and restart, enforces cooldown and bypasses density for named enemies', () => {
    mockFlatLand();
    const api = setup();
    const kind = 'charybdis';
    const point = api.systems.questEncounters.get(kind);
    seedFor(api).apply();
    api.world._createWorldDone = true;
    const player = playerAt(api,point);
    const now = Date.now();
    api.spawner.activateNear(player,64,now);
    api.spawner.tick(now);
    const before = groupFor(api,kind);
    const [serial] = before.spawnedSerials;
    expect(api.world.mobiles.get(serial)?.kind).toBe(kind);
    cleanup.pop()();
    cleanup.push(encounters(api));
    expect([...groupFor(api,kind).spawnedSerials]).toEqual([serial]);
    const other = new World();
    restoreWorld(other,JSON.parse(JSON.stringify(snapshotWorld(api.world))));
    const reloaded = setup(other);
    const live = groupFor(reloaded,kind);
    expect([...live.spawnedSerials]).toEqual([serial]);
    const tracker = playerAt(reloaded,point);
    reloaded.spawner.setDensity(10);
    reloaded.spawner.tick(Date.now()+60_000);
    expect([...live.spawnedSerials]).toEqual([serial]);
    const monster = other.mobiles.get(serial);
    expect(monster.name).toBe('Charybdis');
    corpse.killMobile(other,monster,tracker);
    expect(live.spawnedSerials.size).toBe(0);
    const deadline = live.nextSpawnAt;
    reloaded.spawner.activateNear(tracker,64,deadline-1);
    reloaded.spawner.tick(deadline-1);
    expect(live.spawnedSerials.size).toBe(0);
    reloaded.spawner.setDensity(0.1);
    reloaded.spawner.tick(deadline);
    expect(live.spawnedSerials.size).toBe(1);
    seedFor(reloaded).remove();
    expect(other.mobiles.get(tracker.serial)).toBe(tracker);
    expect(reloaded.spawner.runtimeSnapshot().trackedMobiles).toBe(0);
  });

  it('rejects unloaded, isolated, occupied or blocked tiles without invoking the factory', () => {
    const api = setup();
    const source = api.systems.questEncounters.get('arena-dummy');
    const rect = { x1:source.x, x2:source.x, y1:source.y, y2:source.y };
    const position = () => api.spawner._pickPos(rect,source.map,source.z,true);
    const tile = vi.spyOn(landProvider,'landAt').mockReturnValue(null);
    vi.spyOn(landProvider,'staticsAt').mockReturnValue([]);
    expect(position()).toBe(null);
    tile.mockImplementation((m,x,y)=>({tileId:3,z:x===source.x && y===source.y ? 0 : 80}));
    expect(position()).toBe(null);
    tile.mockReturnValue({tileId:3,z:0});
    expect(position()?.z).toBe(0);
    const player = playerAt(api,source);
    expect(position()).toBe(null);
    api.world.destroyMobile(player.serial);
    api.world.canSpawnMobile = () => false;
    expect(position()).toBe(null);
  });

  it('casts with numeric Magery while respecting empty configured spellbooks', () => {
    const api = setup();
    const kind = 'charybdis';
    const template = api.monsters.get(kind);
    const location = {x: 100, y: 120, z: 0, map: 1};
    const mob = api.ctx.spawnFactory(api.world,kind,location);
    const player = playerAt(api,{...location,x:105});
    const behavior = api.ai.behaviors.get('mage');
    const cast = () => behavior.tick({world:api.world, now:Date.now()}, mob,
      {...behavior.initState(),kind,targetSerial:player.serial});
    template.magery={spells:[]};
    cast();
    expect(api.combat.damage).not.toHaveBeenCalled();
    template.magery=100;
    cast();
    expect(api.combat.damage).toHaveBeenCalledWith(api.world, player, expect.any(Number), mob);
  });

  it('spawns every quest enemy through the real factory, binds AI and advances each matching kill objective', () => {
    // CI can lack exported game assets. The local run uses the actual terrain,
    // height, statics and bodies on all five facets, with no synthetic world save.
    const real = [0,1,2,3,5].every(m => existsSync(assets('map'+m+'.bin')));
    const atlas = existsSync(assets('mobiles-atlas.json'))
      ? JSON.parse(readFileSync(assets('mobiles-atlas.json'), 'utf8')) : null;
    if (!real) vi.spyOn(landProvider,'staticsAt').mockReturnValue([]);
    const api = setup();
    const spawner = api.spawner;
    const sys = api.systems.questChains;
    expect(seedFor(api).apply()).toEqual({added:29,failed:0});
    expect(spawner.groups.size).toBe(29);
    const then = Date.now()+60_000;
    spawner.tick(then);
    expect(spawner.runtimeSnapshot().trackedMobiles).toBe(0);
    let kills = 0;
    for (const row of QUEST_ENCOUNTERS) {
      const {kind,x,y,z,map} = row;
      if (!real) vi.spyOn(landProvider,'landAt').mockReturnValue({tileId:3,z});
      const group = groupFor(api,kind);
      const player = playerAt(api,{x,y,z,map});
      const chain = sys.list().find(c => c.stages.some(s => s.objectives.some(o => o.kind === 'slay' && o.target === kind)));
      expect(chain,kind).toBeDefined();
      const stage = chain.stages.findIndex(s=>s.objectives.some(o=>o.target===kind));
      const goal = chain.stages[stage].objectives.find(o=>o.target===kind);
      expect(sys.start(player,chain.id).ok).toBe(true);
      const progress = sys.status(player,chain.id);
      progress.stage = stage;
      const template = api.monsters.get(kind);
      if (atlas) expect(atlas.bodies[template.bodyId],kind).toBeDefined();
      spawner.activateNear(player,64,then);
      for (let i=0;i<goal.count;i++) {
        for (let attempt=0;attempt<5 && !group.spawnedSerials.size;attempt++) {
          spawner.tick(Math.max(then,group.nextSpawnAt));
        }
        const [serial] = group.spawnedSerials;
        const mob = api.world.mobiles.get(serial);
        expect(mob,kind).toMatchObject({name:template.name, kind, body:template.bodyId, map, spawnerId:group.id});
        expect(api.ai.bindings.get(serial)?.behavior,kind).toBe(template.ai);
        expect(resolveStep(map,mob.x,mob.y,mob.z,mob.x,mob.y)).toBe(mob.z);
        expect(Math.abs(mob.z-z)).toBeLessThanOrEqual(8);
        corpse.killMobile(api.world,mob,player);
        expect(progress.counters['slay:'+kind],kind).toBe(i+1);
        kills++;
      }
      api.world.destroyMobile(player.serial);
    }
    expect(kills).toBeGreaterThan(100);
  },15_000);
});
