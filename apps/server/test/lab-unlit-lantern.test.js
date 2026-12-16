import { afterEach, describe, expect, it, vi } from 'vitest';
import * as protocol from '@uo/protocol';
import { buildDropReq, buildGumpResponse, buildLiftReq, buildUseReq } from '../../client/src/net/outgoing.js';
import { World } from '../src/world/world.js';
import { snapshotWorld, restoreWorld } from '../src/world/persistence.js';
import { childrenOf } from '../src/world/items.js';
import { killMobile, resurrectMobile } from '../src/corpse.js';
import { HouseRegistry } from '../src/systems/housing/houses.js';
import { CommandRegistry } from '../src/net/commands.js';
import { Stage } from '../src/net/net-state.js';
import { buildHandlers, gumps } from '../src/net/handlers.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import { prepareTown, zoneFor } from '../src/lab/green-acres.js';
import { createLabRuntime } from '../src/lab/runtime.js';
import { installLantern } from '../src/lab/unlit-lantern.js';
import { bridgeStart, installBritain } from '../src/lab/britain-lantern.js';
import { resolveStep } from '../src/world/movement.js';
import { landProvider } from '../src/world/land-provider.js';
import { MonsterRegistry } from '../src/world/monsters.js';
import { AIScheduler } from '../src/world/ai.js';
import { DayNightCycle } from '../src/day-night.js';
import { resolveItemType } from '../src/world/item-types.js';
import * as items from '../src/world/items.js';
import monsters from '../../scripts/src/data/config/monsters.json';
import aggressive from '../../scripts/src/npcs/ai/aggressive.js';
import healer from '../../scripts/src/npcs/vendors/healer.js';
import vendor from '../../scripts/src/npcs/vendors/vendor.js';

const QUEST = 0x4c414e54;
const GUIDE = 0x474d4c42;
const packets = buildHandlers();
afterEach(() => vi.unstubAllEnvs());

function town(saved) {
  vi.stubEnv('UO_LAB_CHILD', '1');
  const world = new World();
  if (saved) restoreWorld(world, JSON.parse(JSON.stringify(saved)));
  const ctx = {
    world,
    protocol,
    items: { childrenOf },
    connections: new Set(),
    commands: new CommandRegistry(),
    houses: new HouseRegistry().attachWorld(world),
    systems: {},
    game: createScriptGameApi({ world, protocol }),
    scriptRuntime: { api: { gumps } },
  };
  ctx.laboratory = createLabRuntime(ctx);
  ctx.laboratory.layout = 'town';
  if (!saved) prepareTown(ctx, 'town', null);
  const finn = [...world.mobiles.values()].find((m) => m.kind === 'moonwell-lamplighter');
  ctx.laboratory.lamplighter = finn.serial;
  ctx.laboratory.lantern = installLantern(ctx);
  const all = () => [...world.items.values()];
  const chest = all().find((i) => i.data?.unlitLantern === 'chest');
  const post = all().find((i) => i.data?.unlitLantern === 'post');
  function connect(name) {
    let m = [...world.mobiles.values()].find((m) => m.accountName === name);
    if (!m) {
      m = world.createMobile({ ...zoneFor('lamps'), name });
      m.accountName = name;
      m.isPlayer = true;
      world.createItem({ itemId: 0xe75, layer: 21, parent: m.serial, gumpId: 0x3c });
    }
    const state = {
      ctx,
      mobile: m,
      account: { username: name, accessLevel: 'Player' },
      stage: Stage.InWorld,
      _visibleItems: new Set([post.serial]),
      _visibleMobiles: new Set([finn.serial]),
      send: vi.fn(),
      sendSystemMessage: vi.fn(),
      openContainers: new Set(),
    };
    m.client = state;
    ctx.connections.add(state);
    world.markMobileOnline(m);
    const pack = [...childrenOf(world, m.serial)].find((it) => it.layer === 21);
    const use = (it) => packets[0x06](state, buildUseReq(it.serial));
    const press = (buttonId, gumpSerial = QUEST) =>
      packets[0xb1](state, buildGumpResponse({ serverSerial: m.serial, gumpSerial, buttonId }));
    const go = (id) => ctx.game.mobile.move(m, zoneFor(id));
    const held = (itemId) => [...childrenOf(world, pack.serial)].filter((it) => it.itemId === itemId);
    return { m, state, use, press, go, held, pack };
  }
  return { ctx, world, all, chest, post, finn, connect };
}

