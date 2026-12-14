import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as statusEffects from '../src/status-effects.js';
import * as quests from '../src/systems/quests/quests.js';
import * as mlQuests from '../src/systems/quests/mlquests.js';
import registerNpcQuests from '../../scripts/src/npcs/servuo-p1-mobiles.js';
import registerJournal from '../../scripts/src/commands/quest/questbook.js';
import { XML_OBJECT_BUILDERS } from '../../scripts/src/items/scripts/world/xml-objects.js';
import { World } from '../src/world/world.js';
import { createItem, setItemParent } from '../src/world/items.js';
import { resolveItemType } from '../src/world/item-types.js';
import { snapshotWorld, restoreWorld, saveWorldSync, loadWorldSync } from '../src/world/persistence.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import { applyXmlSpawners, deleteXmlSpawners, tickXmlItems } from '../../scripts/src/commands/admin/xmlload.js';
import registerBooks from '../../scripts/src/items/loaders/books-extended.js';
import buildReadableBookScript from '../../scripts/src/items/scripts/tools/readable-book.js';
import { buildFarmablePlant } from '../../scripts/src/items/scripts/world/farmable.js';

function fixture() {
  const groups = new Map();
  const world = {
    items: new Map(),
    mobiles: new Map(),
    _xmlSpawnersApplied: new Set(),
    _treasureChestsApplied: new Set(),
  };
  const spawner = {
    groups,
    add(group) { groups.set(group.id, group); return group; },
    remove(id) { groups.delete(id); },
  };
  return {
    world,
    spawner,
    api: {
      world,
      spawner,
      vendors: { hasKind: () => true },
      log() {},
    },
  };
}

function itemFixture(world = new World(), findStandingZ = () => 17) {
  const { spawner } = fixture();
  spawner.spawn = (kind, { x, y, z, map }) => world.createMobile({ kind, x, y, z, map, hp: 100 });
  const api = { world, spawner, itemTypes: { resolve: resolveItemType }, statusEffects };
  const registry = new Map(XML_OBJECT_BUILDERS.map(build => {
    const obj = build(api);
    return [obj.name, obj];
  }));
  api.itemScripts = { get: key => registry.get(key) ?? (key === 'farmable-plant' && buildFarmablePlant(api)) };
  api.game = createScriptGameApi({ world, query: { findStandingZ } });
  return api;
}

function roundTrip(api) {
  const world = new World();
  restoreWorld(world, JSON.parse(JSON.stringify(snapshotWorld(api.world))));
  return itemFixture(world);
}

function playerAt(world, item) {
  const mob = world.createMobile({ name: 'Gatherer', x: item.x, y: item.y, z: item.z, map: item.map });
  mob.client = { mobile: mob, sendSystemMessage: vi.fn() };
  const pack = createItem(world, { itemId: 0x0E75, parent: mob.serial, layer: 21, gumpId: 0x3C });
  return { mob, pack };
}

afterEach(() => vi.restoreAllMocks());

