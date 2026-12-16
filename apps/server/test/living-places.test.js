import { afterEach, describe, it, expect, vi } from 'vitest';
import { World } from '../src/world/world.js';
import { restoreWorld, snapshotWorld } from '../src/world/persistence.js';
import { HouseRegistry } from '../src/systems/housing/houses.js';
import { CommandRegistry } from '../src/net/commands.js';
import { validateGumpDefinition } from '../src/net/gump-security.js';
import { createLivingWorld } from '../src/systems/living-world.js';
import { createLivingPlaces } from '../src/systems/living-places.js';
import { EMBER, entry, YARDS, partItem } from '../src/systems/living-yards.js';
import { observe } from '../src/systems/living-scenes.js';
import { marketBook } from '../src/systems/living-markets.js';
import { castSpell, registerSpell, unregisterSpell } from '../src/systems/spells/index.js';

const NOW = 1_800_000_000_000;
const spellId = 9921;
const services = [];
afterEach(() => {
  vi.restoreAllMocks();
  while (services.length) services.pop().dispose();
  unregisterSpell(spellId);
});

function setup(lab = true, saved = null) {
  let now = NOW;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  const world = new World();
  if (saved) restoreWorld(world, saved);
  const houses = new HouseRegistry().attachWorld(world);
  const dayNight = { hourOfDay: () => 10 };
  const livingWorld = createLivingWorld({ world, houses, dayNight });
  const commands = new CommandRegistry();
  const gumps = {
    send(state, g, cb) {
      validateGumpDefinition(g);
      state.current = { g, cb };
      return g.gumpId;
    },
  };
  const ctx = {
    world,
    houses,
    dayNight,
    commands,
    systems: { livingWorld },
    scriptRuntime: { api: { gumps } },
    spawnFactory: (world, kind, pos) => {
      const npc = world.createMobile({ ...pos, name: kind });
      npc.vendorKind = kind;
      return npc;
    },
  };
  const engine = createLivingPlaces(ctx, lab);
  services.push(livingWorld, engine);
  function player(pos = entry, existing) {
    const m = existing ?? world.createMobile({ ...pos, name: 'Faye', skills: { 26: 120 } });
    m.isPlayer = true;
    const state = (m.client = {
      ctx,
      mobile: m,
      account: { accessLevel: 'Player' },
      send: vi.fn(),
      sendSystemMessage: vi.fn(),
      nodeUOJsonTransport: true,
      nodeUOFeatures: new Map([['world.living', 1]]),
      sendNodeUOMessage: vi.fn(() => true),
      supportsNodeUO: (id) => state.nodeUOFeatures.has(id),
      _visibleItems: new Set(),
      _visibleMobiles: new Set(),
    });
    world.markMobileOnline(m);
    const open = () => commands.commands.get('living').run({ state });
    const texts = () => state.current.g.texts;
    const reply = (label, index = 0) => {
      const { g, cb } = state.current;
      const match = [
        ...g.layout.matchAll(/\{ button [^}]*? 1 0 (\d+) \}\s*\{ croppedtext [^}]*? (\d+) \}/g),
      ].filter(([, , n]) => g.texts[+n] === label)[index];
      if (!match) throw Error('Could not find ' + label + ' in ' + g.texts.join(', '));
      return () => {
        now += 1050;
        cb({ buttonId: +match[1] });
      };
    };
    return { m, state, open, reply, texts, click: (label, index) => reply(label, index)() };
  }
  const time = (ms = 0) => (now += ms);
  const tick = (ms = 0) => engine.tick(time(ms));
  const start = () => {
    const a = player();
    const yard = engine.enter(a.m);
    a.open();
    return { ...a, yard };
  };
  return { ctx, world, engine, player, start, time, tick };
}