function britain(saved) {
  const scene = town(saved);
  const { ctx, world } = scene;
  const shops = new Map();
  Object.assign(ctx, {
    ai: new AIScheduler(world, {}),
    monsters: new MonsterRegistry(),
    dayNight: new DayNightCycle(world),
  });
  ctx.monsters.register(monsters.find((m) => m.definitionId === 'skeleton'));
  const api = {
    ...ctx,
    ctx,
    items,
    itemTypes: { resolve: resolveItemType },
    combat: {},
    spawner: {},
    vendors: { register: (binding) => shops.set(binding.vendorSerial, binding) },
    corpse: { resurrectMobile },
    log: vi.fn(),
  };
  for (const register of [healer, vendor, aggressive]) register(api);
  if (saved) installBritain(ctx, true);
  const start = () => {
    const a = scene.connect('Alia');
    if (!saved) ctx.commands.dispatch('gmland britain', { sender: a.m, state: a.state, world });
    else ctx.laboratory.prepareLogin(a.m);
    const byName = (name) => [...world.mobiles.values()].find((m) => m.name === name);
    const lamp = [...world.items.values()].find((it) => it.data?.britainWatch);
    const tick = (mob) => {
      const { behavior, state } = ctx.ai.bindings.get(mob.serial);
      ctx.ai.behaviors
        .get(behavior)
        .tick({ world, now: 50000, broadcastMove: vi.fn(), broadcastSpeech: vi.fn() }, mob, state);
      return state;
    };
    expect(lamp, JSON.stringify(a.state.sendSystemMessage.mock.calls)).toBeDefined();
    return {
      ...a,
      tick,
      lamp,
      ctx,
      world,
      merchant: shops.get(byName('Ida')?.serial),
      medic: byName('Hale'),
      elian: byName('Elian the Lamplighter'),
      guard: world.mobiles.get(lamp.data.britainWatch.guard),
      box: world.items.get(lamp.data.britainWatch.chest),
    };
  };
  return { ...scene, start };
}

