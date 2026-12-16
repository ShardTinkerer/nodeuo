import { it, expect, vi, afterEach } from 'vitest';
import { World } from '../src/world/world.js';
import { landProvider } from '../src/world/land-provider.js';
import { snapshotWorld, restoreWorld } from '../src/world/persistence.js';
import { CommandRegistry } from '../src/net/commands.js';
import { preset } from '../src/admin/director-events.js';
import { startBoatSystem } from '../src/systems/boats.js';
import {
  watchPier,
  watchMenu,
  watchAction,
  approachStart,
  approachPath,
} from '../src/systems/harbour-watch.js';
import { createTides, tideAction } from '../src/systems/haunted-tide.js';
import { advance, launch, vessel, retire, tideLedger } from '../src/systems/tide-route.js';
import { eventPlan, directEvent, suspendDirection } from '../src/systems/event-direction.js';
import { createRegionalScenes } from '../src/systems/regional-scenes.js';
import { createSceneSender } from '../src/systems/living-scenes.js';
const now = 1800000000000;
function fixture(snapshot) {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  const world = new World();
  if (snapshot) restoreWorld(world, snapshot);
  const send = vi.fn();
  const ctx = {
    world,
    landProvider,
    commands: new CommandRegistry(),
    scriptRuntime: { api: { gumps: { send } } },
    dayNight: { hourOfDay: () => 12 },
  };
  ctx.boats = startBoatSystem({ ...ctx, scheduler: { every: () => ({ cancel() {} }) } });
  ctx.regionalScenes = createRegionalScenes(ctx);
  function player(x = 1481, y = 1764, existing) {
    const m = existing ?? world.createMobile({ ...watchPier, x, y, hp: 80, body: 400, name: 'Faye' });
    m.isPlayer = true;
    m.client = {
      ctx,
      mobile: m,
      send: vi.fn(),
      sendSystemMessage: vi.fn(),
      _visibleItems: new Set(),
      _visibleMobiles: new Set(),
      sendNodeUOMessage: vi.fn(() => true),
    };
    world.markMobileOnline(m);
    if (!existing) world.createItem({ itemId: 0xe75, parent: m.serial, layer: 21 });
    return m;
  }
  const start = () => launch(ctx, approachStart, 'watch', approachPath, now + 300000, now);
  return { world, ctx, send, player, start };
}
afterEach(() => vi.useRealTimers());
it('previews the fixed route, reports progress and rejects invalid scores', () => {
  const plan = preset(5);
  expect(eventPlan(plan).origin).toEqual(watchPier);
  const s = plan.steps[0];
  for (const steps of [[{ ...s, duration: 44 }], [{ ...s, dy: 2 }], [s, s]])
    expect(() => eventPlan({ ...plan, steps })).toThrow();
  expect(() => eventPlan({ ...plan, origin: { ...watchPier, map: 0 } })).toThrow();
  const { ctx, world, player } = fixture();
  const m = player();
  const result = directEvent(ctx, { op: 'start', plan });
  expect(result.watch).toEqual({ lit: 0, phase: 'Waiting' });
  watchAction(world, m, 'light-0');
  expect(directEvent(ctx, { op: 'status' }).watch.lit).toBe(1);
  directEvent(ctx, { op: 'stop' });
  expect(world.items.size).toBe(1);
  expect(world.mobiles.size).toBe(1);
  expect(ctx.regionalScenes.list()).toEqual([]);
});
it('rolls back the ship, cast and earlier posts when a location is occupied', () => {
  const { world, start } = fixture();
  const obstruction = world.createItem({ ...watchPier, x: 1484, y: 1770, itemId: 0xb20, movable: false });
  expect(start).toThrow(/East head/);
  expect(tideLedger(world)).toBeUndefined();
  expect(world.mobiles.size).toBe(0);
  expect([...world.items.keys()]).toEqual([obstruction.serial]);
});
it('lights posts via normal UO double-click and gump replies, with no negotiated scene data', () => {
  const { world, ctx, send, player, start } = fixture();
  const tides = createTides(ctx, true);
  const a = player(),
    b = player(1481, 1769);
  const id = start();
  const { lights } = tideLedger(world).watch;
  expect(tides.use(a.client, lights[0].serial)).toBe(true);
  const updates = a.client.send.mock.calls.map(([packet]) => packet).filter((p) => p[0] === 0xf3);
  const packet = Buffer.from(updates.at(-1));
  expect(packet.length).toBe(26);
  expect(packet.readUInt32BE(4)).toBe(lights[0].serial);
  expect(packet.readUInt16BE(8)).toBe(0xb20);
  tides.use(b.client, lights[0].serial);
  const [, doc, reply] = send.mock.lastCall;
  const buttonId = Number(doc.layout.match(/4005 4007 1 0 (\d+)/)[1]);
  reply({ buttonId });
  reply({ buttonId });
  expect(lights.map((l) => l.lit)).toEqual([true, true, false]);
  expect(lights[1].keeper).toBe(b.serial);
  createSceneSender(ctx).tick(now);
  expect(a.client.sendNodeUOMessage).not.toHaveBeenCalled();
  expect(b.client.sendNodeUOMessage).not.toHaveBeenCalled();
  retire(ctx, id);
  tides.dispose();
});
it('sends one public state per change to negotiated nearby viewers and clears it on stop', () => {
  const { ctx, world, player, start } = fixture();
  const m = player(),
    state = m.client;
  state.nodeUOJsonTransport = true;
  state.supportsNodeUO = (id) => id === 'world.environment';
  state.nodeUOFeatures = new Map([['world.environment', 1]]);
  const id = start(),
    sender = createSceneSender(ctx);
  const messages = state.sendNodeUOMessage.mock.calls;
  sender.tick(now);
  sender.tick(now + 1000);
  expect(messages).toHaveLength(1);
  const first = messages[0][0].payload.signalWatch;
  expect(first.lights).toHaveLength(3);
  watchAction(world, m, 'light-0');
  sender.tick(now + 2000);
  expect(messages[1][0].payload.signalWatch.lights[0]).toEqual({
    x: 1480,
    y: 1764,
    z: -2,
    lit: true,
    serial: first.lights[0].serial,
  });
  expect(first.lights[0].lit).toBe(false);
  retire(ctx, id);
  sender.tick(now + 3000);
  expect(messages[2][0].payload.signalWatch).toBeUndefined();
});
it('persists shared progress, sails the Britain approach and pays each keeper once', () => {
  const first = fixture();
  const a = first.player();
  first.start();
  expect(() => watchAction(first.world, a, 'light-1')).toThrow();
  watchAction(first.world, a, 'light-0');
  const { ctx, world, player } = fixture(JSON.parse(JSON.stringify(snapshotWorld(first.world))));
  const keeper = player(0, 0, world.mobiles.get(a.serial)),
    b = player(1481, 1769),
    c = player(1483, 1769);
  const t = tideLedger(world);
  expect(watchMenu(world, b).actions[0][0]).toBe('light-1');
  expect(() => watchAction(world, keeper, 'light-1')).toThrow();
  b.hidden = true;
  expect(() => watchAction(world, b, 'light-1')).toThrow();
  b.hidden = false;
  watchAction(world, b, 'light-1');
  advance(ctx, now + 3000);
  expect(vessel(world).y).toBe(1783);
  watchAction(world, c, 'light-2');
  expect(() => watchAction(world, b, 'claim')).toThrow();
  for (let i = 4; i <= 16; i++) advance(ctx, now + i * 1000);
  expect(vessel(world)).toMatchObject({ x: 1492, y: 1774 });
  expect(t.arrived).toBe(true);
  expect(() => tideAction(ctx, b, 'board', now + 16000, true)).toThrow();
  const guest = player();
  expect(() => watchAction(world, guest, 'claim')).toThrow();
  for (const actor of [keeper, b, c]) {
    watchAction(world, actor, 'claim');
    expect(() => watchAction(world, actor, 'claim')).toThrow();
  }
  expect([...world.items.values()].filter((i) => i.itemId === 0xeed).reduce((n, i) => n + i.amount, 0)).toBe(
    105,
  );
  advance(ctx, t.expires);
  expect(tideLedger(world)).toBeUndefined();
  expect([...world.items.values()].some((i) => i.itemId === 0xb20)).toBe(false);
});

