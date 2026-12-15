import { describe, it, expect, vi } from 'vitest';
import { World } from '../src/world/world.js';
import { flagCriminal } from '../src/notoriety.js';
import * as items from '../src/world/items.js';
import { restoreWorld, snapshotWorld } from '../src/world/persistence.js';
import { createLivingWorld } from '../src/systems/living-world.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import { resolveItemType } from '../src/world/item-types.js';
import { GuildRegistry } from '../src/guild.js';
import { HouseRegistry } from '../src/systems/housing/houses.js';
import { books } from '../src/net/handlers.js';
import { NetState } from '../src/net/net-state.js';
import { nearbyItems } from '../src/world/visibility.js';
import { queryTarget } from '../src/net/handlers/query-visibility.js';
import buildBook from '../../scripts/src/items/scripts/tools/readable-book.js';
import buildMarker from '../../scripts/src/items/scripts/world/civic-marker.js';
import { CommandRegistry } from '../src/net/commands.js';
import { inspectGumpLayout } from '../src/net/gump-security.js';
import registerVendor from '../../scripts/src/npcs/vendors/vendor.js';
import registerTown from '../../scripts/src/commands/system/living-world.js';
import registerCivic from '../../scripts/src/commands/system/civic-life.js';
import { portNews } from '../../scripts/src/commands/system/_port-news.js';
import { DISTRICTS, district } from '../src/systems/housing/magincia-plants.js';
import { findStandingZ, resolveStep } from '../src/world/movement.js';

const NOW = 1_800_000_000_000;
const MARKET = { x: 5782, y: 1132, map: 1, z: 0 };
const BRITAIN = { x: 1495, y: 1629, map: 1, z: 0 };
function player(world, p, name) {
  const m = world.createMobile({ ...p, name, str: 120 });
  m.isPlayer = true;
  m.accountName = name;
  m.client = { mobile: m, send: vi.fn(), sendSystemMessage: vi.fn() };
  const pack = items.createItem(world, { itemId: 0xe75, gumpId: 0x3c, layer: 21, parent: m.serial });
  const put = (itemId, amount = 1, extra = {}) => items.createItem(world, { itemId, amount, parent: pack.serial,
    map: p.map, z: 0, x: 48, y: 38, ...extra });
  return { m, pack, put };
}
function fixture(p = MARKET) {
  const world = new World();
  const { m, pack, put } = player(world, p, 'Mira');
  const npc = world.createMobile({ ...p, name: 'Eldrin' });
  npc.vendorKind = 'blacksmith';
  const dayNight = { hourOfDay: () => 12 };
  const houses = new HouseRegistry();
  houses.attachWorld(world);
  const life = createLivingWorld({ world, dayNight, houses, rng: () => 0 });
  const systems = { livingWorld: life, maginciaPlants: { district } };
  return { world, houses, m, pack, put, npc, dayNight, life, api: { world, systems, dayNight } };
}
function restore(world) {
  const copy = new World();
  restoreWorld(copy, JSON.parse(JSON.stringify(snapshotWorld(world))));
  return copy;
}