describe('living places', () => {
  it('lets a composed spell douse an advancing fire and allows heavy rain to quench another', () => {
    const { ctx, world, start, tick } = setup();
    const a = start();
    a.click('Start a fire');
    a.click('Light the forge fire');
    a.click('Call rain');
    a.click('Raincall');
    tick(5000);
    expect(a.yard.health).toBeLessThan(95);
    world.events.emit('schema:cast', { player: a.m, spellId: 320 });
    expect(a.yard).toMatchObject({ spell: 'rain', phase: 'damaged', next: 0 });
    a.open();
    a.click('Reset practice yard');
    a.click('Start a fire');
    a.click('Light the forge fire');
    Object.assign(ctx.dayNight, { weatherKind: 0, weatherIntensity: 66 });
    tick(1000);
    expect(a.yard).toMatchObject({ spell: '', phase: 'damaged', next: 0 });
    expect(a.yard.history[0].text).toContain('Heavy rain');
  });
  it('retains the latest twenty memories, with all pages reachable', () => {
    const a = setup().start();
    for (let i = 0; i < 21; i++) a.click(i % 2 ? 'Plant a hedge' : 'Plant golden flowers');
    expect(a.yard.history).toHaveLength(20);
    a.click('Chronicle');
    expect(a.texts()).toContain('Page 1 of 4');
    for (let i = 0; i < 3; i++) a.click('Next');
    expect(a.texts()).toContain('Page 4 of 4');
    expect(a.texts()).not.toContain('Next');
    a.click('Previous');
    expect(a.texts()).toContain('Page 3 of 4');
  });
  it('separates lunch breaks at the same ordinary market, then yields to the storm', () => {
    const { ctx, world } = setup(false);
    const merchants = Array.from({ length: 5 }, () => {
      const m = world.createMobile({ map: 1, x: 1495, y: 1629, z: 0 });
      m.vendorKind = 'blacksmith';
      return m;
    });
    const plans = () => merchants.map((m) => ctx.systems.livingWorld.inspect(m.serial, NOW, 12.25));
    expect(plans().filter((p) => p.mode === 'rest')).toHaveLength(1);
    expect(plans().filter((p) => p.mode === 'work')).toHaveLength(4);
    Object.assign(ctx.dayNight, { weatherKind: 1, weatherIntensity: 66 });
    expect(plans().every((p) => p.mode === 'shelter')).toBe(true);
    expect(world._livingWorld).toBeUndefined();
  });
  it('checks mayor rights again when confirming ignition', () => {
    const { world, player } = setup(false);
    const a = player({ ...YARDS[0], y: YARDS[0].y + 4 });
    const t = { site: 0, mayor: a.m.serial, food: 12, activeUntil: NOW + 86400000 };
    marketBook(world).frontier = { towns: [t] };
    a.open();
    a.click('Open the workshop');
    a.click('Start a fire');
    t.mayor = 37;
    a.click('Light the forge fire');
    expect(world._livingWorld.places.yards.vesper.phase).toBe('whole');
    expect(a.texts().at(-1)).toMatch(/current mayor/);
  });
  it('creates a single physical workshop, follows independent shifts and clears a rehearsal', () => {
    const { ctx, world, engine, start, time, tick } = setup();
    const a = start();
    const totals = [world.items.size, world.mobiles.size];
    expect(engine.enter(a.m)).toBe(a.yard);
    expect([world.items.size, world.mobiles.size]).toEqual(totals);
    const plans = () => a.yard.crew.map((s) => ctx.systems.livingWorld.routine(world.mobiles.get(s), time()));
    expect(plans().map((p) => p.mode)).toEqual(['work', 'work', 'work']);
    a.click('Residents');
    a.click('Lunch');
    expect(plans().map((p) => p.mode)).toEqual(['rest', 'work', 'rest']);
    a.click('Home');
    expect(plans().every((p) => p.mode === 'home')).toBe(true);
    expect(new Set(plans().map((p) => p.destination.x + ',' + p.destination.y)).size).toBe(3);
    tick(121000);
    expect(plans().every((p) => p.mode === 'work')).toBe(true);
    expect(ctx.dayNight.hourOfDay()).toBe(10);
  });
  it('lets fire spread to real items, catches up after reload, and completes construction', () => {
    const { ctx, world, start, tick } = setup();
    const a = start();
    const parts = a.yard.parts;
    const art = parts.map((p) => p.art);
    a.click('Start a fire');
    expect(a.yard.phase).toBe('whole');
    a.click('Light the forge fire');
    expect(a.yard.phase).toBe('burning');
    expect(partItem(ctx, parts[0])).toMatchObject({ itemId: 0xde3, light: 1 });
    tick(12500);
    expect(parts.some((p) => p.phase === 'ruined')).toBe(true);
    expect(parts.filter((p) => p.phase === 'burning')).toHaveLength(2);
    expect(ctx.systems.livingWorld.inspect(a.yard.crew[0]).mode).toBe('shelter');
    const fresh = setup(true, JSON.parse(JSON.stringify(snapshotWorld(world))));
    const restored = fresh.world._livingWorld.places.yards.moonwell;
    fresh.tick(200000);
    expect(restored).toMatchObject({ phase: 'ruined', health: 0, next: 0 });
    expect(restored.parts.every((p) => partItem(fresh.ctx, p)?.itemId === p.art)).toBe(true);
    const visitor = fresh.player();
    visitor.open();
    visitor.click('Supply timber');
    expect(restored.phase).toBe('rebuilding');
    expect(restored.parts.every((p) => p.phase === 'rebuilding')).toBe(true);
    fresh.tick(90000);
    expect(restored).toMatchObject({ phase: 'whole', health: 100 });
    expect(restored.parts.map((p) => p.art)).toEqual(art);
    expect(restored.history.map((r) => r.text).join(' ')).toContain('fell to ash');
    expect(visitor.m._annals.rows[0].text).toContain('rebuild');
  });
  it('replays a saved style without rolling back the history, inventory or a foreign part', () => {
    const { world, start } = setup();
    const a = start();
    a.click('Set stone pillars');
    a.click('Plant golden flowers');
    a.click('Chronicle');
    a.click('Save pattern');
    a.click('Workshop');
    a.click('Raise oak posts');
    a.click('Damage a section');
    a.click('Chronicle');
    a.click('Restore pattern');
    expect(a.yard).toMatchObject({ health: 100, stone: true, golden: true });
    expect(a.yard.history[0].text).toContain('restored');
    expect(a.yard.history.some((e) => e.text.includes('damaged'))).toBe(true);
    const it = world.items.get(a.yard.parts[0].serial);
    it.itemId = 0x456;
    a.click('Workshop');
    a.click('Damage a section');
    expect(a.yard.health).toBe(100);
    expect(it.itemId).toBe(0x456);
    expect(a.texts().at(-1)).toMatch(/moved/);
  });
  it('uses the rain, garden, architecture, light and ward runes and restores their default art', () => {
    const { ctx, start, tick } = setup();
    const a = start();
    const parts = a.yard.parts;
    const ids = parts.map((p) => p.art);
    a.click('Start a fire');
    a.click('Light the forge fire');
    a.click('Call rain');
    a.click('Try', 1);
    expect(a.yard).toMatchObject({ spell: 'rain', phase: 'damaged' });
    a.click('Workshop');
    expect(a.texts()).not.toContain('Start a fire');
    a.click('Supply timber');
    tick(5000);
    a.click('Magic');
    a.click('Try', 0);
    expect(partItem(ctx, parts[6])).toMatchObject({ itemId: 0xb20, light: 1 });
    a.click('Try', 2);
    expect(parts[7].art).toBe(0x11ca);
    a.click('Try', 3);
    expect(parts[2].art).toBe(0x6d);
    a.click('Try', 4);
    a.click('Workshop');
    expect(a.texts()).not.toContain('Damage a section');
    tick(121000);
    expect(a.yard.spell).toBe('');
    expect(parts.map((p) => p.art)).toEqual(ids);
  });
  it('rejects a stale confirmation, an old window, an out-of-range answer and a replay', () => {
    const { start, player } = setup();
    const a = start(),
      other = player();
    a.click('Start a fire');
    const light = a.reply('Light the forge fire');
    other.open();
    const damage = other.reply('Damage a section');
    damage();
    damage();
    light();
    expect(a.yard).toMatchObject({ phase: 'damaged', health: 75 });
    const d = a.reply('Damage a section');
    a.open();
    d();
    expect(a.yard.health).toBe(75);
    const distant = a.reply('Damage a section');
    a.m.x += 10;
    distant();
    expect(a.yard.health).toBe(75);
  });
  it('negotiates the extension, limits the data to visible neighbours and clears stale snapshots', () => {
    const { ctx, engine, world, player, tick } = setup();
    const a = player();
    a.state.nodeUOJsonTransport = false;
    expect(() => engine.enter(a.m)).toThrow(/NodeUO/);
    a.open();
    expect(a.state.current).toBeUndefined();
    tick();
    expect(a.state.sendNodeUOMessage).not.toHaveBeenCalled();
    a.state.nodeUOJsonTransport = true;
    const yard = engine.enter(a.m);
    a.state._visibleItems = new Set(yard.parts.map((p) => p.serial));
    a.state._visibleMobiles = new Set(yard.crew);
    const hidden = world.mobiles.get(yard.crew[0]);
    hidden.hidden = true;
    hidden._artisan.memories = [{ text: 'PRIVATE' }];
    tick();
    const sent = a.state.sendNodeUOMessage.mock.calls;
    expect(sent[0][0]).toMatchObject({ feature: 'world.living', kind: 'snapshot', delivery: 'latest' });
    expect(sent[0][0].payload.sites[0].parts).toHaveLength(8);
    expect(sent[0][0].payload.residents).toHaveLength(2);
    expect(JSON.stringify(sent[0])).not.toContain('PRIVATE');
    tick(5000);
    expect(sent).toHaveLength(1);
    tick(8000);
    expect(sent).toHaveLength(2);
    a.state._visibleItems.clear();
    a.m.nodeUOWorldLayer = 'private';
    tick(1000);
    expect(sent.at(-1)[0].payload).toMatchObject({ sites: [], residents: [] });
    a.m.map = 0;
    expect(observe(ctx, a.state, NOW)).toMatchObject({ sites: [], residents: [] });
    a.state.nodeUOFeatures.clear();
    tick(25000);
    expect(sent).toHaveLength(3);
  });
  it('binds only on a successful spell and removes house effects on ownership transfer', () => {
    const { ctx, world, player, tick } = setup(false);
    const a = player();
    const home = ctx.houses.place(a.m, {
      map: 1,
      x1: 5828,
      x2: 5840,
      y1: 1114,
      y2: 1122,
      z: 0,
      customizable: true,
    });
    expect(home).toBeTruthy();
    a.open();
    a.click('Magic');
    a.click('Wild garden');
    registerSpell({
      id: spellId,
      name: 'Court light',
      school: 'custom',
      skillId: 26,
      minSkill: 0,
      mana: 4,
      delayMs: 0,
      requiresTarget: false,
      effect() {},
    });
    const cast = () => castSpell({ world, caster: a.m, spellId, instant: true });
    a.m.mana = 2;
    expect(cast().ok).toBe(false);
    expect(world._livingWorld?.places).toBeUndefined();
    a.m.mana = 50;
    expect(cast().ok).toBe(true);
    expect(a.m.mana).toBe(46);
    const site = world._livingWorld.places.homes[home.id];
    expect(site.spell).toBe('bloom');
    const count = site.history.length;
    world.events.emit('schema:cast', { player: a.m, spellId: 77 });
    expect(site.history).toHaveLength(count);
    const b = player();
    home.isPublic = false;
    expect(observe(ctx, b.state, NOW).sites).toEqual([]);
    home.friends.add(b.m.serial);
    expect(observe(ctx, b.state, NOW).sites[0]).toMatchObject({ spell: 'bloom', parts: [], history: [] });
    home.ownerSerial = b.m.serial;
    tick(6000);
    expect(world._livingWorld.places.homes[home.id]).toBeUndefined();
  });
  it('ignores a spell armed on another connection or outside the local cast window', () => {
    const { world, start, time } = setup();
    const a = start();
    a.click('Magic');
    a.click('Raincall');
    time(61_000);
    world.events.emit('schema:cast', { player: a.m });
    expect(a.yard.spell).toBe('');
    a.click('Hearthfire');
    a.m.client = { ...a.m.client };
    world.events.emit('schema:cast', { player: a.m });
    expect(a.yard.spell).toBe('');
  });
  it.each(YARDS.map((pad, i) => [pad.name, pad, i]))(
    'opens %s under its charter and charges real logs only after revalidation',
    (_, pad, idx) => {
      const { world, player, tick } = setup(false);
      const a = player({ ...pad, y: pad.y + 4 });
      const b = player({ ...pad, y: pad.y + 4 });
      const town = { site: idx, mayor: a.m.serial, food: 12, activeUntil: NOW + 86400000 };
      marketBook(world).frontier = { towns: [town] };
      b.open();
      expect(b.texts()).not.toContain('Open the workshop');
      a.open();
      a.click('Open the workshop');
      const yard = world._livingWorld.places.yards[pad.id];
      a.click('Damage a section');
      expect(yard.health).toBe(75);
      b.open();
      b.click('Deliver 5 logs');
      expect(yard.health).toBe(75);
      expect(b.texts()).not.toContain('Damage a section');
      const pack = world.createItem({ itemId: 0xe75, layer: 21, parent: b.m.serial, gumpId: 0x3c });
      const put = () => world.createItem({ itemId: 0x1bdd, amount: 6, parent: pack.serial });
      const first = put();
      b.open();
      first.questItem = true;
      const second = put();
      b.click('Deliver 5 logs');
      expect(second.amount).toBe(6);
      b.click('Deliver 5 logs');
      expect(second.amount).toBe(1);
      tick(200000);
      expect(yard.health).toBe(100);
      expect(yard.crew).toHaveLength(0);
    },
  );
  it('does not replace a blocker during setup', () => {
    const { world, engine, player } = setup();
    world.createItem({ ...EMBER, x: EMBER.x - 1, y: EMBER.y - 1, itemId: 0xb20 });
    const a = player();
    expect(() => engine.enter(a.m)).toThrow(/occupied/);
    expect(world.items.size).toBe(1);
    expect(world._livingWorld?.places).toBeUndefined();
  });
});