describe('XmlSpawner object groups', () => {
  it('keeps elapsed time and pending slots over a restart, including pickup between refreshes', () => {
    const opts = { fileFilter: 'tribalberry' };
    const source = itemFixture();
    applyXmlSpawners(source, opts);
    const [a, b] = source.world.items.values();
    const { pack } = playerAt(source.world, a);
    setItemParent(source.world, a, pack.serial);
    const now = Date.now();
    tickXmlItems(source, now);
    const pending = [...source.world._xmlItemGroups.values()][0].slots[0].readyAt;
    setItemParent(source.world, b, pack.serial);
    const dir = mkdtempSync(join(tmpdir(), 'nodeuo-xml-deadline-'));
    const restored = itemFixture();
    try {
      saveWorldSync(source.world, dir);
      expect(loadWorldSync(restored.world, dir)).toBe(true);
    } finally { rmSync(dir, { recursive: true, force: true }); }
    expect(applyXmlSpawners(restored, opts).items).toBe(0);
    const slots = [...restored.world._xmlItemGroups.values()][0].slots;
    expect(slots[0].readyAt).toBe(pending);
    expect(tickXmlItems(restored, now + 299_999)).toBe(0);
    expect(tickXmlItems(restored, now + 900_000)).toBe(2);
    expect(tickXmlItems(restored, now + 900_001)).toBe(0);
    expect(restored.world.items.get(a.serial).parent).toBe(pack.serial);
    expect(restored.world.items.get(b.serial).parent).toBe(pack.serial);
  });

  it('grows a capped rose, requires a backpack and never persists a temporary strength bonus', () => {
    const api = itemFixture();
    const { world } = api;
    expect(applyXmlSpawners(api, { fileFilter: 'spawnerrose' }).items).toBe(1);
    const [rose] = world.items.values();
    const { mob, pack } = playerAt(world, rose);
    const use = () => api.itemScripts.get(rose.script).onUse(world, rose, mob);
    use();
    expect(world.items.size).toBe(2);
    rose.bloom.nextAt = Date.now() - 3 * 86_400_000;
    setItemParent(world, pack, null);
    use();
    expect(rose.bloom.petals).toBe(10);
    setItemParent(world, pack, mob.serial);
    pack.layer = 21;
    use();
    expect(rose.bloom.petals).toBe(0);
    const petals = [...world.items.values()].find(i => i.script === 'trinsic-petal');
    const before = mob.str;
    for (let i = 0; i < 2; i++) api.itemScripts.get(petals.script).onUse(world, petals, mob);
    expect(petals.amount).toBe(9);
    expect(mob.str).toBe(before + 5);
    const rebooted = roundTrip(api);
    expect(rebooted.world.mobiles.get(mob.serial).str).toBe(before);
    expect(rebooted.world.items.get(rose.serial).bloom).toEqual(rose.bloom);
    statusEffects.tickAll(world, Date.now() + 300_001);
    expect(mob.str).toBe(before);
  });

  it('limits prismatic amber to one and only consumes a field on actual contact', () => {
    const api = itemFixture();
    const { world } = api;
    applyXmlSpawners(api, { facets: [0], fileFilter: 'spawner' });
    const objects = [...world.items.values()];
    const crystal = objects.find(i => i.script === 'prismatic-crystal');
    const field = objects.find(i => i.script === 'crystal-field-tele');
    const { mob } = playerAt(world, crystal);
    const prism = api.itemScripts.get(crystal.script);
    mob.map = 1;
    prism.onUse(world, crystal, mob);
    expect(world.items.has(crystal.serial)).toBe(true);
    mob.map = 0;
    prism.onUse(world, crystal, mob);
    expect(world.items.has(crystal.serial)).toBe(false);
    const amber = [...world.items.values()].find(it => it.script === 'prismatic-amber');
    const another = createItem(world, { itemId: 0x2DA, x: crystal.x, y: crystal.y, z: crystal.z, map: crystal.map });
    prism.onUse(world, another, mob);
    expect(world.items.has(another.serial)).toBe(true);
    setItemParent(world, amber, mob.serial);
    mob.client.heldItem = amber;
    api.itemScripts.get(amber.script).onTick(world, amber);
    expect(world.items.has(amber.serial)).toBe(true);
    mob.client.heldItem = null;
    setItemParent(world, amber, null);
    api.itemScripts.get(amber.script).onTick(world, amber);
    expect(world.items.has(amber.serial)).toBe(false);
    const trigger = api.itemScripts.get(field.script);
    trigger.onWalkOn(world, field, mob);
    expect(world.items.has(field.serial)).toBe(true);
    api.game.mobile.move(mob, { x: field.x, y: field.y, z: field.z, map: field.map });
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    trigger.onWalkOn(world, field, mob);
    expect(world.items.has(field.serial)).toBe(false);
    expect(mob).toMatchObject({ map: 0, x: 6523, y: 71, z: -10 });
  });

  it('offers Last Words from the journal, hands it only to Verity and receives one filled bag', () => {
    const api = itemFixture();
    const commands = new Map(), world = api.world;
    const templates = new Map(JSON.parse(readFileSync(
      new URL('../../scripts/src/data/config/items.json', import.meta.url), 'utf8',
    )).map(t => [t.definitionId, t]));
    Object.assign(api, { quests, mlQuests, templates, commands: {
      register: cmd => commands.set(cmd.name, cmd), unregister: key => commands.delete(key),
    } });
    const dispose = registerNpcQuests(api);
    const close = registerJournal(api);
    try {
      applyXmlSpawners(api, { facets: [1], fileFilter: 'spawner' });
      const book = [...world.items.values()].find(i => i.script === 'denthes-journal');
      const { mob, pack } = playerAt(world, book);
      setItemParent(world, book, pack.serial);
      const read = () => api.itemScripts.get(book.script).onUse(world, book, mob);
      read();
      expect(mob.mlQuests[0]).toMatchObject({ id: 'last-words', completed: false });
      read();
      expect(world.items.has(book.serial)).toBe(true);
      const verity = api.spawner.spawn('verity', { x: 1416, y: 1604, z: 0, map: 1 });
      verity.kind = 'verity';
      api.game.mobile.move(mob, { x: 1416, y: 1604, z: 0, map: 1 });
      read();
      expect(world.items.has(book.serial)).toBe(false);
      expect(mob.mlQuests[0].completed).toBe(true);
      const turn = () => commands.get('mlquest').run({ sender: mob, state: mob.client, args: ['turn', 'last-words'] });
      turn();
      turn();
      const bags = [...world.items.values()].filter(i => i.definitionId === 'LargeTreasureBag');
      expect(bags).toHaveLength(1);
      expect([...world.items.values()].filter(i => i.parent === bags[0].serial)).toHaveLength(4);
    } finally { close(); dispose(); mlQuests.clearAll(); }
  });

  it('rolls weeds once on use and retries if the creature factory is unavailable', () => {
    const api = itemFixture();
    expect(applyXmlSpawners(api, { fileFilter: 'in the weeds' }).items).toBe(10);
    const { world } = api;
    const [weed, second, third] = world.items.values();
    const { mob } = playerAt(world, weed);
    const script = api.itemScripts.get(weed.script);
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const spawn = vi.spyOn(api.spawner, 'spawn').mockReturnValueOnce(null);
    script.onUse(world, weed, mob);
    expect(world.items.has(weed.serial)).toBe(true);
    script.onUse(world, weed, mob);
    script.onUse(world, weed, mob);
    expect(spawn).toHaveBeenCalledTimes(2);
    expect(world.mobiles.size).toBe(2);
    api.game.mobile.move(mob, { x: second.x, y: second.y, z: second.z, map: second.map });
    Math.random.mockReturnValueOnce(5.5 / 18);
    script.onUse(world, second, mob);
    expect([...world.items.values()].some(i => i.definitionId === 'FNPitchfork')).toBe(true);
    third.weedsExpireAt = Date.now() - 1;
    script.onTick(world, third);
    expect(world.items.has(third.serial)).toBe(false);
  });

  it('wakes a Kotl statue on movement and preserves the occupied slot until its guardian dies', () => {
    const opts = { fileFilter: 'treasuresofkotl4' };
    const api = itemFixture();
    expect(applyXmlSpawners(api, opts).items).toBe(4);
    const { world } = api;
    const [statue] = world.items.values();
    const { mob } = playerAt(world, statue);
    const script = api.itemScripts.get(statue.script);
    vi.spyOn(Math, 'random').mockReturnValueOnce(0.9).mockReturnValue(0);
    script.onTick(world, statue);
    script.onTick(world, statue);
    expect(world.mobiles.size).toBe(1);
    mob.x++;
    script.onTick(world, statue);
    const guard = [...world.mobiles.values()].find(m => m.serial !== mob.serial);
    expect(guard?.combatTarget).toBe(mob.serial);
    expect(world.items.has(statue.serial)).toBe(false);
    const restored = roundTrip(api);
    expect(applyXmlSpawners(restored, opts).items).toBe(0);
    const now = Date.now();
    expect(tickXmlItems(restored, now)).toBe(0);
    restored.world.mobiles.get(guard.serial).hp = 0;
    expect(tickXmlItems(restored, now)).toBe(0);
    expect(tickXmlItems(restored, now + 121_000)).toBe(1);
  });
  it('restores marked items, replaces only picked slots on a delay, and keeps player property on wipe', () => {
    const opts = { facets: [2], fileFilter: 'tribalberry' };
    const source = itemFixture();
    expect(applyXmlSpawners(source, opts)).toMatchObject({ itemGroups: 1, items: 7 });
    const world = new World();
    restoreWorld(world, JSON.parse(JSON.stringify(snapshotWorld(source.world))));
    const api = itemFixture(world);
    expect(applyXmlSpawners(api, opts)).toMatchObject({ itemGroups: 1, items: 0 });
    expect(applyXmlSpawners(api, opts)).toMatchObject({ itemGroups: 0, items: 0 });
    const [berry, second] = world.items.values();
    expect(berry).toMatchObject({ definitionId: 'TribalBerry', hue: 6, z: 17 });
    const player = world.createMobile({ name: 'Gatherer' });
    const pack = createItem(world, { itemId: 0x0E75, parent: player.serial, layer: 21, gumpId: 0x3C });
    setItemParent(world, berry, pack.serial);
    const now = Date.now();
    expect(tickXmlItems(api, now)).toBe(0);
    expect(tickXmlItems(api, now + 299_999)).toBe(0);
    expect(tickXmlItems(api, now + 600_001)).toBe(1);
    expect(berry._xmlSpawnerEntry).toBeUndefined();
    expect(deleteXmlSpawners(api, { facets: [1] }).removed).toBe(0);
    expect(world.items.size).toBe(9);
    setItemParent(world, second, pack.serial);
    expect(deleteXmlSpawners(api, opts).removed).toBe(1);
    expect(tickXmlItems(api, now + 2_000_000)).toBe(0);
    expect(new Set(world.items.keys())).toEqual(new Set([pack.serial, berry.serial, second.serial]));
  });

  it('opens the two actual shrine texts and places the Underworld key at its accessible centre', () => {
    const api = itemFixture();
    const books = new Map(), readable = new Map();
    const opts = { facets: [5], fileFilter: 'shrine' };
    expect(applyXmlSpawners(api, opts).items).toBe(0);
    api.catalog = { items: { registerItem: b => books.set(b.tagId, b), getItemByTag: tag => books.get(tag) } };
    registerBooks(api);
    expect(applyXmlSpawners(api, opts).items).toBe(2);
    api.books = { register: (id, b) => readable.set(id, b), open: (_, id) => readable.has(id) };
    const script = buildReadableBookScript(api);
    for (const book of api.world.items.values()) {
      expect(book).toMatchObject({ script: 'readable-book', hue: 2210 });
      script.onUse(api.world, book, { client: {} });
      expect(readable.get(book.serial)).toMatchObject({ writable: false, title: book.title });
      expect(readable.get(book.serial).pages.flat().join(' ')).toBe(books.get(book.tagId).pages.flat().join(' '));
    }
    expect(applyXmlSpawners(api, { fileFilter: 'magickey' })).toMatchObject({ items: 1, dropped: 0 });
    expect([...api.world.items.values()].find(i => i.definitionId === 'MagicKey')).toMatchObject({
      script:'puzzle-room-source', movable:false, x:1109, y:1150, map:5,
    });
  });

  it('respects impassable terrain, regrows flax and yields usable fibres only on successful harvest', () => {
    const opts = { facets: [1], fileFilter: 'farmableflax' };
    let blocked = true;
    const api = itemFixture(new World(), () => blocked ? null : 0);
    expect(applyXmlSpawners(api, opts)).toMatchObject({ itemGroups: 1, items: 0 });
    const now = Date.now() + 31_000;
    blocked = false;
    expect(tickXmlItems(api, now)).toBe(50);
    const world = api.world;
    const [plant] = world.items.values();
    expect(plant).toMatchObject({ script: 'farmable-plant', movable: false, farm: { kind: 'flax' } });
    const farm = buildFarmablePlant(api);
    plant.farm.plantedAt = Date.now() - 241_000;
    farm.onTick(world, plant);
    const player = world.createMobile({ name: 'Weaver', x: plant.x, y: plant.y, map: plant.map });
    farm.onUse(world, plant, player);
    expect(plant.farm.mature).toBe(true);
    const pack = createItem(world, { itemId: 0x0E75, parent: player.serial, layer: 21, gumpId: 0x3C });
    player.map = 0;
    farm.onUse(world, plant, player);
    expect(plant.farm.mature).toBe(true);
    player.map = 1;
    farm.onUse(world, plant, player);
    expect([...world.items.values()].find(i => i.parent === pack.serial)).toMatchObject({ itemId: 0x1A9C });
    expect(plant).toMatchObject({ farm: { mature: false }, itemId: 0x1A99, artId: 0x1A99 });
  });
});

describe('CreateWorld XmlSpawner restoration', () => {
  it('re-registers persisted vendor groups after runtime registry restart', () => {
    const f = fixture();
    const options = { facets: [1], fileFilter: 'vendors' };
    const first = applyXmlSpawners(f.api, options);
    expect(first.added).toBeGreaterThan(0);
    expect(f.spawner.groups.size).toBe(first.added);
    const persistedMarkers = f.world._xmlSpawnersApplied.size;

    // Persistence restores the marker Set, but Spawner.groups is not saved.
    f.spawner.groups.clear();
    const restored = applyXmlSpawners(f.api, options);
    expect(restored.added).toBe(first.added);
    expect(f.spawner.groups.size).toBe(first.added);
    expect(f.world._xmlSpawnersApplied.size).toBe(persistedMarkers);
  });
});