describe('The Unlit Lantern in disposable Trammel', () => {
  it('can enter through Mira without a typed command and recovers from missing services', () => {
    const { ctx, world, connect } = britain();
    const a = connect('Walker');
    a.go('gate');
    const mira = [...world.mobiles.values()].find((m) => m.kind === 'moonwell-guide');
    const factory = ctx.spawnFactory;
    ctx.spawnFactory = (w, kind, pos) => (kind === 'healer' ? null : factory(w, kind, pos));
    const before = [world.items.size, world.mobiles.size];
    expect(() => installBritain(ctx)).toThrow(/healer/);
    expect([world.items.size, world.mobiles.size]).toEqual(before);
    ctx.spawnFactory = factory;
    a.use(mira);
    expect(a.state.activeGumps.get(GUIDE).buttons.has(67)).toBe(true);
    a.press(67, GUIDE);
    expect(a.m).toMatchObject(bridgeStart);
    expect([...world.mobiles.values()].filter((m) => m.name === 'Ida')).toHaveLength(1);
  });

  it('only installs by explicit choice, spawns real services, and checks the sentry on use and reply', () => {
    const scene = britain();
    expect(installBritain(scene.ctx, true)).toBeNull();
    vi.stubEnv('UO_LAB_CHILD', '0');
    expect(installBritain(scene.ctx)).toBeNull();
    vi.stubEnv('UO_LAB_CHILD', '1');
    const { m, state, elian, ctx, world, guard, box, lamp, merchant, medic, use, press, held, tick } =
      scene.start();
    expect(m).toMatchObject(bridgeStart);
    expect(ctx.dayNight.weatherKind).toBe(protocol.WeatherKind.Rain);
    expect(ctx.dayNight.hourOfDay()).toBeCloseTo(23, 1);
    expect(medic.vendorKind).toBe('healer');
    expect(merchant.listStock().some((row) => row.itemId === 0xe21)).toBe(true);
    use(elian);
    press(1);
    use(lamp);
    press(1);
    expect(held(0xeed).map((it) => it.amount)).toEqual([30]);
    ctx.game.mobile.move(m, { ...bridgeStart, x: 1386, y: 1623, z: 30 });
    use(box);
    expect(state.sendSystemMessage).toHaveBeenLastCalledWith(expect.stringContaining('keeper sees you'));
    expect(tick(guard).targetSerial).toBe(m.serial);
    m.flags |= 0x80;
    expect(tick(guard).targetSerial).toBe(0);
    use(box);
    m.flags &= ~0x80;
    press(2);
    expect(held(0xe2d)).toHaveLength(0);
    killMobile(world, guard, m);
    use(box);
    press(2);
    expect(held(0xe2d)).toHaveLength(1);
    expect(lamp.light).toBe(0);
  });

  it('keeps the shop and healer on station after a restart without disabling their service AI', () => {
    const first = britain().start();
    const ida = first.world.mobiles.get(first.merchant.vendorSerial);
    first.ctx.game.mobile.move(ida, bridgeStart);
    first.ctx.game.mobile.move(first.medic, bridgeStart);
    const restored = britain(snapshotWorld(first.world)).start();
    const trader = restored.world.mobiles.get(restored.merchant.vendorSerial);
    expect(trader).toMatchObject({ x: 1419, y: 1625, homeRange: 0 });
    expect(restored.medic).toMatchObject({ x: 1420, y: 1627, homeRange: 0 });
    const step = vi.spyOn(restored.ctx.ai, 'stepMobile');
    restored.tick(trader);
    restored.tick(restored.medic);
    expect(step).not.toHaveBeenCalled();
    expect(restored.merchant.listStock().length).toBeGreaterThan(0);
  });

  it('buys supplies, slips around the keeper, retains the lens through death and reload, then lights the shared bridge', () => {
    const { ctx, world, m, state, pack, use, press, held, elian, guard, merchant, box, medic, tick } =
      britain().start();
    use(elian);
    press(1);
    const bandage = merchant.listStock().find((entry) => entry.itemId === 0xe21);
    merchant.onBuy(state, [{ serial: bandage.serial, amount: 2 }]);
    expect(held(0xe21)[0]).toMatchObject({ amount: 2 });
    expect(held(0xeed)[0].amount).toBeLessThan(30);
    const walk = (x, y) => {
      while (m.x !== x || m.y !== y) {
        const nx = m.x + Math.sign(x - m.x),
          ny = m.y + Math.sign(y - m.y);
        const z = resolveStep(1, m.x, m.y, m.z, nx, ny);
        expect(z, 'Blocked at ' + nx + ', ' + ny).not.toBeNull();
        ctx.game.mobile.move(m, { x: nx, y: ny, z, map: 1 });
        expect(tick(guard).targetSerial).toBe(0);
      }
    };
    if (landProvider.landAt(1, 1406, 1626)) {
      walk(1392, 1626);
      walk(1392, 1619);
      walk(1386, 1619);
      walk(1386, 1620);
      expect(m.z).toBe(30);
    } else ctx.game.mobile.move(m, { x: 1386, y: 1620, z: 30, map: 1 });
    use(box);
    press(2);
    const lens = held(0xe2d)[0];
    expect(lens).toMatchObject({ blessed: true, movable: false });
    const body = m.body;
    const corpse = killMobile(world, m);
    expect(m.ghost).toBe(true);
    expect(held(0xe2d)).toEqual([lens]);
    const route = (reverse) => {
      if (!landProvider.landAt(1, 1406, 1626)) {
        ctx.game.mobile.move(m, reverse ? { x: 1386, y: 1620, z: 30, map: 1 } : bridgeStart);
        return;
      }
      const path = [
        [1386, 1620],
        [1386, 1619],
        [1392, 1619],
        [1392, 1626],
        [1418, 1626],
      ];
      for (const [x, y] of reverse ? path.reverse() : path) walk(x, y);
    };
    route(false);
    tick(medic);
    expect(m.ghost).toBeFalsy();
    expect(m.body).toBe(body);
    route(true);
    use(corpse);
    expect(state.openContainers.has(corpse.serial)).toBe(true);
    for (const item of [...childrenOf(world, corpse.serial)]) {
      if (![0xeed, 0xe21].includes(item.itemId)) continue;
      packets[0x07](state, buildLiftReq(item.serial, item.amount));
      expect(state.heldItem?.serial).toBe(item.serial);
      packets[0x08](state, buildDropReq(item.serial, 85, 50, 0, 0, pack.serial));
      expect(item.parent).toBe(pack.serial);
    }
    route(false);
    const cost = items.totalGold(world, pack.serial);
    expect(cost).toBeGreaterThan(0);
    const offer = merchant.listSellable().find((row) => row.itemId === 0xe21);
    merchant.onSell(state, [{ serial: held(0xe21)[0].serial, amount: 1 }]);
    expect(items.totalGold(world, pack.serial)).toBe(cost + offer.price);
    expect(held(0xe21)[0].amount).toBe(1);
    const next = britain(snapshotWorld(world));
    const b = next.start();
    expect(b.m).toMatchObject(bridgeStart);
    expect(b.held(0xe2d)[0].serial).toBe(lens.serial);
    const viewer = next.connect('Observer');
    next.ctx.game.mobile.move(viewer.m, bridgeStart);
    viewer.state._visibleItems.add(b.lamp.serial);
    b.use(b.elian);
    b.press(3);
    b.press(3);
    expect(b.lamp).toMatchObject({ itemId: 0xb20, light: 1 });
    expect(viewer.state.send).toHaveBeenCalledWith(protocol.worldItemSA({ ...b.lamp, flags: 0 }));
    expect(b.held(0xa22)).toHaveLength(1);
    const c = britain(snapshotWorld(next.world)).start();
    c.use(c.lamp);
    c.press(3);
    expect(c.held(0xa22)).toHaveLength(1);
    expect(c.held(0xe2d)).toHaveLength(0);
    expect(c.m.body).toBe(body);
    expect(c.m.ghost).toBeFalsy();
    expect(items.totalGold(c.world, c.pack.serial)).toBe(cost + offer.price);
    expect(c.held(0xe21)[0].amount).toBe(1);
    expect(c.m.gameSystems.britainWatch.stage).toBe('complete');
    expect(c.m.gameSystems.unlitLantern).toBeUndefined();
  });
});

