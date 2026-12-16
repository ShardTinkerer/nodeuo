import { describe, afterEach, it, expect, vi } from 'vitest';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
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
import { loadWorldSnapshotSync, replaceAccountsSync } from '../src/world/sqlite-store.js';
import {
  setItemParent,
  splitStack,
  mergeStacks,
  consumeUpTo,
  wornWeight,
  findMergeableStack,
} from '../src/world/items.js';
import { createRehearsedBackup } from '../src/admin/backup-rehearsal.js';
import { HouseRegistry } from '../src/systems/housing/houses.js';
import { buildHandlers, spellbooks } from '../src/net/handlers.js';
import { Stage } from '../src/net/net-state.js';
import buildDeed, {
  mintHouseTransferDeed,
} from '../../scripts/src/items/scripts/tools/house-transfer-deed.js';

let journal;
let dir;
afterEach(async () => {
  vi.restoreAllMocks();
  await journal?.closeAsync();
  journal = null;
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  dir = null;
});
function inventory() {
  dir = mkdtempSync(join(tmpdir(), 'nodeuo-commit-'));
  const world = new World();
  const alice = Object.assign(world.createMobile({ name: 'Alice' }), {
    isPlayer: true,
    accountName: 'alice',
  });
  const bob = world.createMobile({ name: 'Bob' });
  const pack = world.createItem({ itemId: 0xe75, parent: alice.serial, layer: 21, gumpId: 0x3c });
  const gold = world.createItem({ itemId: 0xeed, parent: pack.serial, amount: 101 });
  const other = world.createItem({ itemId: 0xeed, parent: bob.serial, amount: 10 });
  saveWorldSync(world, dir);
  return { world, alice, bob, pack, gold, other };
}
function attach(world) {
  journal = createWorldMutationJournal(dir, {
    enabled: true,
    flushIntervalMs: 60000,
    serializeItem,
    serializeMobile,
    serializeMeta: serializeWorldMeta,
  }).attach(world);
  return journal;
}

describe('linked gameplay commits', () => {
  it('joins overlapping groups across a failed write and preserves the single-row budget for other operations', async () => {
    const { world, bob, gold, other } = inventory();
    const log = attach(world);
    const retained = splitStack(world, gold, 25);
    setItemParent(world, gold, bob.serial);
    mergeStacks(world, other, gold);
    const unrelated = world.createItem({ itemId: 0x80 });
    vi.spyOn(log, '_rpc').mockRejectedValueOnce(new Error('interrupted'));
    await expect(log.flushAsync(1)).rejects.toThrow('interrupted');
    expect((await log.flushAsync(1)).rows).toBe(1);
    expect(loadWorldSnapshotSync(dir).snapshot.items.some((it) => it.serial === unrelated.serial)).toBe(true);
    const result = await log.flushAsync(1);
    expect(result).toMatchObject({ rows: 2, removals: 1, stages: { transactions: 1 } });
    expect(log.pending.size).toBe(0);
    const reloaded = new World();
    expect(loadWorldSync(reloaded, dir)).toBe(true);
    expect(reloaded.items.has(gold.serial)).toBe(false);
    expect(reloaded.items.get(other.serial).amount).toBe(35);
    expect(reloaded.items.get(retained.serial).amount).toBe(76);
  });
  it('commits partial and fully consumed stacks together', async () => {
    const { world, pack, gold } = inventory();
    const second = world.createItem({ itemId: 0xeed, parent: pack.serial, amount: 24 });
    saveWorldSync(world, dir);
    const log = attach(world);
    expect(consumeUpTo(world, pack.serial, () => true, 105)).toBe(105);
    await log.flushAsync(1);
    const rows = loadWorldSnapshotSync(dir).snapshot.items;
    expect(rows.find((i) => i.serial === second.serial)?.amount).toBe(20);
    expect(rows.some((i) => i.serial === gold.serial)).toBe(false);
  });
  it('keeps records linked through a metadata group when the ordinary budget is exhausted', async () => {
    const { world, pack, gold } = inventory();
    const log = attach(world);
    const remainder = splitStack(world, gold, 7);
    log.withWorldMeta(() => {
      world.markEntityProperties(remainder, 'item');
      world.markEntityProperties(pack, 'item');
    });
    const result = await log.flushAsync(1);
    expect(result.rows).toBe(3);
    expect(log.pending.size).toBe(0);
    expect(
      loadWorldSnapshotSync(dir)
        .snapshot.items.filter((it) => it.itemId === 0xeed)
        .reduce((s, i) => s + i.amount, 0),
    ).toBe(111);
  });
  it('does not let an earlier deed transfer a newly owned house', () => {
    const { world, alice, bob } = inventory();
    const houses = new HouseRegistry();
    houses.attachWorld(world);
    const api = { world, houses };
    const house = houses.place(alice, { x1: 1, y1: 1, x2: 5, y2: 5 });
    const deed = mintHouseTransferDeed(api, house, alice, bob);
    const carol = world.createMobile({ name: 'Carol' });
    bob.client = { sendSystemMessage: vi.fn() };
    houses.transferOwnership(house, carol);
    buildDeed(api).onUse(world, deed, bob);
    expect(house.ownerSerial).toBe(carol.serial);
    expect(world.items.has(deed.serial)).toBe(true);
  });
});

