import { it, expect, vi, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createWorldMutationJournal } from '../src/world/mutation-journal.js';
import { setItemParent } from '../src/world/items.js';
import { preset } from '../src/admin/director-events.js';
import { World } from '../src/world/world.js';
import { startBoatSystem, placeGalleon, dryDockGalleon } from '../src/systems/boats.js';
import { hauntedPlan, tideAction, createTides } from '../src/systems/haunted-tide.js';
import { eventPlan, directEvent } from '../src/systems/event-direction.js';
import { advance, launch, vessel, retire, tideLedger, moorings } from '../src/systems/tide-route.js';
import { seaGate, voyageStep } from '../src/systems/tide-trade.js';
import { tickOceanEncounters } from '../src/systems/ocean-encounters.js';
import {
  snapshotWorld,
  restoreWorld,
  saveWorldSync,
  loadWorldSync,
  serializeWorldMeta,
  serializeItem,
  serializeMobile,
} from '../src/world/persistence.js';
import { CommandRegistry } from '../src/net/commands.js';
const now = 1800000000000;
const anchor = { ...seaGate, x: 3085, y: 807 };
function fixture() {
  const world = new World(),
    ctx = {
      world,
      commands: new CommandRegistry(),
      dayNight: { hourOfDay: () => 12 },
      landProvider: { landAt: () => ({ tileId: 168 }) },
      game: {
        mobile: {
          teleport(m, p) {
            Object.assign(m, p);
            world.sectors.moveMobile(m);
            return true;
          },
        },
      },
    };
  ctx.boats = startBoatSystem({ ...ctx, scheduler: { every: () => ({ cancel() {} }) } });
  const m = world.createMobile({ ...seaGate, y: 801, z: -2, body: 400, hp: 80, name: 'Sera' });
  m.isPlayer = true;
  const state = (m.client = {
    ctx,
    mobile: m,
    send: vi.fn(),
    sendSystemMessage: vi.fn(),
    _visibleItems: new Set(),
    _visibleMobiles: new Set(),
  });
  world.markMobileOnline(m);
  const bag = world.createItem({ itemId: 0xe75, parent: m.serial, layer: 21 });
  const own = placeGalleon(ctx, { ...seaGate, kind: 'small', ownerSerial: m.serial });
  m._boardedBoat = own.serial;
  own.boat.riders.add(m.serial);
  const act = (op) => tideAction(ctx, m, op, now + 11000, true);
  const start = (kind = 'haunt') => launch(ctx, anchor, kind, [{ dx: 0, dy: -7 }], now + 65000, now);
  return { world, ctx, m, bag, own, act, start, state };
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});
it('validates authored routes and checks the start conditions before creating objects', () => {
  const p = hauntedPlan(),
    s = p.steps.find((s) => s.kind === 'haunt');
  expect(eventPlan(p).steps[3].path).toEqual([{ dx: 0, dy: -7 }]);
  const { world, ctx } = fixture();
  for (const requires of ['night', 'crowd', 'weather'])
    expect(() => directEvent(ctx, { op: 'start', plan: { ...p, requires, minimumPlayers: 2 } })).toThrow();
  expect(tideLedger(world)).toBeUndefined();
  for (const path of [[], [{ dx: 1.5, dy: 0 }], [{ dx: 40, dy: 2 }], Array(13).fill({ dx: 0, dy: 0 })])
    expect(() => eventPlan({ ...p, steps: [{ ...s, path }] })).toThrow();
});
it.each(['freed', 'taken'])(
  'sails an actual multi and resolves %s exactly once without an extension',
  (ending) => {
    const { world, ctx, m, bag, own, act, start } = fixture();
    const id = start(),
      h = vessel(world);
    expect(ctx.boats.hasPilotRights(h, m)).toBe(false);
    expect(() => act('board')).toThrow();
    for (let i = 1; i <= 9; i++) advance(ctx, now + i * 1000);
    expect(h.y).toBe(800);
    expect(tideLedger(world).assets).toHaveLength(5);
    act('board');
    expect(own.boat.riders.has(m.serial)).toBe(false);
    expect(() => act('secret')).toThrow();
    act('cabin');
    act('hold');
    act('secret');
    act(ending);
    expect(() => act(ending)).toThrow();
    expect([...world.items.values()].filter((i) => i.parent === bag.serial)).toHaveLength(1);
    expect(tideLedger(world).ending).toBe(ending);
    retire(ctx, id);
    expect(m._boardedBoat).toBe(own.serial);
    expect(world.items.has(h.serial)).toBe(false);
    expect(world.mobiles.size).toBe(1);
    expect(tideLedger(world)).toBeUndefined();
  },
);
it('keeps player cargo safe and completes delayed removal after a restart', () => {
  const { ctx, world, start } = fixture();
  const id = start('ferry');
  const h = vessel(world),
    o = world.createItem({ itemId: 0x1bdd, x: h.x, y: h.y + 2, z: -2, map: 1 });
  retire(ctx, id);
  expect(world.items.get(o.serial)).toBe(o);
  expect(vessel(world, moorings(world)[0])).toBe(h);
  const restored = new World();
  restoreWorld(restored, snapshotWorld(world));
  expect(vessel(restored, moorings(restored)[0])?.serial).toBe(h.serial);
  restored.destroyItem(o.serial);
  const next = { world: restored, scheduler: { every: () => ({ cancel() {} }) } };
  next.boats = startBoatSystem(next);
  retire(next, id);
  expect(restored.items.has(h.serial)).toBe(false);
});
it('moves freight and an NPC, pays once and adds timber to the local economy', () => {
  const { ctx, world, own, m, bag, act } = fixture();
  const logs = world.createItem({ itemId: 0x1bdd, parent: bag.serial, amount: 10, movable: true });
  act('load');
  expect(logs.amount).toBe(5);
  expect(dryDockGalleon(ctx, own, m).ok).toBe(false);
  expect(() => act('unload')).toThrow();
  expect(ctx.boats.setFacing(own, 'S')).toBe(true);
  own.boat.anchored = false;
  for (let i = 0; i < 32; i++) expect(ctx.boats.sailOnce(own)).toBe(true);
  own.boat.anchored = true;
  act('unload');
  expect(() => act('unload')).toThrow();
  expect(world.mobiles.size).toBe(1);
  expect(world._livingWorld.news[0].town).toBe('Moonglow');
});
it('a storm can damage a moving hull once per interval, rescue and repairs require an anchor', () => {
  const { ctx, world, own, bag, act } = fixture();
  ctx.dayNight.weatherKind = 1;
  voyageStep(ctx, own, now);
  voyageStep(ctx, own, now + 1000);
  expect(own.boat.boatHp).toBe(965);
  act('rescue');
  act('land');
  expect(() => act('land')).toThrow();
  world.createItem({ itemId: 0x1bdd, parent: bag.serial, amount: 5, movable: true });
  act('repair');
  expect(own.boat.boatHp).toBe(1000);
});
it('uses the boat index and the pirate encounter fallback under pressure', () => {
  const { world, ctx, own } = fixture(),
    tides = createTides(ctx, true);
  const scan = vi.spyOn(world.items, 'values');
  const spawnFactory = vi.fn(() => ({}));
  vi.spyOn(Math, 'random').mockReturnValueOnce(0).mockReturnValueOnce(0.94);
  tickOceanEncounters(world, { spawnFactory, ghostShip: tides.encounter });
  expect(scan).not.toHaveBeenCalled();
  expect(vessel(world)).toBeTruthy();
  expect(tides.encounter(own, now)).toBe(false);
  tides.dispose();
});

