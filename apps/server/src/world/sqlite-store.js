import fs from 'node:fs';
import path from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';

export const WORLD_DATABASE_FILE = 'world.sqlite';
export const WORLD_DATABASE_SCHEMA_VERSION = 1;

const APPLICATION_ID = 0x4e554f; // "NUO"

export function worldDatabasePath(saveDir) {
  return path.join(path.resolve(saveDir), WORLD_DATABASE_FILE);
}

/**
 * Open the shard database and enforce the durability/performance profile used
 * by both the startup loader and the dedicated persistence worker.
 *
 * WAL is intentionally local-only: copying a live database must include its
 * -wal/-shm siblings or use SQLite's backup API. The admin backup path closes
 * or checkpoints the writer before copying.
 */
export function openWorldDatabase(saveDir) {
  fs.mkdirSync(saveDir, { recursive: true });
  const db = new DatabaseSync(worldDatabasePath(saveDir), {
    timeout: Math.max(1000, Number(process.env.UO_SQLITE_BUSY_TIMEOUT_MS) || 5000),
  });
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = ${process.env.UO_SQLITE_SYNCHRONOUS === 'FULL' ? 'FULL' : 'NORMAL'};
    PRAGMA foreign_keys = ON;
    PRAGMA temp_store = MEMORY;
    PRAGMA busy_timeout = ${Math.max(1000, Number(process.env.UO_SQLITE_BUSY_TIMEOUT_MS) || 5000)};
    PRAGMA wal_autocheckpoint = ${Math.max(128, Number(process.env.UO_SQLITE_WAL_PAGES) || 2048)};

    CREATE TABLE IF NOT EXISTS schema_info (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    ) WITHOUT ROWID;

    CREATE TABLE IF NOT EXISTS entities (
      serial INTEGER PRIMARY KEY,
      kind INTEGER NOT NULL CHECK (kind IN (0, 1)),
      revision INTEGER NOT NULL DEFAULT 0,
      parent INTEGER,
      map INTEGER,
      x INTEGER,
      y INTEGER,
      z INTEGER,
      player_owned INTEGER NOT NULL DEFAULT 0 CHECK (player_owned IN (0, 1)),
      payload TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS entities_kind_idx ON entities(kind);
    CREATE INDEX IF NOT EXISTS entities_parent_idx ON entities(parent) WHERE parent IS NOT NULL;
    CREATE INDEX IF NOT EXISTS entities_location_idx ON entities(map, x, y) WHERE parent IS NULL;
    CREATE INDEX IF NOT EXISTS entities_player_owned_idx ON entities(player_owned) WHERE player_owned = 1;

    CREATE TABLE IF NOT EXISTS world_meta (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      generation INTEGER NOT NULL DEFAULT 0,
      payload TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS accounts (
      username_key TEXT PRIMARY KEY,
      payload TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    ) WITHOUT ROWID;
  `);
  const schema = db.prepare('SELECT value FROM schema_info WHERE key = ?').get('schema_version');
  if (schema && Number(schema.value) > WORLD_DATABASE_SCHEMA_VERSION) {
    db.close();
    throw new Error(`world.sqlite schema ${schema.value} is newer than supported ${WORLD_DATABASE_SCHEMA_VERSION}`);
  }
  // Opening a read connection must not compete with an active WAL writer.
  if (!schema || Number(schema.value) !== WORLD_DATABASE_SCHEMA_VERSION) {
    db.prepare(`INSERT INTO schema_info(key, value) VALUES('schema_version', ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(String(WORLD_DATABASE_SCHEMA_VERSION));
  }
  if (db.prepare('PRAGMA application_id').get().application_id !== APPLICATION_ID) {
    db.exec(`PRAGMA application_id = ${APPLICATION_ID}`);
  }
  if (db.prepare('PRAGMA user_version').get().user_version !== WORLD_DATABASE_SCHEMA_VERSION) {
    db.exec(`PRAGMA user_version = ${WORLD_DATABASE_SCHEMA_VERSION}`);
  }
  return db;
}

function jsonStringify(value) {
  return JSON.stringify(value, (_key, entry) => {
    if (entry instanceof Set) return { $set: [...entry] };
    if (entry instanceof Map) return { $map: [...entry] };
    if (typeof entry === 'bigint') return { $bigint: String(entry) };
    return entry;
  });
}

function jsonParse(value) {
  return JSON.parse(value, (_key, entry) => {
    if (entry?.$set) return new Set(entry.$set);
    if (entry?.$map) return new Map(entry.$map);
    if (entry?.$bigint != null) return BigInt(entry.$bigint);
    return entry;
  });
}

function readSerialHighWater(db) {
  const row = db.prepare('SELECT value FROM schema_info WHERE key = ?').get('serial_high_water');
  if (!row) return null;
  const value = JSON.parse(row.value);
  if (!Number.isInteger(value.nextMobile) || value.nextMobile < 1 || value.nextMobile > 0x40000000
      || !Number.isInteger(value.nextItem) || value.nextItem < 0x40000000 || value.nextItem > 0x80000000) {
    throw new Error('Invalid durable serial allocator high-water marks');
  }
  return value;
}

function writeSerialHighWater(db, state = {}, observed = []) {
  const previous = readSerialHighWater(db);
  const next = { nextMobile: previous?.nextMobile ?? 1, nextItem: previous?.nextItem ?? 0x40000000 };
  if (Number.isInteger(state?.nextMobile) && state.nextMobile > 0 && state.nextMobile <= 0x40000000) {
    next.nextMobile = Math.max(next.nextMobile, state.nextMobile);
  }
  if (Number.isInteger(state?.nextItem) && state.nextItem >= 0x40000000 && state.nextItem <= 0x80000000) {
    next.nextItem = Math.max(next.nextItem, state.nextItem);
  }
  for (const value of observed) {
    const serial = Number(value);
    if (serial > 0 && serial < 0x40000000) next.nextMobile = Math.max(next.nextMobile, serial + 1);
    else if (serial >= 0x40000000 && serial < 0x80000000) next.nextItem = Math.max(next.nextItem, serial + 1);
  }
  if (!previous || next.nextMobile !== previous.nextMobile || next.nextItem !== previous.nextItem) {
    db.prepare(`INSERT INTO schema_info(key, value) VALUES('serial_high_water', ?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value`).run(JSON.stringify(next));
  }
  return next;
}

/** Apply one ordered mutation batch. The caller owns and reuses `db`. */
export function applyWorldBatch(db, {
  rows = [], removals = [], meta = null, replaceAll = false, generation = 0,
} = {}) {
  const started = performance.now();
  const now = Date.now();
  let changes = 0;
  let bytes = 0;
  let maxMobile = 0, maxItem = 0;
  let writeMs, commitMs;
  const upsert = db.prepare(`
    INSERT INTO entities(serial, kind, revision, parent, map, x, y, z, player_owned, payload, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(serial) DO UPDATE SET
      kind=excluded.kind,
      revision=excluded.revision,
      parent=excluded.parent,
      map=excluded.map,
      x=excluded.x,
      y=excluded.y,
      z=excluded.z,
      player_owned=excluded.player_owned,
      payload=excluded.payload,
      updated_at=excluded.updated_at
  `);
  const remove = db.prepare('DELETE FROM entities WHERE serial = ?');
  const writeMeta = db.prepare(`
    INSERT INTO world_meta(id, generation, payload, updated_at) VALUES(1, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      generation=excluded.generation,
      payload=excluded.payload,
      updated_at=excluded.updated_at
  `);
  const beforeLock = performance.now();
  db.exec('BEGIN IMMEDIATE');
  const writing = performance.now();
  try {
    if (replaceAll) {
      changes += Number(db.prepare('DELETE FROM entities').run().changes) || 0;
    }
    for (const serial of removals) {
      changes += Number(remove.run(Number(serial) >>> 0).changes) || 0;
    }
    for (const row of rows) {
      const entity = row.data;
      const serial = Number(entity?.serial);
      if (!serial) continue;
      if (serial > 0 && serial < 0x40000000) maxMobile = Math.max(maxMobile, serial);
      else if (serial >= 0x40000000 && serial < 0x80000000) maxItem = Math.max(maxItem, serial);
      const payload = jsonStringify(entity);
      bytes += Buffer.byteLength(payload);
      changes += Number(upsert.run(
        Number(entity.serial) >>> 0,
        row.kind === 'mobile' ? 0 : 1,
        Math.max(0, Number(row.revision) || 0),
        entity.parent == null ? null : Number(entity.parent) >>> 0,
        entity.map == null ? null : Number(entity.map) | 0,
        entity.x == null ? null : Number(entity.x) | 0,
        entity.y == null ? null : Number(entity.y) | 0,
        entity.z == null ? null : Number(entity.z) | 0,
        row.playerOwned ? 1 : 0,
        payload,
        now,
      ).changes) || 0;
    }
    if (meta) writeMeta.run(
      Math.max(0, Number(generation ?? meta?.worldMeta?.saveGeneration) || 0),
      jsonStringify(meta),
      now,
    );
    writeSerialHighWater(db, meta?.serials, [maxMobile, maxItem, ...removals]);
    const committing = performance.now();
    writeMs = committing - writing;
    db.exec('COMMIT');
    commitMs = performance.now() - committing;
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* preserve original failure */ }
    throw error;
  }
  return {
    rows: rows.length,
    removals: removals.length,
    changes,
    bytes,
    stages: { lockMs: writing - beforeLock, writeMs, commitMs },
    ms: Number((performance.now() - started).toFixed(3)),
  };
}

export function writeWorldBatchSync(saveDir, batch) {
  const db = openWorldDatabase(saveDir);
  try { return applyWorldBatch(db, batch); }
  finally { db.close(); }
}

// Apply the same identity checks before accepting a SQLite row or importing
// a legacy player. A later restore which skips that row would lose it.
export function validSnapshotEntity(entity, kind) {
  const serial = entity?.serial;
  if (!Number.isInteger(serial)) return false;
  if (kind === 0) return serial >= 1 && serial < 0x40000000;
  return kind === 1 && serial >= 0x40000000 && serial < 0x80000000 &&
    Number.isInteger(entity.itemId) && entity.itemId >= 0 && entity.itemId <= 0xffff;
}

export function loadWorldSnapshotSync(saveDir, { startup = false } = {}) {
  // Startup must inspect an existing file before the writer can create
  // missing tables, update the schema or replace a missing WAL database.
  const file = worldDatabasePath(saveDir);
  if (startup && !fs.statSync(file, { throwIfNoEntry: false })) {
    if (fs.statSync(file + '-wal', { throwIfNoEntry: false })?.size) {
      throw new Error('world.sqlite is missing but its WAL still exists');
    }
    return { exists: false, corruptRows: 0 };
  }
  const db = startup ? new DatabaseSync(file, {
    readOnly: true,
    timeout: Math.max(1000, Number(process.env.UO_SQLITE_BUSY_TIMEOUT_MS) || 5000),
  }) : openWorldDatabase(saveDir);
  try {
    db.exec('BEGIN');
    let legacyPlayersImported;
    if (startup) {
      const schema = db.prepare('SELECT value FROM schema_info WHERE key = ?');
      const version = schema.get('schema_version')?.value;
      if (Number(version) !== WORLD_DATABASE_SCHEMA_VERSION) {
        throw new Error(`world.sqlite schema ${version ?? 'missing'} is unsupported (expected ${WORLD_DATABASE_SCHEMA_VERSION})`);
      }
      legacyPlayersImported = schema.get('legacy_players_imported')?.value === '1';
    }
    const metaRow = db.prepare('SELECT generation, payload FROM world_meta WHERE id = 1').get();
    const mobiles = [];
    const items = [];
    let corruptRows = 0;
    for (const row of db.prepare('SELECT serial, kind, payload FROM entities ORDER BY serial').iterate()) {
      try {
        const entity = jsonParse(row.payload);
        if (entity?.serial !== row.serial || !validSnapshotEntity(entity, row.kind)) {
          corruptRows++;
          continue;
        }
        if (row.kind === 0) mobiles.push(entity);
        else items.push(entity);
      } catch {
        corruptRows++;
      }
    }
    const meta = metaRow ? jsonParse(metaRow.payload) : {};
    if (!meta || typeof meta !== 'object' || Array.isArray(meta) ||
        (meta.worldMeta != null && (typeof meta.worldMeta !== 'object' || Array.isArray(meta.worldMeta)))) {
      throw new Error('Invalid world.sqlite metadata');
    }
    const serialHighWater = readSerialHighWater(db);
    return {
      ...(startup ? { legacyPlayersImported } : {}),
      exists: mobiles.length > 0 || items.length > 0 || Boolean(metaRow) || Boolean(serialHighWater),
      corruptRows,
      snapshot: {
        version: Number(meta.version) || 1,
        generation: Number(metaRow?.generation) || 0,
        mobiles,
        items,
        serials: { ...meta.serials,
          nextMobile: Math.max(meta.serials?.nextMobile ?? 1, serialHighWater?.nextMobile ?? 1),
          nextItem: Math.max(meta.serials?.nextItem ?? 0x40000000, serialHighWater?.nextItem ?? 0x40000000) },
        worldMeta: meta.worldMeta ?? {},
      },
    };
  } finally {
    db.close();
  }
}

export function sqliteCheckpointSync(saveDir, mode = 'PASSIVE') {
  const allowed = new Set(['PASSIVE', 'FULL', 'RESTART', 'TRUNCATE']);
  const selected = allowed.has(String(mode).toUpperCase()) ? String(mode).toUpperCase() : 'PASSIVE';
  const db = openWorldDatabase(saveDir);
  try { return db.prepare(`PRAGMA wal_checkpoint(${selected})`).get() ?? {}; }
  finally { db.close(); }
}

export function getSchemaValueSync(saveDir, key) {
  const db = openWorldDatabase(saveDir);
  try { return db.prepare('SELECT value FROM schema_info WHERE key = ?').get(String(key))?.value ?? null; }
  finally { db.close(); }
}

export function setSchemaValueSync(saveDir, key, value) {
  const db = openWorldDatabase(saveDir);
  try {
    db.prepare(`INSERT INTO schema_info(key, value) VALUES(?, ?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value`).run(String(key), String(value));
  } finally {
    db.close();
  }
}

export function loadAccountsSync(saveDir) {
  const db = openWorldDatabase(saveDir);
  try {
    const accounts = [];
    for (const row of db.prepare('SELECT payload FROM accounts ORDER BY username_key').iterate()) {
      accounts.push(jsonParse(row.payload));
    }
    return accounts;
  } finally {
    db.close();
  }
}

// Use insert on registration and update for existing users. An upsert here
// could silently overwrite a duplicate registration or resurrect a deletion.
export function writeAccountRowSync(saveDir, account, { insert = false } = {}) {
  const key = String(account?.username ?? '').trim().toLowerCase();
  if (!key) throw new Error('Invalid account name');
  const payload = jsonStringify(account);
  const db = openWorldDatabase(saveDir);
  try {
    const sql = insert ? 'INSERT INTO accounts(payload, updated_at, username_key) VALUES(?, ?, ?)'
      : 'UPDATE accounts SET payload = ?, updated_at = ? WHERE username_key = ?';
    if (!db.prepare(sql).run(payload, Date.now(), key).changes) throw new Error('Missing account');
  } finally { db.close(); }
}

export function deleteAccountRowSync(saveDir, username) {
  const db = openWorldDatabase(saveDir);
  try {
    const key = String(username).trim().toLowerCase();
    if (!db.prepare('DELETE FROM accounts WHERE username_key = ?').run(key).changes) throw new Error('Missing account');
  } finally { db.close(); }
}

export function replaceAccountsSync(saveDir, accounts) {
  const db = openWorldDatabase(saveDir);
  const insert = db.prepare('INSERT INTO accounts(username_key, payload, updated_at) VALUES(?, ?, ?)');
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec('DELETE FROM accounts');
    const now = Date.now();
    for (const account of accounts) {
      const key = String(account?.username ?? '').trim().toLowerCase();
      if (!key) continue;
      insert.run(key, jsonStringify(account), now);
    }
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* preserve original failure */ }
    throw error;
  } finally {
    db.close();
  }
}