describe('trade districts and merchant routines', () => {
  it('previews stock and schedule together without persisting a market or NPC destination', () => {
    const { npc, life, world } = fixture();
    const before = life.inspect(npc.serial);
    expect(life.forecast(npc.serial, -5, 16)).toMatchObject({
      activity: 'Collecting supplies', stock: 0, restockPct: 0, pricePct: 30, hour: 16,
    });
    expect(life.forecast(npc.serial, 125, 16)).toMatchObject({
      activity: 'Afternoon delivery', stock: 100, restockPct: 125, pricePct: 0,
    });
    expect(life.forecast(npc.serial, 12, 23).activity).toBe('At home');
    expect(life.forecast(npc.serial, Number.NaN, 27)).toEqual(before);
    expect(life.forecast(-1, 25, 16)).toBeNull();
    expect(life.inspect(npc.serial)).toEqual(before);
    expect(npc._artisan).toBeUndefined();
    expect(world._livingWorld).toBeUndefined();
  });
  it('uses the game clock, persists the home, and preserves safety when a route is blocked', () => {
    const { npc, dayNight, world, life, api } = fixture();
    expect(life.inspect(npc.serial, NOW, 7).activity).toBe('Market');
    expect(life.inspect(npc.serial, NOW, 16).activity).toBe('Afternoon delivery');
    expect(npc._artisan).toBeUndefined();
    const first = life.routine(npc, NOW);
    npc.x += 3;
    expect(life.routine(npc, NOW).destination).toEqual(first.destination);
    dayNight.hourOfDay = () => 19;
    expect(life.inspect(npc.serial).activity).toBe('Supper');
    Object.assign(dayNight, { weatherKind: 1, weatherIntensity: 65 });
    expect(life.inspect(npc.serial).activity).toBe('Taking shelter');
    const copy = restore(world);
    expect(copy.mobiles.get(npc.serial)._artisan.home).toEqual(MARKET);
    let behavior;
    const ai = { registerBehavior: b => { behavior = b; }, unregisterBehavior() {}, attach() {},
      stepMobile: vi.fn(), findPath: vi.fn(() => null) };
    const stop = registerVendor({ ...api, ai, commands: new CommandRegistry(), vendors: { register() {} },
      items, itemTypes: { resolve: resolveItemType }, game: createScriptGameApi({ world }) });
    try {
      const state = behavior.initState();
      const context = { world, now: NOW, broadcastMove: vi.fn(), broadcastSpeech: vi.fn() };
      state.greetedAt.set(1, NOW);
      state.lastGreetAt = NOW;
      behavior.tick(context, npc, state);
      expect(ai.findPath).toHaveBeenCalledWith(npc, MARKET.x, MARKET.y, { maxNodes: 48, goalRadius: 1 });
      expect(ai.stepMobile).not.toHaveBeenCalled();
      expect(context.broadcastMove).not.toHaveBeenCalled();
      ai.findPath.mockReturnValue([6, 6]);
      ai.stepMobile.mockReturnValue(true);
      behavior.tick({ ...context, now: NOW + 6000 }, npc, state);
      expect(ai.stepMobile).toHaveBeenCalledWith(npc, 6);
      expect(context.broadcastMove).toHaveBeenCalledWith(npc);
    } finally { stop(); }
  });

  it('responds to real paid orders, not refusals or GM grants, preserving an earlier offer and base price', () => {
    const { api, m, world, put, npc, life } = fixture();
    let shop;
    const stop = registerVendor({ ...api, commands: new CommandRegistry(), vendors: { register: c => { shop = c; } },
      items, itemTypes: { resolve: resolveItemType }, ai: { registerBehavior() {}, attach() {}, unregisterBehavior() {} },
      protocol: { containerContentUpdate: () => [], removeEntity: () => [] }, game: createScriptGameApi({ world }) });
    try {
      const row = shop.listStock()[0];
      row.currentStock = row.maxStock = 100;
      const old = row.price;
      const picks = [{ serial: row.serial, amount: 15 }];
      shop.onBuy(m.client, picks);
      expect(life.inspect(npc.serial).stock).toBe(65);
      shop.onBuy({ ...m.client, account: { accessLevel: 'Admin' } }, picks);
      expect(life.inspect(npc.serial).stock).toBe(65);
      const gold = put(0x0eed, 40000);
      for (let k = 0; k < 3; k++) shop.onBuy(m.client, picks);
      expect(life.inspect(npc.serial).stock).toBe(20);
      expect(life.restock(npc)).toBe(.4);
      expect(shop.quoteStock(m)[0].price).toBeGreaterThan(old);
      const before = gold.amount;
      shop.onBuy(m.client, picks, new Map([[row.serial, old]]));
      expect(gold.amount).toBe(before - old * 15);
      expect(row.price).toBe(old);
    } finally { stop(); }
  });

  it('carries real material between districts exactly once, restores a shipment and never exports GM Land cargo', () => {
    const { life, m, npc, world, api } = fixture(BRITAIN);
    for (let k = 0; k < 3; k++) life.purchase(npc, m, 15, NOW);
    expect(portNews(api, 'Britain', NOW)).toContainEqual(expect.stringContaining('iron ingots'));
    life.tick(NOW);
    life.tick(NOW);
    const { shipments, markets } = life.overview(NOW);
    expect(shipments).toHaveLength(1);
    expect(markets.find(r => r.town === shipments[0].from && r.resource === 'iron ingots').stock).toBe(53);
    const copy = restore(world);
    const next = createLivingWorld({ world: copy });
    next.tick(NOW + 90_000);
    const settled = next.overview(NOW + 90_000);
    expect(settled.shipments).toHaveLength(0);
    expect(next.inspect(npc.serial).stock).toBe(35);
    next.tick(NOW + 90_000);
    expect(next.overview(NOW + 90_000)).toEqual(settled);
    const lab = fixture();
    for (let k = 0; k < 3; k++) lab.life.purchase(lab.npc, lab.m, 15, NOW);
    lab.life.tick(NOW);
    expect(lab.life.overview().shipments).toEqual([]);
  });

  it('keeps customer relations personal, persists them, and checks exact ownership, revision, layer and distance', () => {
    const { npc, m, world, life, put } = fixture();
    const other = player(world, MARKET, 'Moon');
    put(0x1bf2, 15, { definitionId: 'clockwork-puzzle' });
    put(0x1bf2, 15, { script: 'treasure-chest' });
    const stack = put(0x1bf2, 15, { definitionId: 'ingot-iron' });
    for (let k = 0; k < 4; k++) life.purchase(npc, m, 15, NOW);
    const offer = life.town(m).profile;
    expect(offer.stack).toBe(stack.serial);
    expect(life.deliver(other.m, offer)).toContain('no longer');
    m.x += 7;
    expect(life.deliver(m, offer)).toContain('Approach');
    m.x -= 7;
    m.nodeUOWorldLayer = 'hidden';
    expect(life.town(m).profile).toBeNull();
    expect(life.deliver(m, offer)).toContain('Approach');
    delete m.nodeUOWorldLayer;
    expect(life.deliver(m, offer)).toContain('Delivered');
    expect(life.deliver(m, offer)).toContain('changed');
    expect(stack.amount).toBe(10);
    expect(life.quote(npc, m, [{ price: 100 }])[0].price).toBeLessThan(life.quote(npc, other.m, [{price:100}])[0].price);
    expect(life.greeting(npc, other.m)).toBeNull();
    const copy = restore(world);
    const service = createLivingWorld({ world: copy });
    expect(service.greeting(copy.mobiles.get(npc.serial), copy.mobiles.get(m.serial))).toContain('delivery');
    world.events.emit('combat:damage', { attacker: other.m, victim: npc, amount: 10 });
    expect(life.greeting(npc, other.m)).toContain('attack');
    expect(life.inspect(npc.serial).activity).toBe('Taking shelter');
  });
});