describe('isolated backup boot', () => {
  it('flags a transferred house whose persisted anchor still grants the former owner access', async () => {
    const { world, alice, bob } = inventory();
    const registry = new HouseRegistry();
    registry.attachWorld(world);
    const anchor = world.createItem({
      itemId: 0x80,
      _multiAnchor: true,
      _multi: 100,
      _multiInstance: 91,
      _multiAcl: { owner: { serial: bob.serial } },
    });
    registry.place(alice, {
      x1: 1,
      y1: 1,
      x2: 5,
      y2: 5,
      map: 1,
      multiId: 100,
      multiInstance: 91,
      multiSerial: anchor.serial,
    });
    saveWorldSync(world, dir);
    const report = await createRehearsedBackup(dir, 'world.sqlite.backup.3');
    expect(report).toMatchObject({ ok: false, rehearsal: { ownership: { houses: 1, invalid: 1 } } });
  });

  it('rehearses online backups automatically, checking characters and rejecting inconsistent rosters', async () => {
    const { world, alice } = inventory();
    const bind = (serial) =>
      replaceAccountsSync(dir, [{ username: 'alice', characters: [{ mobileSerial: serial }] }]);
    bind(alice.serial);
    const backup = await createRehearsedBackup(dir, 'world.sqlite.backup.1');
    expect(backup).toMatchObject({
      ok: true,
      rehearsal: { isolated: true, ownership: { accounts: 1, characters: 1, invalid: 0 } },
    });
    bind(alice.serial + 999);
    const failed = await createRehearsedBackup(dir, 'world.sqlite.backup.2');
    expect(failed).toMatchObject({ ok: false, rehearsal: { isolated: true, ownership: { invalid: 1 } } });
    expect(existsSync(join(dir, 'world.sqlite.backup.2'))).toBe(true);
    expect(loadWorldSnapshotSync(dir).snapshot.items.length).toBe(world.items.size);
    expect(() => createRehearsedBackup(dir, '../unsafe')).toThrow();
  });
});

describe('indexed inventory operations', () => {
  it('uses the parent index for empty buckets, despawning and opening a nested spellbook', () => {
    const { world, alice, bob, pack } = inventory();
    const empty = world.createMobile({ name: 'Empty' });
    const nested = world.createItem({ itemId: 0xe76, parent: pack.serial });
    const book = world.createItem({ itemId: 0xefa, spellbook: true, parent: nested.serial });
    const foreign = world.createItem({ itemId: 0xefa, spellbook: true, parent: bob.serial });
    const scan = vi.spyOn(world.items, 'values');
    const send = vi.fn();
    buildHandlers()[0x12](
      { ctx: { world }, stage: Stage.InWorld, mobile: alice, send },
      Uint8Array.of(0x12, 0, 5, 0x43, 0),
    );
    expect(send).toHaveBeenCalledTimes(1);
    expect(spellbooks.get(book.serial)).toBeTruthy();
    expect(spellbooks.get(foreign.serial)).toBeUndefined();
    spellbooks.unregister(book.serial);
    expect(wornWeight(world, empty.serial)).toBe(0);
    expect(findMergeableStack(world, empty.serial, { itemId: 0xeed })).toBeNull();
    expect(world.destroyMobile(bob.serial)).toBe(true);
    expect(world.items.has(foreign.serial)).toBe(false);
    expect(scan).not.toHaveBeenCalled();
  });
});