/** Commit a roster removal and its complete entity tree together. The caller
 * serializes this operation with the world's mutation journal, so an older
 * worker batch cannot recreate an avatar after its account slot was freed. */
export function deleteAccountCharacterDataSync(saveDir, { account, serials, serialState }) {
  const key = String(account?.username ?? '').trim().toLowerCase();
  if (!key || !Array.isArray(serials) || !serials.length) throw new Error('Invalid character deletion transaction');
  const removals = [...new Set(serials.map(Number))];
  if (removals.some((serial) => !Number.isInteger(serial) || serial <= 0 || serial > 0xffffffff)) {
    throw new Error('Invalid character deletion serial');
  }
  const db = openWorldDatabase(saveDir);
  try {
    db.exec('BEGIN IMMEDIATE');
    const remove = db.prepare('DELETE FROM entities WHERE serial = ?');
    for (const serial of removals) remove.run(serial);
    db.prepare(`INSERT INTO accounts(username_key, payload, updated_at) VALUES(?, ?, ?)
      ON CONFLICT(username_key) DO UPDATE SET payload=excluded.payload, updated_at=excluded.updated_at`)
      .run(key, jsonStringify(account), Date.now());
    writeSerialHighWater(db, serialState, removals);
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* preserve original failure */ }
    throw error;
  } finally { db.close(); }
  return { removed: removals.length };
}

