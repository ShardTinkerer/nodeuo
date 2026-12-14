import { afterEach, describe, expect, it, vi } from 'vitest';
import { World } from '../src/world/world.js';
import { snapshotWorld, restoreWorld } from '../src/world/persistence.js';
import { createItem } from '../src/world/items.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import * as gardens from '../src/systems/housing/magincia-plants.js';
import { stable } from '../src/systems/pets/pet-stable.js';
import { gumps } from '../src/net/handlers.js';
import registerGarden from '../../scripts/src/commands/housing/garden.js';
import registerRelics from '../../scripts/src/commands/quest/relics.js';
import registerPet from '../../scripts/src/commands/economy/pet.js';

const NOW = 1735210000000;
const HOUR = 3600000;
const vesper = { x: 2895, y: 676, map: 1, z: 0 };
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function fixture() {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  const world = new World();
  const make = name => {
    const actor = world.createMobile({ ...vesper, name });
    Object.assign(actor, { accountName: 'one', isPlayer: true });
    createItem(world, { itemId: 0x0E75, parent: actor.serial, layer: 21, gumpId: 0x3C });
    return actor;
  };
  const actor = make('Sable');
  const heir = make('Bronze');
  const commands = new Map();
  const state = {
    account: { characters: [{ mobileSerial: actor.serial }, { mobileSerial: heir.serial }] },
    mobile: actor, ctx: {}, send: vi.fn(), sendSystemMessage: vi.fn(),
  };
  actor.client = state;
  const api = {
    world, game: createScriptGameApi({ world }), systems: { maginciaPlants: gardens },
    commands: { register: c => commands.set(c.name, c), unregister: c => commands.delete(c) },
    gumps: { send: (session, spec, callback) => {
      gumps.send(session, spec);
      state.reply = id => callback({ buttonId: id });
    } },
    ai: { attach: vi.fn() }, protocol: {},
  };
  registerGarden(api);
  registerRelics(api);
  registerPet(api);
  const run = message => {
    const [cmd, ...args] = message.split(' ');
    commands.get(cmd).run({ sender: actor, state, args }, args);
  };
  const plot = () => gardens.patchAt(actor.x, actor.y, actor.map, world);
  return { world, api, actor, heir, state, run, plot };
}

function copy(source) {
  const restored = new World();
  restoreWorld(restored, JSON.parse(JSON.stringify(snapshotWorld(source))));
  return restored;
}