it('reconnects a ferry passenger during a voyage and leaves the original ship clear', () => {
  const { world, start, act, own, ctx, m } = fixture();
  const id = start('ferry');
  delete m._boardedBoat;
  act('board');
  expect(own.boat.riders.has(m.serial)).toBe(false);
  advance(ctx, now + 12000);
  const saved = snapshotWorld(world);
  const restored = new World();
  restoreWorld(restored, saved);
  const player = restored.mobiles.get(m.serial);
  const next = {
    ...ctx,
    world: restored,
    scheduler: { every: () => ({ cancel() {} }) },
    game: {
      mobile: {
        teleport(a, p) {
          Object.assign(a, p);
          restored.sectors.moveMobile(a);
          return true;
        },
      },
    },
  };
  next.boats = startBoatSystem(next);
  player.client = { mobile: player, send: vi.fn() };
  restored.markMobileOnline(player);
  for (let i = 13; i <= 21; i++) advance(next, now + i * 1000);
  expect(vessel(restored).y).toBe(800);
  expect(player.y).toBe(802);
  tideAction(next, player, 'leave', now + 22000, true);
  expect(player._boardedBoat).toBe(own.serial);
  retire(next, id);
  expect(restored.mobiles.size).toBe(1);
  expect(tideLedger(restored)).toBeUndefined();
});
it('keeps the survivor and passenger on separate tiles when both travel on the same boat', () => {
  const { ctx, world, own, bag, act } = fixture();
  expect(ctx.boats.setFacing(own, 'E')).toBe(true);
  world.createItem({ itemId: 0x1bdd, parent: bag.serial, amount: 5, movable: true });
  act('load');
  ctx.dayNight.weatherKind = 1;
  voyageStep(ctx, own, now);
  act('rescue');
  const a = world.mobiles.get(own.boat.freight.passenger),
    b = world.mobiles.get(own.boat.survivor);
  expect([a.x, a.y]).not.toEqual([b.x, b.y]);
  act('land');
  act('cancel');
  expect(world.mobiles.size).toBe(1);
});