/** Persist a fully initialized new avatar, its inventory and its roster slot
 * as one commit. No account binding can outlive an uncommitted character. */
export function createAccountCharacterDataSync(saveDir, { account, rows, serialState }) {
  const key = String(account?.username ?? '').trim().toLowerCase();
  if (!key || !Array.isArray(rows) || !rows.length) throw new Error('Invalid character creation transaction');
  const db = openWorldDatabase(saveDir);
  try {
    db.exec('BEGIN IMMEDIATE');
    const upsert = db.prepare(`INSERT INTO entities(serial, kind, revision, parent, map, x, y, z, player_owned, payload, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      ON CONFLICT(serial) DO UPDATE SET kind=excluded.kind, revision=excluded.revision,
        parent=excluded.parent, map=excluded.map, x=excluded.x, y=excluded.y, z=excluded.z,
        player_owned=1, payload=excluded.payload, updated_at=excluded.updated_at`);
    const now = Date.now();
    for (const row of rows) {
      const entity = row.data;
      upsert.run(Number(entity.serial) >>> 0, row.kind === 'mobile' ? 0 : 1,
        Math.max(0, Number(row.revision) || 0), entity.parent == null ? null : entity.parent >>> 0,
        entity.map ?? null, entity.x ?? null, entity.y ?? null, entity.z ?? null, jsonStringify(entity), now);
    }
    db.prepare(`INSERT INTO accounts(username_key, payload, updated_at) VALUES(?, ?, ?)
      ON CONFLICT(username_key) DO UPDATE SET payload=excluded.payload, updated_at=excluded.updated_at`)
      .run(key, jsonStringify(account), now);
    writeSerialHighWater(db, serialState, rows.map((row) => row.data.serial));
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* preserve original failure */ }
    throw error;
  } finally { db.close(); }
  return { rows: rows.length };
}