describe('living item histories', () => {
  it('records crafting, transfer, recovery, triumphs and reforging, preserving the maker and original name', () => {
    const { m, put, life, world } = fixture();
    const other = player(world, MARKET, 'Nia');
    const item = put(0x104b, 1, { name: 'Brass Clock' });
    world.events.emit('craft:completed', { crafter: m, result: { ok: true, item, exceptional: true } });
    const corpse = put(0x2006, 1, { parent: null });
    items.setItemParent(world, item, corpse.serial);
    items.setItemParent(world, item, other.m.serial);
    items.setItemParent(world, item, other.pack.serial);
    world.events.emit('craft:reforged', { item, actor: other.m });
    items.setItemParent(world, item, other.m.serial);
    item.layer = 1;
    const kill = { victim: { name: 'Leviathan', hpMax: 350 }, killer: other.m };
    world.events.emit('mobile:killed', kill);
    expect(item._legend.entries.map(e => e.kind)).toEqual(['made', 'lost', 'returned', 'reforged', 'triumph']);
    for (let i = 0; i < 15; i++) world.events.emit('mobile:killed', { ...kill, victim: { ...kill.victim, serial: i + 850 } });
    expect(item._legend.entries).toHaveLength(12);
    expect(item._legend.entries[0].text).toContain('Mira');
    expect(item.name).toBe('Brass Clock');
    const [portrait] = life.inventory(other.m);
    expect(portrait.title).toContain('Third Watch');
    expect(life.record(m, { ...portrait, action: 'exhibit' })).toContain('changed');
    expect(life.record(other.m, { ...portrait, action: 'exhibit' })).toContain('public display');
    const [published] = life.archives(m, 'museum');
    expect(published).not.toHaveProperty('serial');
    expect(published).not.toHaveProperty('curator');
    items.destroyItem(world, item.serial);
    const copy = restore(world);
    expect(createLivingWorld({world:copy}).archives(m, 'museum')).toEqual([published]);
    life.record(other.m, { action: 'withdraw' });
    expect(life.archives(m, 'museum')).toEqual([]);
  });

  it('prints tradeable signed books and scopes shared records to the guild membership at the time of publication', () => {
    const { life, world, put, m, pack } = fixture();
    const other = player(world, MARKET, 'Owyn');
    const outsider = player(world, MARKET, 'Ada');
    const guilds = new GuildRegistry(world);
    guilds.join(m.serial, 'Lighthouse');
    guilds.join(other.m.serial, 'Lighthouse');
    put(0x0e34, 1, { hue: 0x481, name: 'Love Letter' });
    const scroll = put(0x0e34, 2, { definitionId: 'blank-scroll' });
    const print = { action:'print', title: 'The <Times>', article: 'A new bell has arrived! ' + 'x'.repeat(140) };
    expect(life.record(m, print, NOW)).toContain('printed');
    expect(life.record(m, print, NOW)).toContain('cooling');
    expect(scroll.amount).toBe(1);
    const paper = [...items.childrenOf(world, pack.serial)].find(i => i.script === 'readable-book');
    expect(paper).toMatchObject({ title: 'The Times', author: 'Mira', writable: false, readOnly: true });
    expect(paper.pages.every(p => p.length <= 8 && p.every(l => l.length <= 20))).toBe(true);
    const copy = restore(world);
    expect(copy.items.get(paper.serial).pages).toEqual(paper.pages);
    const [entry] = life.archives(m, 'personal');
    expect(life.record(m, { action: 'guild', ...entry })).toContain('current guild');
    expect(life.archives(other.m, 'guild')).toHaveLength(1);
    guilds.join(outsider.m.serial, 'Lighthouse');
    expect(life.archives(outsider.m, 'guild')).toEqual([]);
    guilds.leave(other.m.serial);
    expect(life.archives(other.m, 'guild')).toEqual([]);
  });
});

