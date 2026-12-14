import { afterEach, describe, expect, it, vi } from 'vitest';
import { World } from '../src/world/world.js';
import { snapshotWorld, restoreWorld } from '../src/world/persistence.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import { gumps } from '../src/net/handlers.js';
import * as items from '../src/world/items.js';
import * as crafting from '../src/systems/crafting/index.js';
import registerWatch from '../../scripts/src/commands/system/vesper.js';
import {
  BEACON, SITES, PRISM_RECIPE, contribute, keepWatch, signalOrder, passTime,
  quoteImports, harbourGreeting, PHASE,
} from '../../scripts/src/commands/system/_vesper.js';
import registerTinkering from '../../scripts/src/crafting/tinkering.js';
import { buildItemStore } from '../../scripts/src/commands/crafting/craft.js';

const NOW = 1700000000000;
const dispose = [];
afterEach(() => {
  for (const fn of dispose.splice(0)) fn();
  vi.restoreAllMocks();
});

function setup() {
  const world = new World();
  const api = { world, items, game: createScriptGameApi({ world }) };
  const make = name => {
    const actor = world.createMobile({ ...BEACON, map: 1, name });
    actor.hp = 100;
    actor.isPlayer = true;
    actor.skills = { 38: 100 };
    items.createItem(world, { itemId: 0x0E75, parent: actor.serial, layer: 21, gumpId: 0x3C });
    return actor;
  };
  return { world, api, actor: make('Sable'), artisan: make('Rune'), watch: keepWatch(world) };
}

function doAt(api, actor, point, action, now = NOW) {
  actor.x = point.x ?? actor.x;
  actor.y = point.y ?? actor.y;
  actor.map = point.map ?? actor.map;
  return contribute(api, actor, action, api.world._vesper.revision, now);
}

function roundTrip(world) {
  const copy = new World();
  restoreWorld(copy, JSON.parse(JSON.stringify(snapshotWorld(world))));
  return { world: copy, items, game: createScriptGameApi({ world: copy }) };
}