/** Small roster/selection repairs update one account, preserving allocator
 * history without rewriting every account in a busy shard. */
export function updateAccountCharacterDataSync(saveDir, { account, serialState }) {
  const key = String(account?.username ?? '').trim().toLowerCase();
  if (!key) throw new Error('Invalid account character metadata');
  const db = openWorldDatabase(saveDir);
  try {
    db.exec('BEGIN IMMEDIATE');
    db.prepare(`INSERT INTO accounts(username_key, payload, updated_at) VALUES(?, ?, ?)
      ON CONFLICT(username_key) DO UPDATE SET payload=excluded.payload, updated_at=excluded.updated_at`)
      .run(key, jsonStringify(account), Date.now());
    writeSerialHighWater(db, serialState);
    db.exec('COMMIT');
  } catch (error) {
    try { db.exec('ROLLBACK'); } catch { /* preserve original failure */ }
    throw error;
  } finally { db.close(); }
}

export function sqliteDiagnosticsSync(saveDir) {
  const file = worldDatabasePath(saveDir);
  const db = openWorldDatabase(saveDir);
  try {
    const counts = db.prepare(`SELECT
      COUNT(*) AS entities,
      SUM(CASE WHEN kind=0 THEN 1 ELSE 0 END) AS mobiles,
      SUM(CASE WHEN kind=1 THEN 1 ELSE 0 END) AS items,
      SUM(CASE WHEN player_owned=1 THEN 1 ELSE 0 END) AS playerOwned
      FROM entities`).get();
    const accounts = db.prepare('SELECT COUNT(*) AS count FROM accounts').get()?.count ?? 0;
    const generation = db.prepare('SELECT generation FROM world_meta WHERE id=1').get()?.generation ?? 0;
    const size = (candidate) => { try { return fs.statSync(candidate).size; } catch { return 0; } };
    return {
      engine: 'sqlite-wal',
      file,
      schemaVersion: WORLD_DATABASE_SCHEMA_VERSION,
      generation: Number(generation) || 0,
      entities: Number(counts?.entities) || 0,
      mobiles: Number(counts?.mobiles) || 0,
      items: Number(counts?.items) || 0,
      playerOwned: Number(counts?.playerOwned) || 0,
      accounts: Number(accounts) || 0,
      databaseBytes: size(file),
      walBytes: size(`${file}-wal`),
      shmBytes: size(`${file}-shm`),
    };
  } finally {
    db.close();
  }
}

