import { afterEach, describe, expect, it, vi } from 'vitest';
import { World } from '../src/world/world.js';
import { restoreWorld, snapshotWorld } from '../src/world/persistence.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import { gumps } from '../src/net/handlers.js';
import { CommandRegistry } from '../src/net/commands.js';
import { CityLoyaltyRegistry } from '../src/systems/city-loyalty.js';
import * as maginciaPlants from '../src/systems/housing/magincia-plants.js';
import * as items from '../src/world/items.js';
import { resolveItemType } from '../src/world/item-types.js';
import registerMentor from '../../scripts/src/commands/system/mentor.js';
import registerCouncil from '../../scripts/src/commands/system/council.js';
import registerVendor from '../../scripts/src/npcs/vendors/vendor.js';
import { ballot, closesAt, pledge, readTown } from '../../scripts/src/commands/system/_council.js';
import { portNews } from '../../scripts/src/commands/system/_port-news.js';

const start = Date.UTC(2026, 11, 14, 9);
const pos = { x: 2895, y: 676, z: 0, map: 1 };
const dispose = [];
afterEach(() => {
  for (const fn of dispose.splice(0)) fn();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function shop() {
  vi.useFakeTimers();
  vi.setSystemTime(start);
  const world = new World();
  const actor = world.createMobile({ ...pos, name: 'PrivateName' });
  actor.isPlayer = true;
  actor.accountName = 'SecretAccount';
  const state = {
    mobile: actor, accountName: actor.accountName, ctx: { world },
    sendSystemMessage: vi.fn(), send: vi.fn(),
  };
  actor.client = state;
  const pack = items.createItem(world, { itemId: 0x0E75, parent: actor.serial, layer: 21, gumpId: 0x3C });
  const put = data => items.createItem(world, { parent: pack.serial, ...data });
  const npc = world.createMobile({ ...pos, name: 'Market' });
  npc.vendorKind = 'mage';
  const dialogs = [];
  let vendor, behavior, restock;
  const api = {
    world, items, game: createScriptGameApi({ world }), events: world.events,
    systems: { maginciaPlants }, cityLoyalty: new CityLoyaltyRegistry(world),
    dayNight: { hourOfDay: () => 12 }, commands: new CommandRegistry(),
    lifecycle: {
      event: (bus, name, fn) => dispose.push(bus.on(name, fn)),
      setInterval: (fn, delay) => { if (delay === 600000) restock = fn; return setInterval(fn, delay); },
    },
    gumps: { send: (session, spec) => { gumps.send(session, spec); dialogs.push(spec); } },
    itemTypes: { resolve: resolveItemType },
    vendors: { register: binding => { vendor = binding; }, get: () => vendor },
    protocol: { mobileIncoming: () => [], containerContentUpdate: () => [], removeEntity: () => [] },
    ai: { registerBehavior(b) { behavior = b; }, unregisterBehavior() {}, attach() {} },
  };
  dispose.push(registerMentor(api), registerCouncil(api), registerVendor(api));
  const memory = behavior.initState();
  const speech = [];
  const tick = now => behavior.tick({
    now, world, broadcastSpeech: (_, text) => speech.push(text), broadcastMove: () => {},
  }, npc, memory);
  return { api, world, actor, state, npc, put, vendor, tick, speech, dialogs, restock };
}

describe('Seven Ports public news', () => {
  it('credits real purchases once and distinguishes private voting reminders from vendor chatter', () => {
    const { api, actor, state, put, vendor, tick, speech, world } = shop();
    pledge(api, actor, 'Vesper', start);
    const pearl = vendor.listStock().find(entry => entry.itemId === 0x0F7A);
    const picks = [{ serial: pearl.serial, amount: Math.ceil(100 / pearl.price) }];
    vendor.onBuy(state, picks);
    expect(api.cityLoyalty.pointsOf(actor.accountName, 'Vesper')).toBe(0);
    put({ itemId: 0x0EED, amount: 1000 });
    vendor.onBuy(state, picks);
    vendor.onBuy(state, picks);
    expect(api.cityLoyalty.pointsOf('secretaccount', 'Vesper')).toBe(50);
    expect(readTown(world, 'Vesper').works).toEqual([1, 0, 0]);
    tick(start);
    expect(state.sendSystemMessage).toHaveBeenCalledWith(expect.stringContaining('awaits your vote'));
    expect(speech[0]).toContain('Vesper');
    expect(speech[0]).not.toMatch(/PrivateName|SecretAccount|your vote/);
  });

  it('combines farm and mandate multipliers and reports only active public routes over classic gumps', () => {
    const { api, world, actor, npc, vendor, state, restock, dialogs, tick } = shop();
    pledge(api, actor, 'Vesper', start);
    world.events.emit('craft:completed', { player: actor, result: { ok: true } });
    ballot(api, actor, 'Vesper', readTown(world, 'Vesper').term, 0, start);
    const next = closesAt(start);
    vi.setSystemTime(next);
    world._farming = { version: 1, plots: {}, markets: { Vesper: { donor: 'SecretDonor', until: next + 3600000 } } };
    world._commissions = { version: 1, orders: [null, 'secret-guild'].map(guild => ({
      guild, title: 'SecretContract', expires: next + 40000, points: [pos],
    })) };
    world._vesper = { phase: 'search', deadline: next + 60000, supply: 50 };
    const pearl = vendor.listStock().find(row => row.itemId === 0x0F7A);
    Object.assign(pearl, { currentStock: 0, maxStock: 100, amount: 0 });
    restock();
    expect(pearl.currentStock).toBe(83);
    npc._heardSpeech = [{ speaker: actor, text: 'news' }, { speaker: actor, text: 'news' }];
    tick(next);
    expect(dialogs).toHaveLength(1);
    expect(dialogs[0].gumpId).toBe(0x4B494E53);
    expect(state.send.mock.calls.some(([packet]) => packet[0] === 0xb0)).toBe(true);
    const news = dialogs[0].texts.join(' ');
    expect(news).toContain('Reagent duty 15%');
    expect(news).toContain('Free port');
    expect(news).toContain('65% larger shipments');
    expect(news).toContain('routes from Vesper | 1');
    expect(news).not.toMatch(/PrivateName|Secret|secret-guild/);
    api.commands.dispatch('council', { state, sender: actor, world });
    expect(dialogs[1].texts.join(' ')).toContain('Restocking +65%');
    expect(portNews(api, 'Yew', next)).toEqual([]);
    expect(portNews(api, 'Vesper', next + 3600001).join(' ')).not.toMatch(/growers|routes|duty/);
  });

  it('restores council points, citizenship and the same week after cold start or in-place reload', () => {
    const { api, actor, world } = shop();
    world.mutationJournal = { markMetaDirty: vi.fn() };
    pledge(api, actor, 'Vesper', start);
    world.events.emit('craft:completed', { player: actor, result: { ok: true } });
    api.cityLoyalty.award('SecretAccount', 'Vesper', 1950);
    expect(api.cityLoyalty.declareCitizen('SECRETACCOUNT', 'Vesper')).toBe(true);
    expect(world.mutationJournal.markMetaDirty).toHaveBeenCalled();
    const snapshot = JSON.parse(JSON.stringify(snapshotWorld(world)));
    const copy = new World();
    restoreWorld(copy, snapshot);
    const registry = new CityLoyaltyRegistry(copy);
    expect(registry.status('SecretAccount', 'Vesper')).toMatchObject({ citizen: true, points: 2000 });
    expect(readTown(copy, 'Vesper').works[1]).toBe(1);
    registry.renounce('secretaccount', 'Vesper');
    restoreWorld(copy, snapshot);
    expect(registry.status('SecretAccount', 'Vesper').citizen).toBe(true);
    restoreWorld(copy, { ...snapshot, worldMeta: {} });
    expect(registry.pointsOf('secretaccount', 'Vesper')).toBe(0);
  });
});
