import { describe, it, expect, vi } from 'vitest';
import { World } from '../src/world/world.js';
import { snapshotWorld, restoreWorld, serializeItem } from '../src/world/persistence.js';
import { HouseRegistry } from '../src/systems/housing/houses.js';
import { HouseWards } from '../src/systems/housing/wards.js';
import { validateGumpDefinition } from '../src/net/gump-security.js';
import { createArcaneStage } from '../src/systems/arcane-stage.js';
import {
  newPattern,
  newRooms,
  readPattern,
  scribe,
  learn,
  patterns,
} from '../src/systems/arcane-stage-projects.js';
import { paneTiles, sendGlass } from '../src/systems/arcane-stage-light.js';
const goldBalance = (world, m) =>
  [...world.items.values()]
    .filter((i) => i.itemId === 0xeed && world.items.get(i.parent)?.parent === m.serial)
    .reduce((s, i) => s + i.amount, 0);
import register from '../../scripts/src/commands/housing/arcane-stage.js';

function setup() {
  const world = new World(),
    houses = new HouseRegistry().attachWorld(world);
  const dayNight = {
    _startedAt: Date.now() - 720000,
    cyclePeriodMs: 1440000,
    hour: 12,
    hourOfDay() {
      return this.hour;
    },
  };
  const wards = new HouseWards({ world, houses, dayNight });
  const stage = createArcaneStage({ world, houses, wards, dayNight });
  const commands = new Map(),
    gumps = {
      send(state, g, cb) {
        validateGumpDefinition(g);
        state.activeGumps.set(g.gumpId, { g, cb });
        return g.gumpId;
      },
    };
  register({
    systems: { arcaneStage: stage },
    commands: { register: (c) => commands.set(c.name, c) },
    gumps,
  });
  function player(name) {
    const m = world.createMobile({ name, map: 1, x: 100, y: 100, z: 0 });
    m.hp = 50;
    m.mana = 100;
    m.manaMax = 100;
    const state = (m.client = {
      mobile: m,
      send: vi.fn(),
      sendItem: vi.fn(),
      sendRemove: vi.fn(),
      sendSystemMessage: vi.fn(),
      _visibleItems: new Set(),
      account: { username: name },
      activeGumps: new Map(),
    });
    world.markMobileOnline(m);
    const pack = world.createItem({ itemId: 0xe75, parent: m.serial, layer: 21 });
    const give = (data) => world.createItem({ ...data, map: 1, parent: pack.serial });
    give({ itemId: 0xeed, amount: 500 });
    const blank = give({ itemId: 0xef3, definitionId: 'blank-scroll', amount: 3 });
    const shown = () => state.activeGumps.get(0x41524353);
    const texts = () => shown().g.texts;
    const command = (name) => commands.get(name).run({ state });
    const action = (prefix, values = []) => {
      const { g, cb } = shown();
      const pair = [
        ...g.layout.matchAll(/\{ button \d+ \d+ 4005 4006 1 0 (\d+) \} \{ croppedtext (?:\d+ ){5}(\d+) \}/g),
      ].find((a) => g.texts[+a[2]].startsWith(prefix));
      if (!pair) throw Error(prefix + ' missing in ' + texts().join(' · '));
      const reply = { buttonId: +pair[1], textEntries: values.map((text, i) => ({ text, entryId: i + 1 })) };
      return () => cb(reply);
    };
    const click = (prefix, values) => action(prefix, values)();
    return { m, state, pack, give, blank, shown, texts, command, click, action };
  }
  const a = player('Lune'),
    b = player('Sol');
  const h = houses.place(a.m, { map: 1, x1: 97, x2: 110, y1: 97, y2: 110, z: 0, customizable: true });
  return { a, b, h, world, houses, wards, stage, commands, dayNight, p: stage.projects, c: stage.company };
}

