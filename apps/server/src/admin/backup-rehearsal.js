import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { restoreWorld } from '../world/persistence.js';
import { migrateSnapshot } from '../world/persistence-migrations.js';
import { verifyWorldDatabaseFileSync } from '../world/sqlite-store.js';
import { World } from '../world/world.js';

/** Copy a previously allowlisted save into isolation and try to open it.
 * The caller authenticates the operator and validates the basename. */
export function rehearseBackup(source, name) {
  const isolatedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nodeuo-restore-rehearsal-'));
  const isolatedFile = path.join(isolatedDir, name);
  try {
    fs.copyFileSync(source, isolatedFile);
    if (/^world\.sqlite\.backup\.\d+$/.test(name)) {
      const checked = verifyWorldDatabaseFileSync(isolatedFile, { cleanupSidecars: true });
      return { ...checked, source: name, isolated: true, file: undefined };
    }
    const bytes = fs.readFileSync(isolatedFile);
    const decoded = /\.gz(?:\.|$)/.test(name) ? zlib.gunzipSync(bytes) : bytes;
    const raw = JSON.parse(decoded.toString('utf8'));
    const planned = migrateSnapshot(raw);
    if (!planned.plan.ok) return { ok: false, source: name, isolated: true, error: planned.plan.reason };
    const recovered = new World();
    restoreWorld(recovered, planned.snapshot);
    const expected = { mobiles: planned.snapshot.mobiles?.length ?? 0, items: planned.snapshot.items?.length ?? 0 };
    const actual = { mobiles: recovered.mobiles.size, items: recovered.items.size };
    return { ok: expected.mobiles === actual.mobiles && expected.items === actual.items,
      source: name, isolated: true, version: planned.snapshot.version, expected, actual,
      migrationSteps: planned.plan.steps };
  } catch (error) {
    return { ok: false, source: name, isolated: true, error: error.message };
  } finally {
    try { fs.unlinkSync(isolatedFile); } catch { /* copy may not have completed */ }
    for (const suffix of ['-wal', '-shm']) try { fs.unlinkSync(`${isolatedFile}${suffix}`); } catch { /* absent */ }
    fs.rmdirSync(isolatedDir);
  }
}