it('survives a graceful shutdown with its fog and releases them on explicit stop', () => {
  const first = fixture(),
    m = first.player();
  directEvent(first.ctx, { op: 'start', plan: preset(5) });
  watchAction(first.world, m, 'light-0');
  suspendDirection(first.ctx);
  suspendDirection(first.ctx);
  first.ctx.regionalScenes.dispose();
  const { ctx, world } = fixture(JSON.parse(JSON.stringify(snapshotWorld(first.world))));
  expect(directEvent(ctx, { op: 'status' })).toMatchObject({ active: true, watch: { lit: 1 } });
  expect(ctx.regionalScenes.list().map((f) => f.kind)).toEqual(['fog']);
  expect(() => directEvent(ctx, { op: 'start', plan: preset(4) })).toThrow(/current event/);
  expect(directEvent(ctx, { op: 'stop' }).active).toBe(false);
  expect(ctx.regionalScenes.list()).toEqual([]);
  expect(tideLedger(world)).toBeUndefined();
  expect(world.mobiles.size).toBe(1);
});
it('does not promise a ship when there is too little time left to dock', () => {
  const { world, start, player } = fixture(),
    m = player();
  start();
  const deadline = tideLedger(world).expires - 30000;
  expect(watchMenu(world, m, deadline - 1).actions[0][0]).toBe('light-0');
  expect(watchMenu(world, m, deadline).actions).toHaveLength(1);
  expect(() => watchAction(world, m, 'light-0', deadline)).toThrow(/time to dock/);
});