describe('community projects and festivals', () => {
  it('refuses to build over occupied tiles and preserves the last contribution', () => {
    const { world, life, put, m } = fixture();
    put(0x1bf2, 40);
    put(0x1bdd, 30);
    const mandrake = put(0x0f86, 20);
    const donate = () => life.festivalAction(m, { action: 'build', ...life.projects(m)[0] });
    for (let i = 0; i < 17; i++) expect(donate()).toContain('Contributed');
    for (let i = -8; i <= -2; i++) {
      for (let j = 2; j <= 8; j++) world.createItem({ ...MARKET, itemId: 0x0eed, x: MARKET.x + i, y: MARKET.y + j });
    }
    expect(donate()).toContain('blocked');
    expect(mandrake.amount).toBe(5);
    expect(life.projects(m)[0].complete).toBe(false);
    expect([...world.items.values()].some(i => i._fairSet)).toBe(false);
  });

  it.each(['local', 'canonical'])('completes both public projects with %s resources, persists the structures and applies effects', source => {
    const { world, life, m, npc, put } = fixture();
    if (source === 'canonical') {
      for (const type of ['IronIngot', 'Log', 'MandrakeRoot', 'BoltOfCloth', 'WheatSheaf']) {
        const { itemId, definitionId } = resolveItemType(type);
        put(itemId, 95, { definitionId });
      }
    } else [0x1bf2,0x1bdd,0xf86,0x1766,0x1ebd].forEach(id => put(id, 95));
    for (const index of [0,1]) {
      for (let n = 0; n < 20 && !life.projects(m)[index].complete; n++) {
        const p = life.projects(m)[index];
        const req = { action:'build', ...p };
        expect(life.festivalAction(m, req)).toMatch(/Contributed|is open/);
        expect(life.festivalAction(m, req)).toContain('changed');
      }
      expect(life.projects(m)[index].complete).toBe(true);
    }
    expect([...world.items.values()].filter(i => i._fairSet)).toHaveLength(6);
    expect(life.restock(npc)).toBe(1.25);
    expect(life.forecast(npc.serial, 65, 15).restockPct).toBe(125);
    const copy = restore(world);
    expect(createLivingWorld({ world: copy }).restock(copy.mobiles.get(npc.serial))).toBe(1.25);
    Object.assign(m, life.projects(m)[1].position, { stam: 0 });
    life.festivalAction(m, { action: 'rest' });
    life.festivalAction(m, { action: 'rest' });
    expect(m.stam).toBe(20);
  });

  it('rotates a real fair, hides the answer and grants only one prize per performance', () => {
    const { world, m, life, pack } = fixture();
    const pending = [];
    world._scheduler = { once: (_name, _delay, fn) => pending.push(fn) };
    const notes = () => m.client.send.mock.calls.filter(([packet]) => packet[0] === 0x54).length;
    const act = request => life.festivalAction(m, request, NOW);
    const read = () => life.carnival(m, NOW);
    const round = read().round;
    act({ action:'begin', round });
    const host = [...world.mobiles.values()].find(n => n._fairGuest);
    expect(host.invulnerable).toBe(true);
    expect([...world.items.values()].filter(i => i._fairSet && i.z >= 16)).toHaveLength(9);
    expect(read().score).toHaveLength(5);
    expect(notes()).toBe(1);
    pending.shift()();
    expect(notes()).toBe(2);
    act({ action:'hide', round, at: NOW, step: -1 });
    pending.shift()();
    expect(notes()).toBe(2);
    expect(pending).toHaveLength(0);
    expect(read().score).toBeNull();
    expect(act({ action:'note', round, at: NOW, step: -1, note: 0 })).toContain('expired');
    for (let i = 0; i < 5; i++) act({ action:'note', round, at: NOW, step: i, note: 0 });
    expect(act({ action:'note', round, at: NOW, step: 4, note: 0 })).toContain('already won');
    expect([...items.childrenOf(world, pack.serial)]).toHaveLength(1);
    expect(life.inventory(m)[0].entries[0].kind).toBe('trophy');
    expect(m._annals.honours).toContain('Bellkeeper');
    const copy = restore(world);
    createLivingWorld({ world: copy }).tick(NOW + 45 * 60_000);
    expect(copy.mobiles.has(host.serial)).toBe(false);
    expect([...copy.items.values()].some(i => i._fairSet)).toBe(false);
    const main = fixture(BRITAIN);
    expect(main.life.carnival(main.m, NOW).town).toBe(main.life.carnival(main.m, NOW - 45 * 60_000).next);
  });

  it('enforces physical night initiation and private society records', () => {
    const { life, dayNight, m, world } = fixture();
    const guest = player(world, MARKET, 'Sol');
    const act = request => life.festivalAction(m, request, NOW);
    act({ action:'seek', order: 0 });
    const invitation = life.society(m, NOW);
    const answer = { action:'solve', answer: 0, at: invitation.at };
    expect(act(answer)).toContain('Return');
    dayNight.hourOfDay = () => 23;
    expect(act(answer)).toContain('Return');
    Object.assign(m, invitation.chamber);
    expect(act(answer)).toContain('Welcome');
    Object.assign(guest.m, invitation.chamber);
    for (const actor of [m, guest.m]) {
      world.sectors.moveMobile(actor);
      actor.client.ctx = { world };
    }
    const lodges = actor => [...nearbyItems(world, actor, 12)].filter(i => i._lodgeOrder != null);
    expect(lodges(m)).toHaveLength(8);
    expect(lodges(guest.m)).toHaveLength(0);
    const marker = lodges(m)[0];
    expect(life.festivalMarker(m, marker)).toBe('society');
    expect(life.festivalMarker(guest.m, marker)).toBeNull();
    expect(queryTarget(guest.m.client, marker.serial)).toBeNull();
    expect(queryTarget(m.client, marker.serial)).toBe(marker);
    expect(NetState.prototype.packetForItem.call(guest.m.client, marker)[0]).toBe(0x1d);
    const copy = restore(world);
    expect([...nearbyItems(copy, copy.mobiles.get(m.serial), 12)].filter(i => i._lodgeOrder === 0)).toHaveLength(8);
    expect(act({ action:'watch', order: 0 })).toContain('private');
    expect(act({ action:'watch', order: 0 })).toContain('24 minutes');
    expect(life.society(m, NOW).messages[0].name).toBe('Mira');
    expect(life.society(guest.m, NOW)).not.toHaveProperty('messages');
    act({ action:'resign', order: 0 });
    expect(lodges(m)).toHaveLength(0);
    expect(life.society(m, NOW)).not.toHaveProperty('messages');
  });

  it('finds walkable fair squares and level lodge sites in all seven ports', () => {
    for (const [i,[town,x,y]] of DISTRICTS.entries()) {
      const { world, m, life, dayNight } = fixture({ x,y,z:0,map:1 });
      const now = (700_000 + i) * 45 * 60_000;
      dayNight.hourOfDay = () => 23;
      function stand(point) {
        const z = findStandingZ(1, point.x, point.y, 0);
        expect(z, town).not.toBeNull();
        Object.assign(m, point, { z });
        world.sectors.moveMobile(m);
      }
      const square = life.society(m, now).square;
      stand(square);
      const fair = life.carnival(m, now);
      expect(fair.town).toBe(town);
      expect(life.festivalAction(m, { action:'begin', round:fair.round }, now)).toContain('Remember');
      for (const order of [0,1]) {
        stand(square);
        life.festivalAction(m, { action:'seek', order }, now);
        stand(life.society(m, now).chamber);
        expect(life.festivalAction(m, { action:'solve', answer:0, at:now }, now)).toContain('Welcome');
        const parts = [...world.items.values()].filter(item => item._lodgeOrder === order);
        expect(parts).toHaveLength(8);
        for (const item of parts) {
          expect(resolveStep(1,item.x,item.y,item.z,item.x,item.y), town).toBe(item.z);
        }
        life.festivalAction(m, { action:'resign', order }, now);
      }
      life.dispose();
    }
  });
});