describe('Arcane Stage on the classic protocol', () => {
  it('opens all six windows, protects against stale replies and sends UO effects without negotiation', () => {
    const { a, commands } = setup();
    expect(commands.size).toBe(6);
    for (const id of commands.keys()) {
      a.command(id);
      expect(a.texts().length).toBeGreaterThan(12);
      expect(a.shown().g.layout).not.toContain('tilepicfit');
    }
    expect(a.state.sendSystemMessage).not.toHaveBeenCalled();
    a.command('prism');
    const old = a.action('Project');
    a.command('clockwork');
    old();
    expect(a.state.send).not.toHaveBeenCalled();
    sendGlass(a.m, paneTiles(a.m, newPattern().pane, 12));
    expect(a.state.send.mock.calls.at(-1)[0][0]).toBe(0xc0);
  });
  it('projects a moving nine-pane beam and wakes a real locked fixture only at the aligned hour', () => {
    const { world, h, a, dayNight, stage, p, wards } = setup();
    const it = world.createItem({ map: 1, x: 100, y: 100, z: 0, itemId: 0xc37, movable: false });
    a.state._visibleItems.add(it.serial);
    h.lockdowns.add(it.serial);
    const draft = newPattern();
    draft.effect = 2;
    const at = (h) => paneTiles(a.m, draft.pane, h);
    expect(at(0)).toEqual([]);
    expect(at(12).filter((t) => t[4])).toEqual([[100, 102, 0, 1, 1]]);
    expect(at(8).some((t) => t[4])).toBe(false);
    p.bind(a.m, h, draft, 0, it.serial);
    expect(a.m.mana).toBe(88);
    const now = Date.now();
    dayNight.hour = 8;
    stage.tick(now);
    expect(p.plan(h).glass.charges).toBe(6);
    dayNight.hour = 12;
    stage.tick(now + 1000);
    expect(wards.signals.ready(h, h.wards[0], a.m, now + 2000)).toBe(true);
    expect(p.plan(h).glass.charges).toBe(5);
    stage.tick(now + 60000);
    expect(p.plan(h).glass.charges).toBe(5);
    expect(wards.signals.ready(h, h.wards[0], a.m, now + 60000)).toBe(false);
    expect(() => p.bind(a.m, h, draft, 0, it.serial)).toThrow(/changed/);
    expect(a.m.mana).toBe(88);
  });
  it('only transmits a complete stained-glass footprint over the negotiated effects channel', () => {
    const { a } = setup();
    Object.assign(a.state, {
      nodeUOJsonTransport: true,
      supportsNodeUO: () => true,
      nodeUOFeatures: new Map(),
      sendNodeUOMessage: vi.fn(() => true),
    });
    const tiles = paneTiles(a.m, newPattern().pane, 12);
    sendGlass(a.m, tiles);
    expect(a.state.send).not.toHaveBeenCalled();
    expect(a.state.sendNodeUOMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ kind: 'graphic', stage: { map: 1, tiles } }),
      }),
    );
    a.state.supportsNodeUO = () => false;
    sendGlass(a.m, tiles);
    expect(a.state.send).toHaveBeenCalledOnce();
    expect(a.state.sendNodeUOMessage).toHaveBeenCalledOnce();
  });
  it('binds a Codex dependency to the trial itself, rejecting old slots and impossible schedules', () => {
    const { a, p, h, world, stage, wards } = setup();
    const it = world.createItem({ map: 1, x: 100, y: 100, z: 0, itemId: 0xc37, movable: false });
    h.lockdowns.add(it.serial);
    const guardian = {
      name: 'Light keeper',
      enabled: true,
      effect: 'awaken',
      form: 'sentinel',
      hue: 0,
      targets: [it.serial],
      radius: 7,
      when: 'always',
      audience: 'everyone',
      list: 'owners',
      trial: { question: 'Which colour?', choices: ['Red', 'Amber', 'Blue'], correct: 1, voices: 1 },
    };
    wards.edit(a.m, { houseId: h.id, revision: 0, rules: [guardian] });
    const [seal] = p.seals(a.m, h);
    expect(seal.slot).toBe(1);
    expect(() => p.bind(a.m, h, { ...newPattern(), trigger: 2, period: 1 }, 0)).toThrow(/never occurs/);
    p.bind(a.m, h, newPattern(), 0, 0, seal);
    const now = Date.now();
    stage.tick(now);
    expect(p.plan(h).glass.charges).toBe(6);
    h.wardSeals.set(a.m.serial, 1);
    stage.tick(now + 1000);
    expect(p.plan(h).glass.charges).toBe(5);
    wards.edit(a.m, { houseId: h.id, revision: 1, rules: [{ ...guardian, name: 'Changed' }] });
    h.wardSeals.set(a.m.serial, 1);
    stage.tick(now + 1450000);
    expect(p.plan(h).glass.charges).toBe(5);
    expect(() => p.bind(a.m, h, newPattern(), 1, 0, seal)).toThrow(/trial changed/);
  });
  it('never exports references or permissions and consumes a validated scroll only in its holder’s pack', () => {
    const { a, b, world } = setup();
    const draft = { ...newPattern(), audience: 3, target: 99, charges: 999 };
    const book = scribe(world, a.m, draft);
    expect(a.blank.amount).toBe(2);
    expect(serializeItem(book).letter.glassPattern).toEqual(newPattern());
    expect(patterns(world, a.m)).toEqual([book]);
    expect(() => learn(world, b.m, book.serial)).toThrow();
    expect(() => readPattern({ ...draft, trigger: 10 })).toThrow();
    expect(learn(world, a.m, book.serial)).toEqual(newPattern());
    expect(patterns(world, a.m)).toHaveLength(0);
  });
  it('enforces gallery ownership, guest policy, distance and save/restore across world snapshots', () => {
    const { a, b, p, h, world } = setup();
    a.command('demesne');
    a.click('Paint');
    a.click('Access');
    a.click('Bind');
    const d = p.room(a.m, h);
    expect(d.rooms[0].cells[24]).toBe(1);
    expect(() => p.room(b.m, h)).toThrow();
    h.friends.add(b.m.serial);
    expect(p.room(b.m, h)).toBe(d);
    expect(() => p.editRoom(b.m, h, d, d.revision)).toThrow();
    b.m.x += 4;
    expect(() => p.room(b.m, h)).toThrow();
    expect(() => p.bindRoom(a.m, h, newRooms(), 0)).toThrow();
    a.m._starChart = { ink: 1, lore: 2 };
    a.command('theatre');
    a.click('Save', ['Moon', 'Over the sea']);
    const other = new World();
    restoreWorld(other, JSON.parse(JSON.stringify(snapshotWorld(world))));
    expect(other._arcaneStage.homes[h.id].dimension).toEqual(JSON.parse(JSON.stringify(d)));
    expect(other.mobiles.get(a.m.serial)._starChart.ink).toBe(1);
    expect(other.mobiles.get(a.m.serial)._stagePlay.title).toBe('Moon');
    h.ownerSerial = b.m.serial;
    expect(p.plan(h)).toBeNull();
  });
  it('uses the live shard hour for distillation, then returns mana for exactly three resolved spells', () => {
    const { a, world, dayNight } = setup();
    const ash = a.give({ itemId: 0xf8c, amount: 2 });
    a.command('observatory');
    dayNight.hour = 8;
    a.click('Distil');
    expect(ash.amount).toBe(2);
    dayNight.hour = 12;
    a.click('Distil');
    expect(ash.amount).toBe(1);
    expect(a.m.mana).toBe(96);
    a.click('Attune');
    a.m.mana = 50;
    for (let i = 0; i < 5; i++) world.events.emit('spell:resolved', { player: a.m });
    expect(a.m.mana).toBe(56);
    expect(a.m._starChart.ink).toBe(0);
  });
  it('separates the two ages, updates the partner and only grants the co-op reward once', () => {
    const { a, b, c, stage } = setup();
    a.command('epochs');
    a.click('Invite');
    b.command('epochs');
    b.click('Enter');
    stage.tick();
    const session = c.current(a.m);
    expect(c.current(b.m)).toBe(session);
    expect(() => c.change(session, b.m, 0)).toThrow();
    expect(() => c.change(session, a.m, 'open')).toThrow();
    b.click('Signal');
    stage.tick();
    expect(a.texts()).toContain(session.hint);
    for (const i of [0, 1]) for (let n = 0; n < session.goals[i]; n++) a.click(i ? 'Rotate II' : 'Rotate I ');
    stage.tick();
    b.click('Open the cache');
    expect(session.solved).toBe(true);
    expect(a.m._starChart.ink).toBe(1);
    expect(b.m._starChart.ink).toBe(1);
    expect(() => c.change(session, b.m, 'open')).toThrow();
    b.click('Leave');
    stage.tick();
    expect(c.current(a.m)).toBeUndefined();
  });
  it('sells one immutable ticket on admission, advances dialogue and releases both seats', () => {
    const { a, b, c, world, stage } = setup();
    a.command('theatre');
    const script = ['Sea glass', 'A ship rises from the fog.'];
    a.click('Ticket', script);
    a.click('Invite', script);
    const show = c.current(a.m);
    b.command('theatre');
    b.click('Reserve');
    expect(goldBalance(world, b.m)).toBe(500);
    a.m._stagePlay.price = 3;
    const start = a.action('Raise');
    start();
    start();
    expect(goldBalance(world, b.m)).toBe(495);
    expect(goldBalance(world, a.m)).toBe(505);
    stage.tick(show.started + 1000);
    expect(b.texts().join(' ')).toContain(script[1]);
    stage.tick(show.started + 7000);
    expect(show.act).toBe(1);
    stage.tick(show.started + 14000);
    expect(show.act).toBe(2);
    stage.tick(show.started + 21000);
    expect(c.current(b.m)).toBeUndefined();
  });
});
