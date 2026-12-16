import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { World } from '../src/world/world.js';
import {
  loadWorldSync,
  serializeItem,
  serializeWorldMeta,
  saveWorldAsync,
  requestSave,
  persistenceDiagnostics,
  awaitInFlightSaves,
} from '../src/world/persistence.js';
import { createWorldMutationJournal } from '../src/world/mutation-journal.js';
import { loadWorldSnapshotSync } from '../src/world/sqlite-store.js';

let journal;
let dir;
function setup(options = {}) {
  dir = mkdtempSync(join(tmpdir(), 'nodeuo-save-'));
  const world = new World();
  loadWorldSync(world, dir);
  journal = createWorldMutationJournal(dir, {
    enabled: true,
    flushIntervalMs: 60000,
    serializeItem,
    serializeMeta: serializeWorldMeta,
    ...options,
  }).attach(world);
  return world;
}
afterEach(async () => {
  await journal?.closeAsync();
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
});

describe('incremental save scheduling', () => {
  it('slices a large write but keeps a metadata transaction together', async () => {
    const world = setup();
    for (let i = 0; i < 900; i++) world.createItem({ itemId: 0xeed, amount: i + 1 });
    const first = await journal.flushAsync();
    expect(first.rows).toBe(900);
    expect(first.stages.transactions).toBeGreaterThan(1);
    expect(journal.stats.lastStages).toMatchObject({
      maxPrepareMs: expect.any(Number),
      lockMs: expect.any(Number),
      writeMs: expect.any(Number),
      commitMs: expect.any(Number),
    });
    journal.withWorldMeta(() => {
      for (const item of world.items.values()) {
        item.amount++;
        world.markEntityProperties(item, 'item');
      }
    });
    const grouped = await journal.flushAsync(1);
    expect(grouped.rows).toBe(900);
    expect(grouped.stages.transactions).toBe(1);
    expect(loadWorldSnapshotSync(dir).snapshot.items.at(-1).amount).toBe(901);
  });

  it('keeps staged entities after serialization or worker failure', async () => {
    const world = setup({
      serializeMeta: vi
        .fn()
        .mockImplementationOnce(() => {
          throw new Error('registry unavailable');
        })
        .mockImplementation(serializeWorldMeta),
    });
    const item = world.createItem({ itemId: 0xeed, amount: 10 });
    journal.markMetaDirty();
    await expect(journal.flushAsync()).rejects.toThrow('registry unavailable');
    expect(journal.pending.size).toBe(1);
    expect(journal.metaDirty).toBe(true);
    vi.spyOn(journal, '_rpc').mockRejectedValueOnce(new Error('worker unavailable'));
    await expect(journal.flushAsync()).rejects.toThrow('worker unavailable');
    expect(journal.pending.size).toBe(1);
    expect(journal.metaDirty).toBe(true);
    item.amount = 22;
    world.markEntityProperties(item, 'item');
    await journal.flushAsync();
    expect(loadWorldSnapshotSync(dir).snapshot.items[0].amount).toBe(22);
    expect(journal.stats.lastError).toBeNull();
  });

  it('persists via full checkpoint with incremental mode disabled', async () => {
    const world = setup({ enabled: false });
    world.createItem({ itemId: 0xeed, amount: 7 });
    const result = await saveWorldAsync(world, dir);
    expect(result.stages).toMatchObject({ checkpointMs: expect.any(Number), elapsedMs: expect.any(Number) });
    expect(loadWorldSnapshotSync(dir).snapshot.items[0].amount).toBe(7);
  });

  it('waits for the trailing save and reports failure to every coalesced caller', async () => {
    const world = setup();
    const gate = Promise.withResolvers();
    const flush = vi
      .spyOn(journal, 'flushAllAsync')
      .mockReturnValueOnce(gate.promise)
      .mockRejectedValueOnce(new Error('checkpoint unavailable'));
    const first = requestSave(world, dir);
    const second = requestSave(world, dir);
    const shutdown = awaitInFlightSaves();
    expect(second).toBe(first);
    gate.resolve({ bytes: 42, stages: { prepareMs: 1 } });
    await expect(second).rejects.toThrow('checkpoint unavailable');
    await shutdown;
    expect(flush).toHaveBeenCalledTimes(2);
    expect(persistenceDiagnostics(dir)).toMatchObject({
      requests: 2,
      completed: 1,
      failed: 1,
      coalesced: 1,
      inFlight: false,
      lastStages: { prepareMs: 1 },
    });
  });

  it('keeps private allowlisted and dynamic fields while omitting transient data', () => {
    const item = { serial: 0x40000000, itemId: 0xeed, transientState: true, journalColor: 'blue' };
    Object.defineProperty(item, 'stackable', { value: true, enumerable: false });
    item[Symbol.for('uo.itemPersistentFields')] = new Set(['journalColor']);
    const saved = serializeItem(item);
    expect(saved).toMatchObject({
      stackable: true,
      journalColor: 'blue',
      _persistentFields: ['journalColor'],
    });
    expect(saved).not.toHaveProperty('transientState');
    expect(serializeItem(Object.create({ stackable: true }))).toMatchObject({ stackable: true });
  });
});