describe('Vesper public campaign', () => {
  it('crafts a tradable prism, resumes a shared watch and settles each avatar exactly once', () => {
    const { world, api, actor, artisan, watch } = setup();
    dispose.push(registerTinkering({ systems: { crafting } }));
    const pack = api.game.inventory.findBackpack(artisan);
    items.createItem(world, { itemId: 0x1BF2, parent: pack.serial, amount: 2 });
    items.createItem(world, { itemId: 0x0F7A, parent: pack.serial, amount: 1 });
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const result = crafting.craft({
      world, crafter: artisan, recipeId: PRISM_RECIPE, itemStore: buildItemStore(api),
    });
    expect(result.ok, result.reason).toBe(true);
    expect(result.item).toMatchObject({
      name: 'Vesper beacon prism', craftRecipeId: PRISM_RECIPE, crafterSerial: artisan.serial, craftByName: 'Rune',
    });
    api.game.item.setParent(result.item, api.game.inventory.findBackpack(actor).serial);
    doAt(api, actor, BEACON, 'start');
    doAt(api, actor, SITES[0], 'visit');
    doAt(api, actor, SITES[1], 'visit');
    expect(watch.phase).toBe('forge');
    const resumed = roundTrip(world);
    const helper = resumed.world.mobiles.get(actor.serial);
    const artisanAgain = resumed.world.mobiles.get(artisan.serial);
    const live = resumed.world._vesper;
    expect(doAt(resumed, helper, BEACON, 'deliver')).toContain('splits');
    expect(resumed.world.items.has(result.item.serial)).toBe(false);
    expect(live.maker).toBe('Rune');
    const order = signalOrder(live.season);
    doAt(resumed, helper, BEACON, 'signal' + order[2]);
    expect(live.signal).toBe(0);
    for (const signal of order) doAt(resumed, helper, BEACON, 'signal' + signal);
    expect(live.phase).toBe('restored');
    expect(live.history[0]).toMatchObject({ people: ['Sable', 'Rune'], maker: 'Rune', outcome: 'restored' });
    expect(artisanAgain.vesperRenown).toMatchObject({ marks: 1, vouchers: 1, role: 'artisan' });
    expect(helper.vesperRenown.marks).toBe(1);
    expect(doAt(resumed, helper, BEACON, 'claim')).toContain('backpack');
    doAt(resumed, helper, BEACON, 'claim');
    const roll = roundTrip(resumed.world);
    const winner = roll.world.mobiles.get(actor.serial);
    expect(winner.vesperRenown.vouchers).toBe(0);
    expect([...roll.game.inventory.packItems(winner)].filter(item => item.script === 'lantern')).toHaveLength(1);
    expect(harbourGreeting(roll.world._vesper, winner, winner, 12)).toContain('remembers');
  });

  it('rejects stale buttons, the wrong facet, dead actors, repeat searches, and lookalike items', () => {
    const { api, actor, artisan, watch } = setup();
    expect(doAt(api, actor, { map: 0 }, 'start')).toContain('Trammel');
    doAt(api, actor, { map: 1 }, 'start');
    actor.dead = true;
    expect(doAt(api, actor, SITES[0], 'visit')).toContain('living');
    actor.dead = false;
    const before = watch.revision;
    doAt(api, actor, SITES[0], 'visit');
    expect(doAt(api, actor, SITES[0], 'visit')).toContain('already');
    artisan.x = SITES[1].x;
    artisan.y = SITES[1].y;
    expect(contribute(api, artisan, 'visit', before, NOW)).toContain('changed');
    expect(watch.visits).toBe(1);
    doAt(api, actor, SITES[1], 'visit');
    api.game.mobile.giveItem(actor, { itemId: 0x1F19, name: 'Vesper beacon prism' });
    api.game.mobile.giveItem(artisan, { itemId: 0x1F19, craftRecipeId: PRISM_RECIPE });
    expect(doAt(api, actor, BEACON, 'deliver')).toContain('Bring');
    expect(watch.phase).toBe('forge');
    expect([...api.game.inventory.packItems(artisan)]).toHaveLength(1);
  });

  it('opens a different route on failure and keeps the failed watch in the roll', () => {
    const { api, actor, artisan, watch } = setup();
    doAt(api, actor, BEACON, 'start');
    doAt(api, actor, SITES[0], 'visit');
    const deadline = watch.deadline;
    expect(passTime(watch, deadline - 1)).toBe(false);
    expect(passTime(watch, deadline)).toBe(true);
    expect(watch).toMatchObject({ phase: 'blockade', supply: 30, visits: 0 });
    doAt(api, artisan, SITES[1], 'visit', deadline);
    doAt(api, artisan, BEACON, 'truce', deadline);
    expect(watch.phase).toBe('blockade');
    doAt(api, artisan, SITES[0], 'visit', deadline);
    doAt(api, artisan, BEACON, 'truce', deadline);
    expect(watch.phase).toBe('truce');
    expect(artisan.vesperRenown.marks).toBe(1);
    expect(actor.vesperRenown.marks).toBe(0);
    expect(watch.history.map(r => r.outcome)).toEqual(['truce', 'blockade']);
    expect(passTime(watch, watch.deadline)).toBe(true);
    expect(watch).toMatchObject({ phase: 'idle', deadline: 0, supply: 100 });
  });

  it('expires neglected blockades during downtime without compounding duties or affecting other facets', () => {
    const { api, actor, watch, world } = setup();
    doAt(api, actor, BEACON, 'start');
    const base = [{ itemId: 0x0F7A, price: 5 }, { itemId: 0x0E21, price: 5 }];
    expect(quoteImports(watch, actor, base).map(row => row.price)).toEqual([6, 5]);
    expect(quoteImports(watch, { ...BEACON, map: 0 }, base)).toBe(base);
    expect(base[0].price).toBe(5);
    const restored = roundTrip(world).world._vesper;
    passTime(restored, NOW + 24 * 3600000);
    expect(restored.history.map(r => r.outcome)).toEqual(['abandoned', 'blockade']);
    expect(quoteImports(restored, actor, base)).toBe(base);
    expect(watch.phase).toBe('search');
  });

  it('uses a classic 0xB0 gump and rejects switched or disconnected sessions', () => {
    const { api, actor, artisan, watch } = setup();
    let command, current;
    api.commands = { register: c => { command = c; }, unregister: vi.fn() };
    api.gumps = { send: (state, spec, callback) => { current = { spec, callback }; } };
    dispose.push(registerWatch(api));
    const state = { mobile: actor, ctx: {}, send: vi.fn(), sendSystemMessage: vi.fn() };
    actor.client = state;
    command.run({ state });
    expect(command.access).toBe('Player');
    expect(current.spec.gumpId).toBe(0x56455350);
    expect(current.spec.texts.slice(0, 2)).toEqual(['The Last Lighthouse of Vesper', PHASE.idle]);
    gumps.send(state, current.spec);
    expect(state.send.mock.calls[0][0][0]).toBe(0xB0);
    state.mobile = artisan;
    current.callback({ buttonId: 100 });
    state.mobile = actor;
    state._closed = true;
    current.callback({ buttonId: 100 });
    expect(watch.phase).toBe('idle');
    state._closed = false;
    current.callback({ buttonId: 100 });
    expect(current.spec.texts[1]).toBe(PHASE.search);
  });
});