export function verifyWorldDatabaseSync(saveDir) {
  const file = worldDatabasePath(saveDir);
  return verifyWorldDatabaseFileSync(file);
}

export function verifyWorldDatabaseFileSync(file, { cleanupSidecars = false } = {}) {
  const resolved = path.resolve(file);
  if (!fs.existsSync(resolved)) return { ok: false, file: resolved, error: 'SQLite database does not exist' };
  const db = new DatabaseSync(resolved, { readOnly: true, timeout: 5000 });
  let report;
  try {
    const integrity = [...db.prepare('PRAGMA integrity_check').iterate()]
      .map((row) => String(row.integrity_check ?? Object.values(row)[0] ?? ''));
    const foreignKeys = [...db.prepare('PRAGMA foreign_key_check').iterate()];
    const diagnostics = sqliteDiagnosticsFromOpenDatabase(db, resolved);
    report = {
      ok: integrity.length === 1 && integrity[0] === 'ok' && foreignKeys.length === 0,
      file: resolved,
      integrity,
      foreignKeyErrors: foreignKeys,
      ...diagnostics,
    };
  } finally {
    db.close();
    if (cleanupSidecars) {
      const wal = `${resolved}-wal`;
      const shm = `${resolved}-shm`;
      let walIsEmpty = !fs.existsSync(wal);
      try { walIsEmpty ||= fs.statSync(wal).size === 0; } catch { /* absent */ }
      if (walIsEmpty) {
        try { fs.rmSync(wal, { force: true }); } catch { /* best effort */ }
        try { fs.rmSync(shm, { force: true }); } catch { /* best effort */ }
      }
    }
  }
  if (cleanupSidecars && report) {
    const size = (candidate) => { try { return fs.statSync(candidate).size; } catch { return 0; } };
    report.walBytes = size(`${resolved}-wal`);
    report.shmBytes = size(`${resolved}-shm`);
  }
  return report;
}

