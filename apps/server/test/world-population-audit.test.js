import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { RegionRegistry } from '../src/regions.js';
import { Spawner } from '../src/spawner.js';
import { MonsterRegistry } from '../src/world/monsters.js';
import { NpcRegistry } from '../src/world/npcs.js';
import { restoreWorld, snapshotWorld, splitSnapshot } from '../src/world/persistence.js';
import { World } from '../src/world/world.js';
import * as templates from '../src/world/templates.js';
import { applyXmlSpawners, deleteXmlSpawners } from '../../scripts/src/commands/admin/xmlload.js';
import registerMobiles from '../../scripts/src/npcs/00-servuo-mobile-catalog.js';
import registerAggressive from '../../scripts/src/npcs/ai/aggressive.js';
import registerVendors from '../../scripts/src/npcs/vendors/vendor.js';
import registerRegions from '../../scripts/src/regions/default.js';
import registerCamps from '../../scripts/src/spawns/camps.js';
import registerDefault from '../../scripts/src/spawns/default.js';
import registerDoom from '../../scripts/src/spawns/doom-gauntlet.js';
import registerLevers from '../../scripts/src/spawns/doom-lever-puzzle.js';
import registerSkyGarden from '../../scripts/src/spawns/tokuno-sky-garden.js';
import { applyRegisteredWorldContent } from '../../scripts/src/_world-content.js';
import * as doomLeverPuzzle from '../src/systems/bosses/doom-lever-puzzle.js';

const data = (file) => JSON.parse(readFileSync(new URL(`../../scripts/src/data/${file}.json`, import.meta.url), 'utf8'));

function fixture() {
  const world = new World();
  const api = {
    world, ctx: {}, monsters: new MonsterRegistry(), npcs: new NpcRegistry(), templates,
    ai: { registerBehavior() {}, unregisterBehavior() {}, attach() {} },
    combat: {}, vendors: { register() {} }, protocol: { mobileIncoming: vi.fn() },
    commands: { register() {}, unregister() {} }, log: vi.fn(),
    lifecycle: { setTimeout: vi.fn(), event: vi.fn(), setInterval: () => ({}) },
  };
  for (const row of data('config/monsters')) api.monsters.register(row);
  for (const row of data('config/npcs')) api.npcs.register(row);
  const items = data('config/items');
  for (const row of items) templates.registerTemplate(row);
  registerMobiles(api);
  api.spawner = new Spawner(world, (...args) => api.ctx.spawnFactory(...args));
  const disposeAi = registerAggressive(api);
  const disposeVendors = registerVendors(api);
  registerDefault(api);
  registerCamps(api);
  return {
    api,
    dispose() {
      disposeAi();
      disposeVendors();
      for (const row of items) templates.unregisterTemplate(row.definitionId);
    },
  };
}

