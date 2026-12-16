import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { restoreWorld } from '../world/persistence.js';
import { migrateSnapshot } from '../world/persistence-migrations.js';
import { Worker, workerData, parentPort } from 'node:worker_threads';
import { scanWorldIntegrity } from '../systems/operational-diagnostics.js';
import { createWorldDatabaseBackup, loadAccountsSync, loadWorldSnapshotSync, verifyWorldDatabaseFileSync } from '../world/sqlite-store.js';
import { HouseRegistry } from '../systems/housing/houses.js';
import { World } from '../world/world.js';

/** Copy a previously allowlisted save into isolation and try to open it.
 * The caller authenticates the operator and validates the basename. */
export function rehearseBackup(source, name) {
  const isolatedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nodeuo-restore-rehearsal-'));
  const sqlite = /^world\.sqlite\.backup\.\d+$/.test(name);
  const isolatedFile = path.join(isolatedDir, sqlite ? 'world.sqlite' : 'world.json');
  try {
    fs.copyFileSync(source, isolatedFile);
    if (sqlite) {
      const checked = verifyWorldDatabaseFileSync(isolatedFile, { cleanupSidecars: true });
      const report = { ...checked, source: name, isolated: true, file: undefined };
      if (!checked.ok) return report;
      const { snapshot, corruptRows } = loadWorldSnapshotSync(isolatedDir);
      if (corruptRows || !snapshot) return { ...report, ok: false, corruptRows, error: 'Invalid entity data' };
      return { ...report, ...verifyRestore(snapshot, loadAccountsSync(isolatedDir)) };
    }
    const bytes = fs.readFileSync(isolatedFile);
    const decoded = /\.gz(?:\.|$)/.test(name) ? zlib.gunzipSync(bytes) : bytes;
    const raw = JSON.parse(decoded.toString('utf8'));
    const planned = migrateSnapshot(raw);
    if (!planned.plan.ok) return { ok: false, source: name, isolated: true, error: planned.plan.reason };
    return { ...verifyRestore(planned.snapshot), source: name, isolated: true, version: planned.snapshot.version,
      migrationSteps: planned.plan.steps };
  } catch (error) {
    return { ok: false, source: name, isolated: true, error: error.message };
  } finally {
    try { fs.unlinkSync(isolatedFile); } catch { /* copy may not have completed */ }
    for (const suffix of ['-wal', '-shm']) try { fs.unlinkSync(`${isolatedFile}${suffix}`); } catch { /* absent */ }
    fs.rmdirSync(isolatedDir);
  }
}

function verifyRestore(snapshot, accounts = null) {
  const recovered = new World();
  restoreWorld(recovered, snapshot);
  const expected = { mobiles: snapshot.mobiles?.length ?? 0, items: snapshot.items?.length ?? 0 };
  const actual = { mobiles: recovered.mobiles.size, items: recovered.items.size };
  const { ok, counts } = scanWorldIntegrity(recovered);
  const ownership = { accounts: accounts?.length ?? 0, characters: 0, houses: 0, invalid: 0 };
  const claimed = new Set();
  for (const account of accounts ?? []) {
    const roster = account.characters?.length ? account.characters : account.mobileSerial ? [account] : [];
    for (const slot of roster) {
      if (!slot) continue;
      const serial = slot.mobileSerial >>> 0;
      const mobile = recovered.mobiles.get(serial);
      if (!mobile || !mobile.isPlayer || claimed.has(serial) || !account.username
          || String(mobile.accountName ?? '').toLowerCase() !== account.username.toLowerCase()) {
        ownership.invalid++;
      }
      claimed.add(serial);
      ownership.characters++;
    }
  }
  if (recovered._persistedHouses) {
    const registry = new HouseRegistry();
    registry.attachWorld(recovered);
    registry.restoreSnapshot(recovered._persistedHouses);
    ownership.houses = registry.houses.size;
    if (ownership.houses !== recovered._persistedHouses.houses?.length) ownership.invalid++;
    for (const house of registry.houses.values()) {
      if (house.ownerSerial && !recovered.mobiles.has(house.ownerSerial)) ownership.invalid++;
      if (house.multiSerial && house.multiInstance != null) {
        const anchor = recovered.items.get(house.multiSerial);
        if (!anchor || anchor._multiInstance !== house.multiInstance ||
            (anchor._multiOwner?.serial != null && anchor._multiOwner.serial !== house.ownerSerial) ||
            (anchor._multiAcl?.owner?.serial != null && anchor._multiAcl.owner.serial !== house.ownerSerial)) {
          ownership.invalid++;
        }
      }
    }
  }
  const valid = ok && expected.mobiles === actual.mobiles && expected.items === actual.items && !ownership.invalid;
  return { ok: valid, expected, actual, ownership, integrityCounts: counts,
    ...(valid ? {} : { error: 'Restored entity counts or relationships failed validation' }) };
}

// Keep full-world parsing off the simulation thread. One rehearsal can
// run at a time, regardless of how many admin tabs are open.
let active;
export function rehearseInWorker(source, name) {
  return runBackupJob({ rehearsal: true, source, name });
}

/** Backup creation and isolated boot share a worker and never replace the
 * running shard. Keep a failed copy available for operator investigation. */
export function createRehearsedBackup(saveDir, name) {
  if (!/^world\.sqlite\.backup\.\d+$/.test(name)) throw new Error('Invalid SQLite backup name');
  return runBackupJob({ rehearsal: true, create: true, saveDir, source: path.join(saveDir, name), name });
}

function runBackupJob(data) {
  if (active) return { ok: false, error: 'A restore rehearsal is already running.' };
  return new Promise((resolve) => {
    const job = active = new Worker(new URL('./backup-rehearsal.js', import.meta.url), {
      name: 'nodeuo-restore', execArgv: [], env: { TEMP: os.tmpdir(), TMPDIR: os.tmpdir() }, workerData: data,
    });
    let result;
    job.once('message', (message) => { result = message; });
    job.once('error', () => { result = { ok: false, error: 'Restore rehearsal worker failed' }; });
    job.once('exit', (code) => {
      active = null;
      resolve(code === 0 && result ? result : { ok: false, error: 'Restore rehearsal stopped before validation' });
    });
  });
}

if (workerData?.rehearsal && parentPort) {
  const { source, name, create, saveDir } = workerData;
  try {
    const backup = create ? await createWorldDatabaseBackup(saveDir, source) : null;
    const rehearsal = rehearseBackup(source, name);
    parentPort.postMessage(create
      ? { ...backup, name, rehearsal, ok: rehearsal.ok, ...(rehearsal.ok ? {} : { error: rehearsal.error }) }
      : rehearsal);
  } catch {
    parentPort.postMessage({ ok: false, error: 'Backup creation or isolated boot failed.' });
  }
}
