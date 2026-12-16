import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { World } from '../src/world/world.js';
import { createWorldMutationJournal } from '../src/world/mutation-journal.js';
import {
  loadWorldSync,
  saveWorldSync,
  serializeItem,
  serializeMobile,
  serializeWorldMeta,
} from '../src/world/persistence.js';
import { dryDockGalleon, placeGalleon, startBoatSystem } from '../src/systems/boats.js';
import { seaGate, voyageStep } from '../src/systems/tide-trade.js';

let dir, journal, boats;
afterEach(async () => {
  boats?.stop();
  await journal?.closeAsync();
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  dir = journal = boats = null;
});

function fleet({ aboard = true, storm = false } = {}) {
  dir = mkdtempSync(join(tmpdir(), 'nodeuo-boat-'));
  const world = new World();
  const api = {
    world,
    scheduler: { every: () => ({ cancel() {} }) },
    landProvider: { landAt: () => ({ tileId: 168 }) },
    dayNight: { weatherKind: storm ? 1 : 0 },
  };
  boats = startBoatSystem(api);
  const owner = world.createMobile({ ...seaGate, x: seaGate.x + 20, name: 'Ida', body: 400 });
  owner.isPlayer = true;
  const pack = world.createItem({ itemId: 0xe75, parent: owner.serial, layer: 21, gumpId: 0x3c });
  const hull = placeGalleon(api, { ...seaGate, kind: 'small', ownerSerial: owner.serial });
  const plank = world.items.get(hull.boat.planks[0]);
  const tiller = world.createMobile({ ...seaGate, name: 'Pilot', body: 400 });
  boats.setTillerman(hull, tiller);
  let cargo;
  if (aboard) {
    Object.assign(owner, seaGate, { z: seaGate.z + 3 });
    world.sectors.moveMobile(owner);
    hull.boat.riders.add(owner.serial);
    hull.boat.anchored = false;
    cargo = world.createItem({ ...seaGate, itemId: 0xeed, amount: 42, movable: true, z: seaGate.z + 3 });
  }
  world.events.on('boat:moved', ({ boat }) => voyageStep(api, boat, 1800000000000));
  saveWorldSync(world, dir);
  journal = createWorldMutationJournal(dir, {
    enabled: true,
    flushIntervalMs: 60000,
    serializeItem,
    serializeMobile,
    serializeMeta: serializeWorldMeta,
  }).attach(world);
  return { api, world, owner, pack, hull, plank, tiller, cargo };
}

// Recover after the first commit with the smallest possible ordinary budget.
// A missing dependency would remain at its old position or in the queue.
async function firstCommit() {
  const result = await journal.flushAsync(1);
  expect(result.stages.transactions).toBe(1);
  expect(journal.pending.size).toBe(0);
  const restored = new World();
  expect(loadWorldSync(restored, dir)).toBe(true);
  return restored;
}
const expectPosition = (world, entity) => {
  const copy = world.items.get(entity.serial) ?? world.mobiles.get(entity.serial);
  expect(copy).toMatchObject({ x: entity.x, y: entity.y, z: entity.z, map: entity.map });
};

describe('boat persistence groups', () => {
  it('moves riders, crew, loose cargo and a storm rescue with the hull', async () => {
    const { world, hull, owner, cargo, plank, tiller } = fleet({ storm: true });
    const oldHp = hull.boat.boatHp;
    expect(boats.sailOnce(hull)).toBe(true);
    expect(hull.y).toBe(seaGate.y - 1);
    expect(hull.boat.castaway).toBeTruthy();
    const restored = await firstCommit();
    for (const entity of [hull, owner, cargo, plank, tiller]) expectPosition(restored, entity);
    const b = restored.items.get(hull.serial).boat;
    expect(b.boatHp).toBe(oldHp - 35);
    expect(b.castaway).toBe(hull.boat.castaway);
    expectPosition(restored, world.mobiles.get(b.castaway));
    expect([...restored.items.values()].some((i) => i.parent === b.castaway && i.layer === 5)).toBe(true);
    expect(restored.items.get(cargo.serial).amount).toBe(42);
  });
  it('persists an in-place turn with its rotated deck', async () => {
    const { world, hull, owner, cargo, plank, tiller } = fleet();
    const point = boats.footprintAt(hull).find(([x, y]) => x !== hull.x || y !== hull.y);
    if (point) {
      [owner.x, owner.y] = point;
      [cargo.x, cargo.y] = point;
      world.sectors.moveMobile(owner);
      world.sectors.moveItem(cargo);
      await journal.flushAllAsync();
    }
    const before = hull.multiId;
    expect(boats.setFacing(hull, 'E')).toBe(true);
    expect(hull.multiId).not.toBe(before);
    const restored = await firstCommit();
    for (const entity of [hull, owner, cargo, plank, tiller]) expectPosition(restored, entity);
    expect(restored.items.get(hull.serial).boat.facing).toBe('E');
    expect(restored.items.get(hull.serial).multiId).toBe(hull.multiId);
  });
  it('issues one deed and removes the entire anchored vessel in the same commit', async () => {
    const { api, hull, owner, pack, plank, tiller } = fleet({ aboard: false });
    const result = dryDockGalleon(api, hull, owner);
    expect(result.ok).toBe(true);
    const restored = await firstCommit();
    expect(restored.items.has(hull.serial)).toBe(false);
    expect(restored.items.has(plank.serial)).toBe(false);
    expect(restored.mobiles.has(tiller.serial)).toBe(false);
    expect([...restored.items.values()].filter((i) => i.boatDeed)).toHaveLength(1);
    expect(restored.items.get(result.deedSerial)).toMatchObject({
      parent: pack.serial,
      boatDeed: { ownerSerial: owner.serial },
    });
  });
});
