import { it, expect, vi, afterEach } from 'vitest';
import { seasonChange } from '@uo/protocol';
import { World } from '../src/world/world.js';
import { restoreWorld, snapshotWorld } from '../src/world/persistence.js';
import { createRegionalScenes } from '../src/systems/regional-scenes.js';
import { createSceneSender } from '../src/systems/living-scenes.js';
import { calendarAt, calendarRequest } from '../src/systems/realm-calendar.js';
import { CommandRegistry } from '../src/net/commands.js';
import { createLivingPlaces } from '../src/systems/living-places.js';
import { createLivingWorld } from '../src/systems/living-world.js';
import { startRegionTracker } from '../src/systems/region-tracker.js';
import { createWildlife } from '../src/systems/realm-wildlife.js';
import { districtOutcome, relief, recoverDistricts } from '../src/systems/realm-recovery.js';
import { directEvent, eventPlan } from '../src/systems/event-direction.js';
import { registerLabRoutes } from '../src/admin/gm-land-routes.js';
const origin = { map: 1, x: 5760, y: 1152, z: 0 };
const now = 1800000000000;
const calendar = { start: 3, minutes: 1, regions: [], fauna: true };
const set = { op: 'set', calendar };
function setup() {
  const world = new World();
  const ctx = {
    world,
    laboratory: {},
    dayNight: { hourOfDay: () => 12 },
    spawnFactory: (w, kind, p) => w.createMobile({ ...p, kind, body: 17, hp: 100 }),
  };
  ctx.regionalScenes = createRegionalScenes(ctx);
  const m = world.createMobile({ ...origin, name: 'Sera', hp: 50 });
  m.isPlayer = true;
  const state = (m.client = {
    ctx,
    mobile: m,
    send: vi.fn(),
    sendSystemMessage: vi.fn(),
    nodeUOJsonTransport: true,
    nodeUOFeatures: new Map([['world.environment', 1]]),
    supportsNodeUO: (id) => id === 'world.environment',
    sendNodeUOMessage: vi.fn(() => true),
    _visibleMobiles: new Set(),
    _visibleItems: new Set(),
  });
  world.markMobileOnline(m);
  return { ctx, world, m, state };
}
afterEach(() => vi.useRealTimers());
it('keeps climate disabled by default, times regions and refreshes only negotiated viewers', () => {
  const { ctx, world, m, state } = setup(),
    sender = createSceneSender(ctx);
  sender.tick(now);
  expect(state.sendNodeUOMessage).not.toHaveBeenCalled();
  calendarRequest(world, set, now);
  expect(calendarAt(world, m, now + 60000).index).toBe(0);
  sender.tick(now);
  sender.tick(now + 100);
  expect(state.sendNodeUOMessage).toHaveBeenCalledTimes(1);
  calendarRequest(
    world,
    { op: 'set', calendar: { ...calendar, regions: [{ ...origin, radius: 5, season: 1 }] } },
    now + 1000,
  );
  expect(calendarAt(world, m, now + 1000)).toEqual({ index: 1, at: 0, span: 0 });
  expect(calendarAt(world, { ...origin, map: 2 }, now)).toBeUndefined();
  sender.tick(now + 1000);
  expect(state.sendNodeUOMessage).toHaveBeenCalledTimes(2);
  calendarRequest(world, { op: 'set', calendar: null });
  sender.tick(now + 2000);
  sender.tick(now + 3000);
  expect(state.sendNodeUOMessage).toHaveBeenCalledTimes(3);
  state.supportsNodeUO = () => false;
  calendarRequest(world, set, now);
  sender.tick(now + 4000);
  expect(state.sendNodeUOMessage).toHaveBeenCalledTimes(3);
});
it('uses a separate live confirmation and never stores an invalid calendar', async () => {
  const { ctx, world } = setup(),
    routes = [],
    session = { accessLevel: 'Admin' };
  registerLabRoutes(routes, ctx, { saveDir: 'unused', scriptsDir: 'unused' });
  const { run } = routes.find((r) => r.path.endsWith('/calendar'));
  const body = { target: 'main', ...set };
  expect((await run({ session, body })).error).toMatch(/confirmation/);
  body.confirm = 'APPLY CALENDAR';
  expect((await run({ session: { accessLevel: 'GM' }, body })).error).toMatch(/Admin/);
  expect((await run({ session, body })).calendar.start).toBe(3);
  expect(() => calendarRequest(world, { ...set, calendar: { ...calendar, minutes: -1 } })).toThrow();
  expect(calendarRequest(world, { op: 'read' }).calendar.durationMs).toBe(60000);
});
it('stages wildlife only for viewers, reuses actor slots and leaves owned mobiles alone', () => {
  const { ctx, world, m } = setup(),
    tick = createWildlife(ctx, true);
  calendarRequest(world, set, now);
  tick(now);
  const slots = () => Object.values(world._livingWorld.wayside ?? {});
  expect(slots()).toHaveLength(3);
  const before = slots().map((s) => s.serial);
  tick(now + 1500);
  expect(slots().map((s) => s.serial)).toEqual(before);
  ctx.dayNight.hourOfDay = () => 23;
  tick(now + 4000);
  expect(slots().map((s) => s.role)).toEqual(['bat', 'guard']);
  const bat = world.mobiles.get(slots()[0].serial);
  bat.controlMaster = m.serial;
  m.client = null;
  world.sectors.removeMobile(m);
  tick(now + 6500);
  expect(slots()).toHaveLength(0);
  expect(world.mobiles.has(bat.serial)).toBe(true);
});
it('persists occupation, protects quest items and opens the holiday after exactly 20 logs', () => {
  const { world, ctx, m } = setup();
  const d = districtOutcome(ctx, origin, false, now);
  const copy = new World();
  restoreWorld(copy, JSON.parse(JSON.stringify(snapshotWorld(world))));
  expect(copy._livingWorld.districts[0].phase).toBe('occupied');
  const bag = world.createItem({ itemId: 0xe75, parent: m.serial, layer: 21, gumpId: 0x3c });
  const special = world.createItem({ itemId: 0x1bdd, parent: bag.serial, amount: 20 });
  special.questItem = true;
  const logs = world.createItem({ itemId: 0x1bdd, parent: bag.serial, amount: 25 });
  relief(ctx, m, true, now);
  expect(logs.amount).toBe(25);
  recoverDistricts(ctx, now + 31000);
  expect(d.phase).toBe('repair');
  for (let i = 0; i < 5; i++) relief(ctx, m, true, now + 32000);
  expect(special.amount).toBe(20);
  expect(logs.amount).toBe(5);
  expect(d.phase).toBe('festival');
  recoverDistricts(ctx, now + 130000);
  expect(world._livingWorld.districts).toHaveLength(0);
});
it.each([true, false])('decides a real raid from the active summons, defended=%s', (win) => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  const { ctx, world, state } = setup();
  const plan = {
    origin,
    title: 'Watch',
    steps: [
      { kind: 'raid', dx: 7, at: 0, duration: 5 },
      { kind: 'decision', at: 2 },
      { kind: 'outcome', at: 2 },
      { kind: 'herald', at: 3, text: 'Held', when: 'win' },
      { kind: 'herald', at: 3, text: 'Lost', when: 'loss' },
    ],
  };
  directEvent(ctx, { op: 'start', plan });
  const wave = [...world.mobiles.values()].filter((m) => !m.isPlayer);
  expect(wave).toHaveLength(2);
  for (const orc of wave) {
    if (win) orc.hp = 0;
    world.destroyMobile(orc.serial);
  }
  vi.advanceTimersByTime(3100);
  expect(directEvent(ctx, { op: 'status' })).toMatchObject({ branch: win ? 'win' : 'loss', skipped: 1 });
  expect(state.sendSystemMessage).toHaveBeenLastCalledWith(win ? 'Held' : 'Lost');
  vi.advanceTimersByTime(2000);
  expect(world._livingWorld.districts[0].phase).toBe(win ? 'festival' : 'occupied');
});
it('rejects late raid checks and removes only rehearsal consequences on stop', () => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  const { ctx, world } = setup();
  const plan = {
    origin,
    title: 'Night watch',
    steps: [
      { kind: 'raid', at: 0, duration: 2 },
      { kind: 'decision', at: 2 },
    ],
  };
  expect(() => eventPlan(plan)).toThrow(/during a raid/);
  plan.steps = [
    { kind: 'decision', test: 'crowd', minimum: 1, at: 0 },
    { kind: 'outcome', at: 0 },
  ];
  expect(directEvent(ctx, { op: 'start', plan }).branch).toBe('win');
  directEvent(ctx, { op: 'stop' });
  expect(world._livingWorld.districts).toHaveLength(0);
});

