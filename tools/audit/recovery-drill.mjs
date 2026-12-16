// Crash a disposable writer during a transaction, recover the WAL, then
// prove that a detached backup restores the same inventory and owner.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { World } from '../../apps/server/src/world/world.js';
import { loadWorldSync, saveWorldSync } from '../../apps/server/src/world/persistence.js';
import { openWorldDatabase, createWorldDatabaseBackup } from '../../apps/server/src/world/sqlite-store.js';
import { scanWorldIntegrity } from '../../apps/server/src/systems/operational-diagnostics.js';
import { rehearseInWorker } from '../../apps/server/src/admin/backup-rehearsal.js';
import { drillTransactions } from './recovery-transactions.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nodeuo-wal-check-'));
try {
  const w = new World();
  const owner = w.createMobile({ name: 'Quartermaster', x: 1400, y: 1626, z: 0 });
  const pack = w.createItem({ itemId: 0xe75, parent: owner.serial, layer: 21 });
  const gold = w.createItem({ itemId: 0xeed, amount: 19, parent: pack.serial });
  saveWorldSync(w, dir);
  const writer = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
    import {openWorldDatabase} from '${new URL('../../apps/server/src/world/sqlite-store.js', import.meta.url).href}';
    const db = openWorldDatabase(process.argv[1]);
    db.exec("PRAGMA wal_autocheckpoint=0");
    const id=Number(process.argv[2]);
    const item=JSON.parse(db.prepare('SELECT payload FROM entities WHERE serial=?').get(id).payload);
    item.amount=43;
    db.prepare('UPDATE entities SET payload=? WHERE serial=?').run(JSON.stringify(item),id);
    db.exec('BEGIN IMMEDIATE');
    db.exec('DELETE FROM entities');
    process.exit(71);
  `,
      dir,
      String(gold.serial),
    ],
    { encoding: 'utf8', timeout: 15000 },
  );
  assert.equal(writer.status, 71, writer.stderr);
  assert.ok(fs.statSync(path.join(dir, 'world.sqlite-wal')).size > 0);
  const recovered = new World();
  loadWorldSync(recovered, dir);
  assert.equal(recovered.items.get(gold.serial)?.amount, 43);
  assert.equal(recovered.items.get(pack.serial)?.parent, owner.serial);
  assert.equal(recovered.items.get(gold.serial)?.parent, pack.serial);
  assert.ok(scanWorldIntegrity(recovered).ok);
  const name = 'world.sqlite.backup.1',
    source = path.join(dir, name);
  await createWorldDatabaseBackup(dir, source);
  const report = await rehearseInWorker(source, name);
  assert.ok(report.ok, JSON.stringify(report));
  assert.deepEqual(report.actual, { mobiles: 1, items: 2 });
  const db = openWorldDatabase(dir);
  try {
    db.exec('DELETE FROM entities');
  } finally {
    db.close();
  }
  // The live file has now diverged. Open the backup as a standalone shard.
  const detached = path.join(dir, 'detached');
  fs.mkdirSync(detached);
  fs.copyFileSync(source, path.join(detached, 'world.sqlite'));
  const restored = new World();
  loadWorldSync(restored, detached);
  assert.ok(scanWorldIntegrity(restored).ok);
  assert.equal(restored.items.get(gold.serial)?.amount, 43);
  console.log('Recovery OK: committed WAL, rollback, backup, detached boot and ownership');
  const boundaries = await drillTransactions(dir);
  assert.equal(boundaries.length, 12);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