describe('coastal legacy, agriculture and husbandry', () => {
  it('only plants defined crops, crosses neighbouring plots and grows across real elapsed time and saves', () => {
    const { world, actor, run, plot } = fixture();
    run('garden status');
    expect(gardens.listPatches(world)).toHaveLength(0);
    run('garden rent');
    for (const invalid of ['gold', '__proto__', 'constructor', 'heritage', 'unknown']) run('garden seed ' + invalid);
    expect(plot()._plant).toBeNull();
    run('garden seed wheat');
    const first = plot();
    actor.x++;
    run('garden rent');
    run('garden seed pumpkin');
    vi.setSystemTime(NOW + 6 * HOUR);
    run('garden cross west');
    expect(plot()._pollen).toBe('wheat');
    const restored = copy(world);
    const second = gardens.patchAt(actor.x, actor.y, actor.map, restored);
    gardens.tick(NOW + 12 * HOUR, restored);
    expect(second).toMatchObject({ _stage: 2, _water: 0.5 });
    expect(gardens.harvestPatch(second, actor, NOW + 12 * HOUR, () => false)).toBeNull();
    expect(second._stage).toBe(2);
    expect(gardens.harvestPatch(second, actor, NOW + 12 * HOUR).count).toBeGreaterThanOrEqual(3);
    expect(gardens.harvestPatch(second, actor, NOW + 12 * HOUR)).toBeNull();
    gardens.tick(NOW + 25 * HOUR, world);
    expect(first._stage).toBe(3);
    expect(gardens.waterPatch(first, actor, NOW + 25 * HOUR)).toBe(false);
    gardens.tick(NOW + 8 * 24 * HOUR, world);
    expect(gardens.listPatches(world)).toHaveLength(0);
  });

  it('lets the grower donate instead of harvesting, only in one local market for two hours', () => {
    const { world, actor, run, plot } = fixture();
    world._vesper = { version: 1, supply: 60 };
    run('garden rent');
    run('garden seed carrot');
    vi.setSystemTime(NOW + 12 * HOUR);
    run('garden supply');
    expect(plot()._plant).toBeNull();
    expect(world._vesper.supply).toBe(70);
    expect(gardens.regionalMarket(copy(world), actor)).toMatchObject({ donor: actor.name, crop: 'carrots' });
    expect(gardens.regionalMarket(world, { ...vesper, map: 0 })).toBeNull();
    expect(gardens.regionalMarket(world, { ...vesper, x: 3713, y: 2113 })).toBeNull();
    vi.setSystemTime(NOW + 14 * HOUR);
    expect(gardens.regionalMarket(world, actor)).toBeNull();
  });

  it('respects capacity, consumes the field and real feed once and preserves the pedigree in the stable', () => {
    const { world, api, actor, run, plot } = fixture();
    run('garden rent');
    run('garden seed carrot');
    vi.setSystemTime(NOW + 12 * HOUR);
    const parents = [1, 2].map(n => {
      const pet = world.createMobile({ ...vesper, name: 'Horse ' + n, body: 0xC8, kind: 'horse', hue: n });
      Object.assign(pet, { controlMaster: actor.serial, controlled: true, hunger: 20 });
      world._pets.add(pet.serial);
      return pet;
    });
    actor.followers = 2;
    actor.followersMax = 2;
    run('garden breed horse');
    expect(plot()._stage).toBe(2);
    actor.followersMax = 5;
    run('garden breed horse');
    run('garden breed horse');
    expect(actor.followers).toBe(3);
    expect(plot()._plant).toBeNull();
    const child = [...world.mobiles.values()].find(m => m.lineage);
    expect(child.lineage.parents.map(p => p.name)).toEqual(parents.map(p => p.name));
    expect([1, 2]).toContain(child.hue);
    expect(copy(world).mobiles.get(child.serial).lineage).toEqual(child.lineage);
    parents[0].hunger = 3;
    run('pet feed');
    expect(parents[0].hunger).toBe(3);
    const food = api.game.mobile.giveItem(actor, { itemId: 0x0C78, amount: 1 });
    run('pet feed');
    expect(parents[0].hunger).toBe(20);
    expect(world.items.has(food.serial)).toBe(false);
    expect(stable.deposit(null, actor, child).ok).toBe(true);
    const entry = stable.withdraw(null, actor, 0).snapshot;
    expect(entry.lineage).toEqual(child.lineage);
    expect(entry.nextBreedingAt).toBeGreaterThan(Date.now());
  });

  it('validates standing position, character ownership and one-time legacy for an offline heir', () => {
    const { world, api, actor, heir, state, run } = fixture();
    const sites = [[2876, 657, 11], [640, 817, 10], [3713, 2113, 12]];
    for (const [x, y, answer] of sites) {
      Object.assign(actor, { x, y });
      run('relics');
      actor.map = 0;
      state.reply(answer);
      actor.map = 1;
      run('relics');
      state.reply(answer);
    }
    expect(actor.coastalLegacy.found).toEqual([0, 1, 2]);
    state.reply(2);
    const submit = state.reply;
    heir.accountName = 'another';
    submit(101);
    expect(actor.coastalLegacy.bound).toBeUndefined();
    heir.accountName = 'one';
    submit(101);
    submit(101);
    expect(actor.coastalLegacy.heritage).toBe(true);
    expect(heir.coastalLegacy.heritage).toBe(true);
    const books = [...api.game.inventory.packItems(heir)].filter(item => item.script === 'readable-book');
    expect(books).toHaveLength(1);
    expect(books[0]).toMatchObject({ readOnly: true, title: 'The Amber Register', boundAccount: 'one' });
    expect(books[0].pages).toHaveLength(5);
    run('garden rent');
    run('garden seed heritage');
    expect(gardens.patchAt(actor.x, actor.y, actor.map, world)._plant).toBe('heritage');
    const restored = copy(world);
    expect(restored.mobiles.get(actor.serial).coastalLegacy.bound.serial).toBe(books[0].serial);
    expect(restored.items.get(books[0].serial).pages[0]).toContain('Bronze');
  });
});
