import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { AccountDB, hashPassword } from '../../apps/server/src/net/accounts.js';
import { World } from '../../apps/server/src/world/world.js';
import {
  loadWorldSync,
  serializeMobile,
  serializeItem,
  serializeWorldMeta,
} from '../../apps/server/src/world/persistence.js';
import { createWorldMutationJournal } from '../../apps/server/src/world/mutation-journal.js';
import {
  loadWorldSnapshotSync,
  replaceAccountsSync,
  loadAccountsSync,
} from '../../apps/server/src/world/sqlite-store.js';

// All state is generated here and the database is disposable. Time the main
// thread's ability to serve a heartbeat separately from end-to-end latency.
const dir = mkdtempSync(join(tmpdir(), 'nodeuo-save-profile-'));
const round = (n) => Number(n.toFixed(2));
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
async function sample(operation, n = 5) {
  const values = [];
  for (let i = 0; i < n; i++) {
    await new Promise((resolve) => setImmediate(resolve));
    const start = performance.now();
    let last = start,
      peak = 0;
    const pulse = () => {
      const now = performance.now();
      peak = Math.max(peak, now - last);
      last = now;
    };
    const timer = setInterval(pulse, 2);
    try {
      await operation();
      pulse();
      values.push([round(last - start), round(peak)]);
    } finally {
      clearInterval(timer);
    }
  }
  return {
    runs: n,
    medianMs: median(values.map((v) => v[0])),
    medianWorstHeartbeatMs: median(values.map((v) => v[1])),
  };
}
let journal;
try {
  const accounts = new AccountDB(dir);
  const secret = randomBytes(18).toString('hex');
  const hash = hashPassword(secret);
  const rows = Array.from({ length: 5000 }, (_, i) => ({
    username: 'fixture' + i,
    hash,
    accessLevel: 'Player',
    characters: [],
    created: new Date(0).toISOString(),
  }));
  replaceAccountsSync(dir, rows);
  accounts.load();
  const group = rows.slice(0, 8);
  const signIn = () =>
    Promise.all(
      group.map(async ({ username }) => {
        const result = await (accounts.authenticateAsync ?? accounts.authenticate).call(
          accounts,
          username,
          secret,
        );
        assert.ok(result.ok);
      }),
    );
  const change = () => {
    const acc = accounts.accounts.get('fixture0');
    acc.counter = (acc.counter || 0) + 1;
    if (accounts.saveAccountSync) accounts.saveAccountSync(acc);
    else accounts.saveSync();
  };
  await signIn();
  change();
  const login = await sample(signIn);
  const accountUpdate = await sample(change);
  const dbRows = loadAccountsSync(dir);
  assert.equal(dbRows.length, 5000);
  assert.equal(dbRows.find((a) => a.username === 'fixture0').counter, 6);
  const world = new World();
  loadWorldSync(world, dir);
  journal = createWorldMutationJournal(dir, {
    enabled: true,
    flushIntervalMs: 60000,
    batchSize: 2048,
    serializeMobile,
    serializeItem,
    serializeMeta: serializeWorldMeta,
  }).attach(world);
  const actor = world.createMobile({ name: 'Tester', x: 10, y: 15, map: 1, z: 0 });
  actor.isPlayer = true;
  const pack = world.createItem({ itemId: 0xe75, parent: actor.serial, layer: 21 });
  const items = Array.from({ length: 8192 }, (_, i) =>
    world.createItem({ itemId: 0xeed, amount: i + 1, parent: pack.serial }),
  );
  await journal.flushAllAsync();
  const write = async () => {
    for (const it of items) {
      it.amount++;
      world.markEntityProperties(it, 'item');
    }
    const result = await journal.flushAllAsync();
    assert.equal(result.rows, items.length);
  };
  await write();
  const save = await sample(write, 7);
  const stored = loadWorldSnapshotSync(dir).snapshot;
  assert.equal(stored.items.length, items.length + 1);
  assert.equal(stored.items.find((it) => it.serial === items[0].serial).amount, 9);
  console.log(
    JSON.stringify({ login, accountUpdate, save, stages: journal.stats.lastStages ?? null }, null, 2),
  );
} finally {
  await journal?.closeAsync();
  rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}