describe('The Unlit Lantern', () => {
  it('only adds a single set of props in a GM Land town and leaves placed items intact', () => {
    const { ctx, post, chest, all, world } = town();
    expect(post).toMatchObject({ x: 5779, y: 1174, itemId: 0xb21, light: 0 });
    expect(chest).toMatchObject({ x: 5738, y: 1172, itemId: 0xe42, movable: false });
    const count = all().length;
    expect(installLantern(ctx).changed).toBe(false);
    expect(all()).toHaveLength(count);
    world.destroyItem(chest.serial);
    const crate = world.createItem({ x: chest.x, y: chest.y, z: 0, map: 1, itemId: 0x9a9 });
    expect(installLantern(ctx).changed).toBe(true);
    expect(all().find((i) => i.data?.unlitLantern === 'chest')?.x).not.toBe(crate.x);
    expect(world.items.get(crate.serial)).toBe(crate);
    ctx.laboratory.layout = 'field';
    expect(installLantern(ctx)).toBeNull();
    ctx.laboratory.layout = 'town';
    vi.stubEnv('UO_LAB_CHILD', '0');
    expect(installLantern(ctx)).toBeNull();
  });

  it('uses standard UO interactions for Players and broadcasts real light to observers, once per character', () => {
    const { ctx, finn, post, chest, connect } = town();
    const alice = connect('Alice'),
      bob = connect('Bob'),
      far = connect('Far');
    for (const { state } of [bob, far])
      Object.assign(state, {
        nodeUOJsonTransport: true,
        supportsNodeUO: (id) => id === 'effects.structured',
        nodeUOFeatures: new Map([['effects.structured', 1]]),
        sendNodeUOMessage: vi.fn(() => true),
      });
    far.state._visibleItems.clear();
    alice.use(finn);
    expect(alice.state.activeGumps.get(GUIDE).buttons.has(66)).toBe(true);
    alice.press(66, GUIDE);
    expect([0xb0, 0xdd]).toContain(alice.state.send.mock.calls.at(-1)[0][0]);
    expect(alice.state.activeGumps.get(QUEST).buttons.has(1)).toBe(true);
    alice.press(1);
    alice.go('crypt');
    alice.use(chest);
    alice.press(2);
    alice.press(2);
    expect(alice.held(0x1f19)).toHaveLength(1);
    alice.go('lamps');
    alice.use(finn);
    alice.press(3);
    alice.press(3);
    alice.use(post);
    expect(alice.state.activeGumps.get(QUEST).buttons.has(3)).toBe(false);
    expect(alice.held(0x1f19)).toHaveLength(0);
    expect(alice.held(0xa22)).toHaveLength(1);
    expect(post).toMatchObject({ itemId: 0xb20, artId: 0xb20, light: 1 });
    const lit = protocol.worldItemSA({ ...post, flags: 0 });
    expect(bob.state.send).toHaveBeenCalledWith(lit);
    expect(alice.state.send.mock.calls.some(([packet]) => packet[0] === 0xc0)).toBe(true);
    expect(bob.state.sendNodeUOMessage).toHaveBeenCalledOnce();
    expect(bob.state.sendNodeUOMessage.mock.calls[0][0].payload.sceneCue).toEqual({
      kind: 'lantern',
      serial: post.serial,
      map: post.map,
    });
    expect(far.state.sendNodeUOMessage).not.toHaveBeenCalled();
    alice.use(finn);
    expect(alice.state.activeGumps.get(GUIDE).buttons.has(66)).toBe(true);
    expect(far.state.send).not.toHaveBeenCalled();
    expect(bob.held(0xa22)).toHaveLength(0);
    bob.use(post);
    bob.press(1);
    bob.go('crypt');
    bob.use(chest);
    bob.press(2);
    bob.go('lamps');
    bob.use(post);
    bob.press(3);
    expect(bob.held(0xa22)).toHaveLength(1);
    expect(ctx.laboratory.lantern.changed).toBe(true);
  });

  it('preserves the ember across actual death, resurrection and world restore, and remembers the reward', () => {
    const first = town();
    const a = first.connect('Walker');
    a.use(first.post);
    a.press(1);
    a.go('crypt');
    a.use(first.chest);
    a.press(2);
    const ember = a.held(0x1f19)[0];
    expect(ember).toMatchObject({ blessed: true, movable: false });
    killMobile(first.world, a.m);
    expect(a.m.ghost).toBe(true);
    expect(a.held(0x1f19)).toEqual([ember]);
    a.go('lamps');
    a.use(first.post);
    expect(a.state.sendSystemMessage).toHaveBeenLastCalledWith(expect.stringContaining('healer'));
    resurrectMobile(first.world, a.m);
    const second = town(snapshotWorld(first.world));
    const b = second.connect('Walker');
    second.ctx.laboratory.lantern.reminder(b.state);
    expect(b.state.sendSystemMessage).toHaveBeenCalledWith(expect.stringContaining('east to Finn'));
    expect(b.held(0x1f19)[0].serial).toBe(ember.serial);
    b.use(second.post);
    b.press(3);
    const third = town(snapshotWorld(second.world));
    const c = third.connect('Walker');
    expect(third.post).toMatchObject({ itemId: 0xb20, light: 1 });
    expect(third.ctx.laboratory.lantern.changed).toBe(false);
    c.use(third.post);
    c.press(3);
    expect(c.held(0xa22)).toHaveLength(1);
    expect(c.held(0x1f19)).toHaveLength(0);
  });

  it('rechecks distance, session and the exact ember at reply time and recovers a missing item', () => {
    const { ctx, post, chest, connect, world } = town();
    const a = connect('Alwen');
    a.go('crypt');
    a.use(chest);
    expect(a.state.activeGumps.get(QUEST).buttons.has(2)).toBe(false);
    a.go('lamps');
    a.use(post);
    a.go('crypt');
    a.press(1);
    expect(a.m.gameSystems?.unlitLantern).toBeUndefined();
    const command = () => ctx.commands.dispatch('gmland lantern', { state: a.state, sender: a.m, world });
    command();
    a.press(1);
    a.go('crypt');
    command();
    a.press(2);
    command();
    world.destroyItem(a.held(0x1f19)[0].serial);
    a.press(3);
    expect(a.held(0xa22)).toHaveLength(0);
    a.go('crypt');
    a.use(chest);
    a.press(2);
    expect(a.held(0x1f19)).toHaveLength(1);
    a.go('lamps');
    a.use(post);
    connect('Alwen');
    a.press(3);
    expect(a.held(0xa22)).toHaveLength(0);
    expect(post.light).toBe(0);
  });
});