it('writes all temporary actors and route state together even with a one-row journal budget', async () => {
  const { world, start, ctx } = fixture();
  const dir = mkdtempSync(join(tmpdir(), 'nodeuo-passage-'));
  saveWorldSync(world, dir);
  const journal = createWorldMutationJournal(dir, {
    enabled: true,
    flushIntervalMs: 60000,
    serializeItem,
    serializeMobile,
    serializeMeta: serializeWorldMeta,
  }).attach(world);
  async function reload() {
    await journal.flushAsync(1);
    const w = new World();
    expect(loadWorldSync(w, dir)).toBe(true);
    return w;
  }
  try {
    const id = start();
    const h = vessel(world);
    const serials = tideLedger(world).people.map(([id]) => id);
    let w = await reload();
    expect(vessel(w)?.serial).toBe(h.serial);
    for (const id of serials) expect(w.mobiles.get(id)?.kind).toBe('frontier-meridian');
    for (let i = 1; i <= 9; i++) advance(ctx, now + i * 1000);
    w = await reload();
    expect(vessel(w).y).toBe(800);
    expect(tideLedger(w).arrived).toBe(true);
    const items = tideLedger(w).assets.map(([id]) => id);
    for (const id of items) expect(w.items.has(id)).toBe(true);
    retire(ctx, id);
    w = await reload();
    expect(tideLedger(w)).toBeUndefined();
    for (const id of [...items, h.serial]) expect(w.items.has(id)).toBe(false);
    for (const id of serials) expect(w.mobiles.has(id)).toBe(false);
  } finally {
    await journal.closeAsync();
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});

it('releases the event slot when cargo remains and lets the visitor recover it without affecting the next trip', () => {
  const { world, start, ctx, act, m, bag, own } = fixture();
  const first = start('ferry'),
    ferry = vessel(world);
  act('board');
  const cargo = world.createItem({ itemId: 0x1bdd, movable: true, x: ferry.x, y: ferry.y, z: -2, map: 1 });
  retire(ctx, first);
  expect(tideLedger(world)).toBeUndefined();
  expect(m._boardedBoat).toBe(own.serial);
  const second = launch(ctx, { ...anchor, x: anchor.x + 40 }, 'haunt', [{ dx: 0, dy: 0 }], now + 65000, now);
  expect(() => act('recover-' + second)).toThrow();
  act('recover-' + first);
  expect(m._boardedBoat).toBe(ferry.serial);
  expect(() => act('cabin')).toThrow();
  setItemParent(world, cargo, bag.serial);
  act('leave');
  retire(ctx, first);
  expect(moorings(world)).toHaveLength(0);
  expect(world.items.get(cargo.serial)?.parent).toBe(bag.serial);
  expect(tideLedger(world).id).toBe(second);
});

it('skips unattended passenger boats, dry tiles and stale player registrations', () => {
  const { world, ctx, own, act, m, bag } = fixture();
  world.createItem({ itemId: 0x1bdd, parent: bag.serial, amount: 5, movable: true });
  act('load');
  const spawnFactory = vi.fn(() => ({})),
    ghostShip = vi.fn(() => true);
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const run = (landProvider) => tickOceanEncounters(world, { spawnFactory, ghostShip, landProvider });
  m.client = null;
  expect(run(ctx.landProvider)).toBe(0);
  m.client = { mobile: m };
  m.x += 30;
  expect(run(ctx.landProvider)).toBe(0);
  expect(own._lastEncounterAt).toBeUndefined();
  m.x -= 30;
  expect(run({ landAt: () => ({ tileId: 3 }) })).toBe(0);
  expect(spawnFactory).not.toHaveBeenCalled();
});

it('walks the harbour procession on the Britain route and retires only its cast', () => {
  const { ctx, world, m } = fixture();
  const { origin, steps } = eventPlan(preset(4));
  const cue = steps.find((s) => s.kind === 'caravan');
  const id = launch(ctx, origin, cue.kind, cue.path, now + cue.duration * 1000, now);
  const [porter, pack] = tideLedger(world).people.map(([id]) => world.mobiles.get(id));
  let walked = false;
  for (let i = 1; i <= 70 && !tideLedger(world).arrived; i++) {
    advance(ctx, now + i * 1000);
    if (pack.x !== origin.x || pack.y !== origin.y) walked = true;
  }
  expect(walked).toBe(true);
  expect(tideLedger(world).arrived).toBe(true);
  expect(porter).toMatchObject(origin);
  retire(ctx, id);
  expect([...world.mobiles.keys()]).toEqual([m.serial]);
});

it('binds replies to their current passage and awards only one member of a boarding party', () => {
  const { world, start, ctx, act, m, bag, own, state } = fixture();
  const id = start();
  for (let i = 1; i <= 9; i++) advance(ctx, now + i * 1000);
  const friend = world.createMobile({ ...seaGate, y: 802, z: -2, body: 401, hp: 80, name: 'Iona' });
  friend.isPlayer = true;
  friend.client = { mobile: friend, send: vi.fn() };
  world.markMobileOnline(friend);
  const other = world.createItem({ itemId: 0xe75, parent: friend.serial, layer: 21 });
  own.boat.riders.add(friend.serial);
  friend._boardedBoat = own.serial;
  const send = vi.fn();
  ctx.scriptRuntime = { api: { gumps: { send } } };
  const tides = createTides(ctx, true);
  tides.open(state);
  const [, doc, reply] = send.mock.calls[0];
  const buttonId = Number(doc.layout.match(/4005 4007 1 0 (\d+)/)[1]);
  tides.open(state);
  reply({ buttonId });
  expect(m._boardedBoat).toBe(own.serial);
  act('board');
  tideAction(ctx, friend, 'board', now + 11000, true);
  for (const step of ['cabin', 'hold', 'secret']) act(step);
  tideAction(ctx, friend, 'taken', now + 15000, true);
  expect(() => act('freed')).toThrow();
  expect([...world.items.values()].filter((i) => i.parent === other.serial)).toHaveLength(1);
  expect([...world.items.values()].filter((i) => i.parent === bag.serial)).toHaveLength(0);
  retire(ctx, id);
  expect(friend._boardedBoat).toBe(own.serial);
  expect(m._boardedBoat).toBe(own.serial);
  tides.dispose();
});