export async function createWorldDatabaseBackup(saveDir, destination) {
  const target = path.resolve(destination);
  if (fs.existsSync(target)) throw new Error(`backup already exists: ${target}`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const db = openWorldDatabase(saveDir);
  try {
    const pages = await backup(db, target, { rate: 128 });
    const verification = verifyWorldDatabaseFileSync(target, { cleanupSidecars: true });
    if (!verification.ok) throw new Error(`SQLite backup verification failed: ${verification.integrity?.join(', ') ?? verification.error}`);
    return { ...verification, pages };
  } finally {
    db.close();
  }
}

function sqliteDiagnosticsFromOpenDatabase(db, file) {
  const counts = db.prepare(`SELECT
    COUNT(*) AS entities,
    SUM(CASE WHEN kind=0 THEN 1 ELSE 0 END) AS mobiles,
    SUM(CASE WHEN kind=1 THEN 1 ELSE 0 END) AS items,
    SUM(CASE WHEN player_owned=1 THEN 1 ELSE 0 END) AS playerOwned
    FROM entities`).get();
  const accounts = db.prepare('SELECT COUNT(*) AS count FROM accounts').get()?.count ?? 0;
  const generation = db.prepare('SELECT generation FROM world_meta WHERE id=1').get()?.generation ?? 0;
  const size = (candidate) => { try { return fs.statSync(candidate).size; } catch { return 0; } };
  return {
    engine: 'sqlite-wal',
    schemaVersion: WORLD_DATABASE_SCHEMA_VERSION,
    generation: Number(generation) || 0,
    entities: Number(counts?.entities) || 0,
    mobiles: Number(counts?.mobiles) || 0,
    items: Number(counts?.items) || 0,
    playerOwned: Number(counts?.playerOwned) || 0,
    accounts: Number(accounts) || 0,
    databaseBytes: size(file),
    walBytes: size(`${file}-wal`),
    shmBytes: size(`${file}-shm`),
  };
}
