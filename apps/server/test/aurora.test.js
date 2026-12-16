import { it, expect, vi, afterEach } from 'vitest';
import { World } from '../src/world/world.js';
import { CommandRegistry } from '../src/net/commands.js';
import { snapshotWorld, restoreWorld } from '../src/world/persistence.js';
import { preset } from '../src/admin/director-events.js';
import { eventPlan, directEvent, suspendDirection } from '../src/systems/event-direction.js';
import { motif, currentSong, playSong, tickSong } from '../src/systems/aurora.js';
import { createAurora } from '../src/systems/aurora-menu.js';
import { createSceneSender } from '../src/systems/living-scenes.js';
const now = 1800000000000;
const plan = preset(6);
function fixture(snapshot) {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  const world = new World();
  if (snapshot) restoreWorld(world, snapshot);
  const send = vi.fn();
  const ctx = { world, commands: new CommandRegistry(), scriptRuntime: { api: { gumps: { send } } } };
  const api = createAurora(ctx);
  function player(existing) {
    const m = existing ?? world.createMobile({ ...plan.origin, hp: 70, body: 400, name: 'Una' });
    m.isPlayer = true;
    m.client = {
      mobile: m,
      ctx,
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
  const act = (op) => directEvent(ctx, { op, plan });
  return { ctx, world, send, player, api, act };
}
afterEach(() => vi.useRealTimers());
it('validates the Director template, bounds and real public terrain before creating any objects', () => {
  const { act, world, ctx } = fixture();
  expect(act('preview').plan.steps[0].seed).toBe(317);
  expect(world.items.size).toBe(0);
  for (const invalid of [{ seed: 0 }, { seed: 1.75 }, { seed: 65536 }, { duration: 59 }]) {
    expect(() => eventPlan({ ...plan, steps: [{ ...plan.steps[0], ...invalid }] })).toThrow();
  }
  expect(() => eventPlan({ ...plan, steps: [plan.steps[0], plan.steps[0]] })).toThrow();
  ctx.houses = { houseAt: (x, y) => x === 3996 && y === 179 };
  expect(() => act('start')).toThrow(/public/);
  expect(world.items.size).toBe(0);
  ctx.houses = null;
  const item = world.createItem({ ...plan.origin, itemId: 0xe75 });
  expect(() => act('start')).toThrow(/Clear/);
  expect([...world.items.keys()]).toEqual([item.serial]);
});
it('every seed gives a playable motif with three distinct opening notes and no repeats', () => {
  for (let i = 1; i <= 65535; i++) {
    const a = motif(i);
    if (a.some((n, k) => n < 0 || n > 2 || n === a[k - 1]) || new Set(a.slice(0, 3)).size !== 3)
      throw Error('Invalid seed ' + i);
  }
  expect(motif(317)).toEqual([2, 1, 0, 2, 0]);
});
it('preserves the group score and a single keepsake per performer over shutdown and restore', () => {
  const f = fixture(),
    m = f.player(),
    other = f.player();
  f.act('start');
  playSong(f.world, m, 2, now);
  expect(() => playSong(f.world, other, 1, now + 1)).toThrow(/ring/);
  expect(() => playSong(f.world, other, 2, now + 350)).toThrow(/tune/);
  playSong(f.world, other, 1, now + 500);
  expect(() => playSong(f.world, m, 'claim')).toThrow();
  suspendDirection(f.ctx);
  const r = fixture(JSON.parse(JSON.stringify(snapshotWorld(f.world))));
  const a = r.player(r.world.mobiles.get(m.serial)),
    b = r.player(r.world.mobiles.get(other.serial)),
    outsider = r.player();
  expect(r.act('status').aurora).toEqual({ phase: 0, step: 2, performers: 2 });
  let t = now + 1000;
  for (const n of [0, 2, 1, 0, 2, 2, 1, 0, 2, 0]) playSong(r.world, a, n, (t += 500));
  expect(r.act('status').aurora.phase).toBe(3);
  expect(() => playSong(r.world, outsider, 'claim', t)).toThrow();
  for (const actor of [a, b]) {
    playSong(r.world, actor, 'claim', t);
    expect(() => playSong(r.world, actor, 'claim', t)).toThrow();
  }
  r.act('stop');
  expect([...r.world.items.values()].filter((i) => i.itemId === 0x1f19)).toHaveLength(2);
  expect([...r.world.items.values()].filter((i) => i.itemId === 0x2fe6)).toHaveLength(0);
});
it('replays the melody once, with bounded timing and no remote listeners or private scene data', () => {
  const { world, act, player, ctx } = fixture(),
    a = player(),
    b = player(),
    far = player(),
    edge = player();
  edge.client.updateRange = 24;
  edge.x += 21;
  world.sectors.moveMobile(edge);
  far.x += 80;
  world.sectors.moveMobile(far);
  const state = b.client;
  state.nodeUOJsonTransport = true;
  state.nodeUOFeatures = new Map([['world.environment', 1]]);
  state.supportsNodeUO = (k) => state.nodeUOFeatures.has(k);
  act('start');
  const sender = createSceneSender(ctx);
  sender.tick(now);
  playSong(world, a, 'listen', now);
  expect(() => playSong(world, b, 2, now + 500)).toThrow(/echo/);
  for (let i = 1; i <= 5; i++) {
    tickSong(world, now + i * 1000);
    sender.tick(now + i * 1000);
  }
  expect(a.client.sendNodeUOMessage).not.toHaveBeenCalled();
  const notes = state.sendNodeUOMessage.mock.calls.map(([packet]) => packet.payload.aurora);
  expect(notes.map((s) => s.note)).toEqual([-1, 2, 1, 0, -1]);
  expect(notes[0]).not.toHaveProperty('players');
  expect(notes[0].stones).toHaveLength(3);
  expect(a.client.send.mock.calls.filter(([p]) => p[0] === 0x54)).toHaveLength(3);
  expect(far.client.send).not.toHaveBeenCalled();
  expect(edge.client.send.mock.calls.filter(([p]) => p[0] === 0xc0)).toHaveLength(3);
  expect(edge.client.send.mock.calls.filter(([p]) => p[0] === 0x54)).toHaveLength(0);
  expect(() => playSong(world, b, 'listen', now + 5000)).toThrow(/ringing/);
  act('stop');
  sender.tick(now + 6000);
  expect(state.sendNodeUOMessage.mock.lastCall[0].payload.aurora).toBeUndefined();
});
it('rejects dead, hidden, distant and cross-layer input, releases owned objects only and handles expiry', () => {
  const { world, player, act, api } = fixture(),
    m = player();
  act('start');
  const s = currentSong(world);
  for (const patch of [{ hp: 0 }, { hidden: true }, { x: 4300 }, { map: 0 }, { nodeUOWorldLayer: 'other' }]) {
    Object.assign(m, patch);
    expect(() => playSong(world, m, 2)).toThrow();
    Object.assign(m, { ...plan.origin, hp: 70, hidden: false, nodeUOWorldLayer: 'base' });
  }
  expect(api.use(m.client, s.stones[2].serial)).toBe(true);
  expect(s.step).toBe(1);
  const replaced = world.items.get(s.stones[1].serial);
  replaced.name = 'Private replacement';
  tickSong(world, now + 1000);
  expect(world.items.get(replaced.serial)).toBe(replaced);
  expect(currentSong(world)).toBeUndefined();
  expect(act('status').active).toBe(false);
  world.destroyItem(replaced.serial);
  act('start');
  vi.advanceTimersByTime(421000);
  expect(currentSong(world)).toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
});

it('allows a late performer to collect for 45 seconds without polling the expired timer', () => {
  const { world, player, act } = fixture();
  const m = player();
  act('start');
  vi.advanceTimersByTime(414400);
  for (const n of [2, 1, 0, 2, 1, 0, 2, 2, 1, 0, 2, 0]) {
    playSong(world, m, n);
    vi.advanceTimersByTime(500);
  }
  expect(act('status').length).toBe(465);
  expect(currentSong(world).phase).toBe(3);
  vi.advanceTimersByTime(44000);
  expect(playSong(world, m, 'claim')).toMatch(/shard/i);
  vi.advanceTimersByTime(500);
  expect(currentSong(world)).toBeUndefined();
  expect(act('status').active).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});