describe('households, contracts and couriers', () => {
  it('remembers an observed crime after the criminal flag expires without leaking between shards', () => {
    const { npc, world, life, m } = fixture();
    const other = fixture();
    const remote = world.createMobile({ ...MARKET, x: MARKET.x + 14, name: 'Will' });
    remote.vendorKind = 'baker';
    flagCriminal(m, 120_000, NOW);
    expect(life.greeting(npc, m, NOW + 180_000)).toContain('I saw');
    expect(life.greeting(remote, m, NOW)).toBeNull();
    expect(other.life.greeting(other.npc, other.m, NOW)).toBeNull();
    expect(life.greeting(npc, m, NOW + 3_600_000)).toBeNull();
    const copy = restore(world);
    const restored = createLivingWorld({ world: copy });
    expect(restored.greeting(copy.mobiles.get(npc.serial), copy.mobiles.get(m.serial), NOW + 180_000)).toContain('I saw');
    life.dispose();
    flagCriminal(m, 120_000, NOW + 4_000_000);
    expect(life.greeting(npc, m, NOW + 4_000_000)).toBeNull();
  });

  it('pays for restocking and meals, forms local bonds and passes on favours and crimes without naming the customer', () => {
    const { npc, world, life, put, m } = fixture();
    const kin = world.createMobile({ ...MARKET, name: 'Jan' });
    const friend = world.createMobile({ ...MARKET, name: 'Filip' });
    kin.vendorKind = 'tailor';
    friend.vendorKind = 'baker';
    const start = life.routine(npc, NOW).resident;
    expect(start).toMatchObject({ kin: 'Jan', friend: 'Filip' });
    expect(life.routine(kin, NOW).resident).toMatchObject({ family: start.family, kin: npc.name });
    life.purchase(npc, m, 1, NOW, 12);
    expect(life.provision(npc, 16, NOW)).toBe(16);
    expect(life.inspect(npc.serial).resident).toMatchObject({ coins: start.coins + 8, materialsUsed: 2 });
    expect(life.inspect(npc.serial).stock).toBe(62);
    npc._artisan.hunger = 60;
    const fed = life.routine(npc, NOW + 60_000).resident;
    expect(fed.hunger).toBeLessThan(30);
    expect(fed.coins).toBe(start.coins + 6);
    expect(life.inspect(friend.serial).stock).toBe(64);
    put(0x1bf2, 5);
    const now = Date.now() - 1500;
    expect(life.deliver(m, life.town(m, npc.serial, now).profile, now)).toContain('Delivered');
    expect(life.greeting(kin, m)).toContain('delivery');
    world.events.emit('combat:damage', { victim: npc, attacker: m, amount: 5 });
    expect(life.greeting(kin, m)).toContain('attack');
    const stack = put(0x1bf2, 5);
    expect(life.relief(m, life.town(m, npc.serial).order)).toContain('caused the attack');
    expect(stack.amount).toBe(5);
    const copy = restore(world);
    const service = createLivingWorld({ world: copy });
    expect(service.inspect(npc.serial).resident).toMatchObject({ kin: 'Jan', family: start.family });
    expect(JSON.stringify(service.inspect(kin.serial).resident.memories)).not.toContain('Mira');
  });

  it('runs an inn song with local listeners and one toast per patron per show', () => {
    const { npc, life, world, m } = fixture();
    npc.vendorKind = 'innkeeper';
    m.stam = 10;
    const distant = player(world, BRITAIN, 'Distant');
    world._ai = { _broadcastSpeech: vi.fn() };
    expect(life.routine(npc, NOW).resident.performance).toBe(true);
    for (let i = 0; i < 10; i++) life.travel(NOW + 1000 * i);
    expect(world._ai._broadcastSpeech).toHaveBeenCalledTimes(2);
    expect(m.client.send.mock.calls.filter(([p]) => p[0] === 0x54)).toHaveLength(8);
    expect(distant.m.client.send).not.toHaveBeenCalled();
    const toast = { action: 'toast', serial: npc.serial };
    expect(life.relief(m, toast, NOW)).toContain('toast');
    expect(life.relief(m, toast, NOW)).toContain('Wait');
    expect(m.stam).toBe(15);
  });

  it.each([['miner', 'mine', 0x1bf2, 15], ['tailor', 'War', 0x1bdd, 20], ['baker', 'epidemic', 0xf86, 15]])(
    'supplies a real emergency order after disruption involving a %s', (kind, title, art, amount) => {
      const { world, life, m, put, npc } = fixture(BRITAIN);
      const victim = world.createMobile({ ...BRITAIN, name: 'Worker' });
      victim.vendorKind = kind;
      const attacker = world.createMobile({ ...BRITAIN, name: 'Raider' });
      world.events.emit('combat:damage', { victim, attacker, amount: 8, damageTypeName: kind === 'baker' ? 'poison' : 'physical' });
      const stack = put(art, amount);
      for (let n = 0; n < amount / 5; n++) {
        const order = life.town(m, npc.serial).order;
        expect(order.title).toContain(title);
        expect(life.relief(m, order)).toContain('district');
        expect(life.relief(m, order)).toContain('changed');
      }
      expect(world.items.has(stack.serial)).toBe(false);
      expect(life.town(m).order).toBeNull();
      expect(life.record(m, { action: 'title', title: 'Unreal' })).toContain('not been earned');
      expect(life.record(m, { action: 'title', title: 'Bearer of Relief' })).toContain('now bear');
      life.tick(Date.now() + 200_000);
      const copy = restore(world);
      expect(copy.mobiles.get(m.serial)._annals.epithet).toBe('Bearer of Relief');
      expect(copy._livingWorld.chronicles.Minoc.some(r => r.text.includes('Britain'))).toBe(true);
    });

  it('walks the mail route beside a real observer, relays news and resumes after a save away from observers', () => {
    const { world, life, m } = fixture({ x: 2891, y: 680, z: 0, map: 1 });
    life.publicEvent(m, 'A first dispatch', NOW);
    life.travel(NOW);
    const road = world._livingWorld.road;
    expect(life.overview().freight).toMatchObject({ cargo: '5 iron ingots', visible: false });
    expect(world._livingWorld.markets['Minoc:0'].stock).toBe(60);
    const rider = world.mobiles.get(road.serial);
    expect(rider.name).toContain('Alys');
    const gear = [...items.childrenOf(world, rider.serial)];
    expect(gear.map(i => i.layer)).toEqual([3,6,22,20]);
    expect(m.client.send.mock.calls.some(([p]) => p[0] === 0x78)).toBe(true);
    for (let i = 1; i < 483; i++) {
      const { x, y } = rider;
      Object.assign(m, { x, y });
      world.sectors.moveMobile(m);
      life.travel(NOW + i * 1000);
      expect(Math.max(Math.abs(rider.x - x), Math.abs(rider.y - y))).toBe(1);
    }
    expect(m.client.send.mock.calls.some(([p]) => p[0] === 0x77)).toBe(true);
    expect(life.overview().road).toMatchObject({ progress: 100, x: 2482, y: 442 });
    expect(world._livingWorld.chronicles.Minoc.at(0).text).toContain('first dispatch');
    expect(world._livingWorld.markets['Vesper:0'].stock).toBe(70);
    expect(world._livingWorld.markets['Minoc:0'].stock).toBe(60);
    expect(world._livingWorld.chronicles.Vesper.at(0).text).toContain('Tomas');
    Object.assign(m, BRITAIN);
    world.sectors.moveMobile(m);
    life.travel(NOW + 510_000);
    expect(world.mobiles.has(rider.serial)).toBe(false);
    expect(gear.some(i => world.items.has(i.serial))).toBe(false);
    const restored = restore(world);
    const next = createLivingWorld({ world: restored });
    next.travel(NOW + 1000_000);
    expect(next.overview().road).toMatchObject({ progress: 100, to: 'Vesper', visible: false });
  });
});