it('clears ongoing rehearsals before releasing the region service at shutdown', () => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  const { ctx } = setup();
  ctx.commands = new CommandRegistry();
  ctx.systems = {};
  const places = createLivingPlaces(ctx, true);
  const plan = {
    origin,
    title: 'Closing time',
    steps: [
      { kind: 'rain', at: 0 },
      { kind: 'raid', at: 0, dx: 8, duration: 20 },
    ],
  };
  directEvent(ctx, { op: 'start', plan });
  const regions = ctx.regionalScenes;
  expect(regions.list()).toHaveLength(1);
  places.dispose();
  expect(directEvent(ctx, { op: 'stop' }).active).toBe(false);
  expect(regions.list()).toHaveLength(0);
  expect(ctx.world.mobiles.size).toBe(1);
  expect(vi.getTimerCount()).toBe(0);
});
it('quotes the same levy to the town panel and the shop and keeps the home anchor', () => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  const { ctx, world, m } = setup();
  const api = createLivingWorld(ctx);
  const vendor = world.createMobile({ ...origin, x: origin.x + 1, body: 400, name: 'Gwen', hp: 30 });
  vendor.vendorKind = 'blacksmith';
  const d = districtOutcome(ctx, { ...origin, x: origin.x + 20 }, false, now);
  const shop = api.quote(vendor, m, [{ price: 100 }], now);
  const profile = api.town(m, vendor.serial, now).profile;
  expect(profile?.levy).toBe(8);
  expect(shop[0].price).toBe(108);
  expect(api.restock(vendor)).toBeCloseTo(0.65);
  recoverDistricts(ctx, now + 32000);
  const job = api.routine(vendor, now + 32000);
  expect(job.mode).toBe('rebuild');
  expect(job.facing).toBeGreaterThanOrEqual(0);
  expect(Math.abs(job.destination.x - vendor.x)).toBeLessThan(16);
  d.phase = 'festival';
  expect(api.town(m, vendor.serial, now + 33000).profile.levy).toBe(0);
  expect(api.restock(vendor)).toBe(1.25);
  api.dispose();
});

it('sends only standard 0xBC transitions to unextended clients, restoring the shard palette on disable', () => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  const { world, state, m } = setup();
  let tick;
  m._lastRegion = 'Yew';
  const top = { name: 'Yew' };
  const regions = { at: () => [top] };
  const protocol = { seasonChange };
  startRegionTracker({
    world,
    regions,
    protocol,
    dayNight: { season: 2 },
    scheduler: {
      every: (k, ms, fn) => {
        tick = fn;
        return {};
      },
    },
  });
  calendarRequest(world, set, now);
  tick();
  expect(state.send).not.toHaveBeenCalled();
  state.nodeUOJsonTransport = false;
  tick();
  tick();
  vi.setSystemTime(now + 61000);
  tick();
  calendarRequest(world, { op: 'set', calendar: null });
  tick();
  tick();
  top.season = 4;
  tick();
  tick();
  delete top.season;
  tick();
  expect(state.send.mock.calls.map(([p]) => [...p])).toEqual([
    [0xbc, 3, 1],
    [0xbc, 0, 1],
    [0xbc, 2, 1],
    [0xbc, 4, 1],
    [0xbc, 2, 1],
  ]);
});
