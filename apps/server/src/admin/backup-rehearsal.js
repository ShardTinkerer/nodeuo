import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { restoreWorld } from '../world/persistence.js';
import { migrateSnapshot } from '../world/persistence-migrations.js';
import { Worker, workerData, parentPort } from 'node:worker_threads';
import { scanWorldIntegrity } from '../systems/operational-diagnostics.js';
import { loadWorldSnapshotSync, verifyWorldDatabaseFileSync } from '../world/sqlite-store.js';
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
      return { ...report, ...verifyRestore(snapshot) };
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

function verifyRestore(snapshot) {
  const recovered = new World();
  restoreWorld(recovered, snapshot);
  const expected = { mobiles: snapshot.mobiles?.length ?? 0, items: snapshot.items?.length ?? 0 };
  const actual = { mobiles: recovered.mobiles.size, items: recovered.items.size };
  const { ok, counts } = scanWorldIntegrity(recovered);
  const valid = ok && expected.mobiles === actual.mobiles && expected.items === actual.items;
  return { ok: valid, expected, actual, integrityCounts: counts,
    ...(valid ? {} : { error: 'Restored entity counts or relationships failed validation' }) };
}

// Keep full-world parsing off the simulation thread. One rehearsal can
// run at a time, regardless of how many admin tabs are open.
let active;
export function rehearseInWorker(source, name) {
  if (active) return { ok:false, error:'A restore rehearsal is already running.' };
  return new Promise((resolve) => {
    const job = active = new Worker(new URL('./backup-rehearsal.js', import.meta.url), {
      name: 'nodeuo-restore', execArgv: [], env: { TEMP:os.tmpdir(), TMPDIR:os.tmpdir() }, workerData: { rehearsal:true, source, name }
    });
    job.once('message',resolve);
    job.once('error', () => resolve({ ok:false, error:'Restore rehearsal worker failed' }));
    job.once('exit', () => {
      active = null;
      resolve({ ok:false, error:'Restore rehearsal stopped before validation' });
    });
  });
}
if (workerData?.rehearsal && parentPort) parentPort.postMessage(rehearseBackup(workerData.source, workerData.name));