describe('living archives', () => {
  it('passes the original signed keepsake to a same-account offline heir once, never a copy', () => {
    const { world, m, put, life } = fixture();
    const other = player(world, MARKET, 'Nia');
    other.m.client = null;
    m.client.account = { characters: [{ mobileSerial: other.m.serial }] };
    const item = put(0x104b, 1, { name: 'Brass Clock' });
    world.events.emit('craft:completed', { crafter: m, result: { ok: true, item, exceptional: true } });
    const req = { action: 'inherit', heir: other.m.serial, ...life.inventory(m)[0] };
    expect(life.record(m, req)).toContain('no longer');
    other.m.accountName = m.accountName;
    expect(life.heirs(m)).toHaveLength(1);
    item.blessed = true;
    expect(life.record(m, req)).toContain('transferable');
    item.blessed = false;
    expect(life.record(m, req)).toContain('original heirloom');
    expect(life.record(m, req)).toContain('changed');
    expect(item.parent).toBe(other.pack.serial);
    expect(life.inventory(m)).toHaveLength(0);
    expect(restore(world).items.get(item.serial)._legend).toMatchObject({ signature: 'Mira', generation: 1 });
  });

  it('keeps printed guild pages sealed to historical and current members, including after restore', () => {
    const { world, m, put, life } = fixture();
    const other = player(world, MARKET, 'Sol');
    const guilds = new GuildRegistry(world);
    guilds.join(m.serial, 'Lights');
    const scroll = put(0x0e34);
    world.events.emit('mobile:killed', { victim: m });
    expect(life.record(m, { action:'guild', ...life.archives(m, 'personal')[0] })).toContain('current guild');
    guilds.join(other.m.serial, 'Lights');
    expect(life.record(m, { action:'guildbook' })).toContain('sealed');
    expect(world.items.has(scroll.serial)).toBe(false);
    const tome = [...world.items.values()].find(i => i._guildSeal);
    expect(restore(world).items.get(tome.serial)._guildSeal).toEqual(tome._guildSeal);
    const script = buildBook({ books });
    try {
      m.client.ctx = other.m.client.ctx = { world };
      script.onUse(world, tome, m);
      const hasPage = (mob, text) => mob.client.send.mock.calls.some(([packet]) => Buffer.from(packet).includes(text));
      expect(hasPage(m, 'spirit')).toBe(true);
      items.setItemParent(world, tome, other.pack.serial);
      script.onUse(world, tome, other.m);
      expect(hasPage(other.m, 'Sealed entry')).toBe(true);
      expect(hasPage(other.m, 'spirit')).toBe(false);
      guilds.leave(other.m.serial);
      other.m.client.send.mockClear();
      script.onUse(world, tome, other.m);
      expect(other.m.client.send).not.toHaveBeenCalled();
    } finally { books.unregister(tome.serial); }
  });

  it('binds a real display to the current house owner, revokes entry and cleans up a transferred gallery', () => {
    const { world, m, put, life, houses, api } = fixture();
    const guest = player(world, MARKET, 'Siri');
    const house = houses.place(m, { x1:m.x-6, y1:m.y-6, x2:m.x+6, y2:m.y+6, map:1 });
    const item = put(0x104b, 1, { name: 'Brass Clock' });
    world.events.emit('craft:completed', { crafter: m, result: { ok: true, item } });
    expect(life.record(m, { action:'exhibit', ...life.inventory(m)[0] })).toContain('public display');
    const req = { action:'open', house:house.id, title: 'Moonlit cabinet' };
    expect(life.curate(guest.m, req)).toContain('own');
    expect(life.curate(m, req)).toContain('open');
    const serial = life.gallery(m).venue.serial;
    expect(house.lockdowns.has(serial)).toBe(true);
    expect(life.visit(guest.m,serial)).toBeNull();
    house.isPublic = true;
    expect(life.visit(guest.m,serial).exhibits[0].title).toBe(item.name);
    const copy = restore(world);
    const homes = new HouseRegistry();
    homes.attachWorld(copy);
    homes.restoreSnapshot(copy._persistedHouses);
    const reopened = createLivingWorld({ world: copy, houses: homes });
    reopened.tick();
    expect(reopened.gallery(copy.mobiles.get(m.serial)).venue.serial).toBe(serial);
    api.gumps = { send: vi.fn() };
    buildMarker(api).onUse(world, world.items.get(serial), guest.m);
    expect(api.gumps.send.mock.lastCall[1].texts).toContain('Moonlit cabinet');
    house.ownerSerial = guest.m.serial;
    expect(life.visit(guest.m,serial)).toBeNull();
    life.tick();
    expect(world.items.has(serial)).toBe(false);
    expect(house.lockdowns.has(serial)).toBe(false);
  });

  it('raises a local gravestone only by explicit memorial consent and takes it down after withdrawal', () => {
    const { world, m, life } = fixture();
    world.events.emit('mobile:killed', { victim: m });
    expect(life.gallery(m).stone).toBeNull();
    life.record(m, { ...life.archives(m,'personal')[0], action:'memorial' });
    const stone = [...world.items.values()].find(i => i.script === 'civic-marker');
    expect(stone.itemId).toBe(0xed4);
    expect(life.visit(m,stone.serial)).toBeNull();
    Object.assign(m, life.gallery(m).stone);
    expect(life.visit(m,stone.serial).memorials[0].text).toContain('Mira');
    life.record(m, { action:'withdraw' });
    expect(world.items.has(stone.serial)).toBe(false);
  });
});