describe('world population audit', () => {
  it('resolves and instantiates the XML, wilderness and camp catalogs without scheduling per-creature world scans', () => {
    const { api, dispose } = fixture();
    try {
      const { world, spawner } = api;
      const result = applyXmlSpawners(api);
      expect(result.added).toBeGreaterThan(6200);
      expect(result.chests).toBe(670);
      expect(result.dropped).toBeLessThanOrEqual(32);
      expect(applyXmlSpawners(api)).toMatchObject({ added: 0, chests: 0 });
      expect(spawner.validateIndex().ok).toBe(true);
      const facets = [[7168, 4096], [7168, 4096], [2304, 1600], [2560, 2048], [1448, 1448], [1280, 4096]];
      const examples = new Map();
      const unbounded = [];
      for (const group of spawner.groups.values()) {
        const [width, height] = facets[group.map];
        const r = group.rect;
        if (r.x1 < 0 || r.x2 >= width || r.y1 < 0 || r.y2 >= height || r.x1 > r.x2 || r.y1 > r.y2) {
          unbounded.push(group.id);
        }
        for (const raw of group.kinds) {
          const entry = spawner._normaliseKindEntry(raw);
          examples.set(`${entry.spawnAs || 'monster'}:${entry.kind}`, entry);
        }
      }
      expect(unbounded).toEqual([]);
      expect(examples.size).toBeGreaterThan(775);
      expect(examples.has('monster:nightmare')).toBe(true);
      expect(examples.has('monster:anchisaur')).toBe(true);
      expect(examples.has('monster:ratman-mage')).toBe(true);
      const spawned = new Map();
      const missing = [];
      for (const [label, { kind, spawnAs }] of examples) {
        const mob = api.ctx.spawnFactory(world, kind, { x: 100, y: 120, z: 0, map: 1, spawnAs });
        if (!mob) missing.push(label);
        spawned.set(label, mob);
      }
      expect(missing).toEqual([]);
      expect(spawned.get('vendor:banker')?.vendorKind).toBe('banker');
      expect(spawned.get('vendor:healer')?.vendorKind).toBe('healer');
      expect(spawned.get('npc:hawkwind')?.name).toBe('Hawkwind');
      expect(api.lifecycle.setTimeout).toHaveBeenCalledTimes(1);
      expect(api.lifecycle.event).toHaveBeenCalledTimes(1);
      expect(api.protocol.mobileIncoming).not.toHaveBeenCalled();
      expect(api.log.mock.calls.filter(([line]) => /failed|threw/.test(line))).toEqual([]);
    } finally { dispose(); }
  }, 20_000);

  it('keeps imported chest ownership through a save, restore and XmlWipe', () => {
    const world = new World();
    const item = world.createItem({ itemId: 0x09ab, map: 1 });
    Object.assign(item, { script: 'treasure-chest', _xmlTreasureId: 'xml-treasure-1-1-2-1-9', isDecoration: true });
    world._treasureChestsApplied.add(item._xmlTreasureId);
    const restored = new World();
    restoreWorld(restored, splitSnapshot(world).items);
    expect(restored.items.get(item.serial)?._xmlTreasureId).toBe(item._xmlTreasureId);
    deleteXmlSpawners({ world: restored }, { facets: [1] });
    expect(restored.items.has(item.serial)).toBe(false);
  });

  it.each([
    [1, 5395, 126, 'Shame'], [1, 5456, 1862, 'Covetous'], [1, 5825, 599, 'Wrong'],
    [1, 5905, 22, 'Hythloth'], [1, 6308, 892, 'Painted Caves'], [3, 324, 64, 'Doom'],
    [3, 423, 430, 'Doom Gauntlet'],
    [4, 735, 1255, 'Zento'], [4, 1169, 998, 'Isamu-Jima'], [4, 270, 628, 'Homare-Jima'],
    [5, 750, 3440, 'Royal City'], [5, 946, 72, 'Stygian Abyss'],
    [5, 1128, 1207, 'Underworld'], [5, 35, 236, 'Tomb of Kings'],
  ])('finds the correct region on facet %i at %i,%i (%s)', (map, x, y, name) => {
    const regions = new RegionRegistry();
    registerRegions({ regions });
    expect(regions.primary(map, x, y)?.name).toBe(name);
    if (['Zento', 'Royal City'].includes(name)) expect(regions.isGuarded(map, x, y)).toBe(true);
  });

  it('places Doom levers on Malas and restores a closed puzzle after a mid-solve restart', () => {
    const world = new World();
    world._createWorldDone = false;
    const api = { world, systems: { doomLeverPuzzle } };
    const dispose = registerLevers(api);
    try {
      expect(applyRegisteredWorldContent(api, { facets: [1] }).added).toBe(0);
      expect(applyRegisteredWorldContent(api, { facets: [3] }).added).toBe(5);
      const lever = [...world.items.values()].find(i => i._leverIndex === 0);
      const seal = [...world.items.values()].find(i => i.name === 'Doom Gauntlet Seal');
      expect(lever).toMatchObject({ map: 3, x: 316, y: 64, z: 5 });
      expect(seal).toMatchObject({ map: 3, x: 324, y: 64, z: -1 });
      const puzzle = doomLeverPuzzle.getLeverPuzzle('doom-entrance');
      puzzle.secret = [true, false, false, false];
      puzzle.setLever(0, true);
      expect(seal.door.isOpen).toBe(true);
      expect(applyRegisteredWorldContent(api).added).toBe(0);
      expect(seal.door.isOpen).toBe(true);
      const restored = new World();
      restoreWorld(restored, snapshotWorld(world));
      restored._createWorldDone = false;
      const api2 = { world: restored, systems: { doomLeverPuzzle } };
      const dispose2 = registerLevers(api2);
      try {
        expect(applyRegisteredWorldContent(api2).added).toBe(0);
        expect(restored.items.get(seal.serial).door.isOpen).toBe(false);
      } finally { dispose2(); }
    } finally { dispose(); }
  });

  it('restores the Tokuno master, harvest timestamps and bonsai and only trades for a delivered reward', () => {
    const world = new World();
    world._createWorldDone = false;
    const player = world.createMobile({ ...data('world/spawns/tokuno-sky-garden').center, isPlayer: true });
    const pack = world.createItem({ itemId: 0x0e75, parent: player.serial, layer: 21 });
    let command;
    const giveItem = vi.fn(() => null);
    const api = {
      world, game: { mobile: { giveItem } },
      commands: { register(cmd) { command = cmd; }, unregister() {} },
    };
    const dispose = registerSkyGarden(api);
    try {
      expect(applyRegisteredWorldContent(api, { facets: [3] }).added).toBe(0);
      expect(applyRegisteredWorldContent(api, { facets: [4] }).added).toBe(1);
      const tree = world.createItem({ itemId: 10460, map: 4, x: 800, y: 1213, z: 25 });
      Object.assign(tree, { _skyGardenTree: true, _skyGardenOwner: player.serial, _skyGardenLastHarvestAt: Date.now() });
      for (let i = 0; i < 5; i++) world.createItem({ itemId: 10460, parent: pack.serial })._skyGardenBonsai = true;
      restoreWorld(world, snapshotWorld(world));
      expect(applyRegisteredWorldContent(api).added).toBe(0);
      const sender = world.mobiles.get(player.serial);
      const state = { sendSystemMessage: vi.fn() };
      command.run({ sender, state, args: ['harvest'] });
      expect(state.sendSystemMessage).toHaveBeenLastCalledWith(expect.stringContaining('Not ready'));
      command.run({ sender, state, args: ['turnin'] });
      expect(giveItem).toHaveBeenCalledTimes(1);
      expect([...world.items.values()].filter(i => i._skyGardenBonsai)).toHaveLength(5);
      const reward = {};
      giveItem.mockReturnValueOnce(reward);
      command.run({ sender, state, args: ['turnin'] });
      expect(reward.tokunoArtifact).toBe(true);
      expect([...world.items.values()].some(i => i._skyGardenBonsai)).toBe(false);
    } finally { dispose(); }
  });

  it('makes all Doom keys obtainable, usable from nested bags after restart and unregisters the kill hook', () => {
    const cfg = data('world/spawns/doom-gauntlet');
    const world = new World();
    world._createWorldDone = false;
    const player = world.createMobile({ ...cfg.darkAltar, isPlayer: true, name: 'Aria' });
    const pack = world.createItem({ itemId: 0x0e75, parent: player.serial, layer: 21 });
    const bag = world.createItem({ itemId: 0x0e76, parent: pack.serial });
    let command, kill;
    const removeHook = vi.fn();
    const api = {
      world, regions: new RegionRegistry(), spawner: new Spawner(world, () => null),
      commands: { register(cmd) { command = cmd; }, unregister() {} },
      corpse: { addKillHook(fn) { kill = fn; return removeHook; } },
    };
    registerRegions(api);
    registerDefault(api);
    const dispose = registerDoom(api);
    const kinds = api.spawner.groups.get('doom-gauntlet').kinds.map(([kind]) => kind);
    for (const key of cfg.gauntletKeys) {
      expect(kinds).toContain(key.bossKind);
      kill(world, { ...cfg.darkFather, kind: key.bossKind }, player);
    }
    const keys = [...world.items.values()].filter((item) => item._gauntletKey);
    expect(keys).toHaveLength(10);
    for (const key of keys) key.parent = bag.serial;
    restoreWorld(world, snapshotWorld(world));
    const sendSystemMessage = vi.fn();
    command.run({ args: ['summon'], sender: world.mobiles.get(player.serial), state: { sendSystemMessage } });
    expect(sendSystemMessage).toHaveBeenCalledWith('The Dark Father materializes!');
    expect([...world.mobiles.values()].find((m) => m._doomBoss)).toMatchObject(cfg.darkFather);
    expect(keys.some(({ serial }) => world.items.has(serial))).toBe(false);
    dispose();
    expect(removeHook).toHaveBeenCalledTimes(1);
  });
});