it('serves every feature through a standard classic gump, checks stale replies and unregisters on reload', () => {
  const { m, api, put } = fixture();
  put(0x1bf2, 10);
  put(0x104b, 1, { name: 'Brass Clock', hue: 53 });
  api.commands = new CommandRegistry();
  api.gumps = { send: vi.fn() };
  const stop = [registerTown(api), registerCivic(api)];
  for (const name of ['legends','museum','guildchronicle','gazette','wonders','carnival','society','townlife']) {
    const command = api.commands.commands.get(name);
    expect(command.access).toBe('Player');
    command.run({ state:m.client });
    const [, spec] = api.gumps.send.mock.lastCall;
    expect(() => inspectGumpLayout(spec.layout)).not.toThrow();
    expect(spec.layout).not.toContain('tilepicfit');
    expect(spec.layout).toContain('{ page 0 }');
    expect(spec.texts.length).toBeGreaterThan(6);
  }
  const [, panel, reply] = api.gumps.send.mock.lastCall;
  expect(panel.texts.join('|')).toContain('Donate 5 iron ingots');
  const stack = [...api.world.items.values()].find(i => i.itemId === 0x1bf2);
  reply({ buttonId:2 });
  reply({ buttonId:2 });
  expect(stack.amount).toBe(5);
  m.client.supportsNodeUO = capability => capability === 'ui.rich-gumps';
  api.commands.commands.get('legends').run({ state: m.client });
  const extended = api.gumps.send.mock.lastCall[1];
  expect(extended.layout).toContain('{ tilepicfit 24 55 4171 53 50 50 }');
  expect(() => inspectGumpLayout(extended.layout)).not.toThrow();
  for (const dispose of stop) dispose();
  expect(api.commands.commands.size).toBe(0);
});
