import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { EntityDirty } from './interest-management.js';
import { persistentItemParent } from './character-inventory.js';
import {
  sqliteCheckpointSync,
  sqliteDiagnosticsSync,
  writeWorldBatchSync,
} from './sqlite-store.js';

const journalsByDirectory = new Map();
const SKIP_KEYS = new Set(['client', '_world']);

function fallbackEncode(entity) {
  const seen = new WeakSet();
  return JSON.parse(JSON.stringify(entity, (key, value) => {
    if (SKIP_KEYS.has(key) || typeof value === 'function') return undefined;
    if (typeof value === 'bigint') return { $bigint: String(value) };
    if (value instanceof Set) return { $set: [...value] };
    if (value instanceof Map) return { $map: [...value] };
    if (value && typeof value === 'object') {
      if (seen.has(value)) return undefined;
      seen.add(value);
    }
    return value;
  }));
}

function mobileBelongsToPlayer(world, mobile) {
  if (mobile?.isPlayer || mobile?.client) return true;
  let owner = Number(mobile?.controlMaster) >>> 0;
  const visited = new Set();
  while (owner && visited.size < 64 && !visited.has(owner)) {
    visited.add(owner);
    const parent = world?.mobiles?.get(owner);
    if (!parent) return false;
    if (parent.isPlayer || parent.client) return true;
    owner = Number(parent.controlMaster) >>> 0;
  }
  return false;
}

function itemBelongsToPlayer(world, item) {
  let parent = Number(persistentItemParent(item, world)) >>> 0;
  const visited = new Set();
  while (parent && visited.size < 256 && !visited.has(parent)) {
    visited.add(parent);
    const mobile = world?.mobiles?.get(parent);
    if (mobile) return mobileBelongsToPlayer(world, mobile);
    const container = world?.items?.get(parent);
    if (!container) return false;
    parent = Number(persistentItemParent(container, world)) >>> 0;
  }
  return false;
}

export class WorldMutationJournal {
  constructor(saveDir, {
    enabled = process.env.UO_INCREMENTAL_WAL !== '0',
    flushIntervalMs = Number(process.env.UO_WAL_FLUSH_MS ?? 250),
    batchSize = Number(process.env.UO_SQLITE_BATCH_SIZE ?? 2048),
    serializeMobile = fallbackEncode,
    serializeItem = fallbackEncode,
    serializeMeta = () => ({}),
  } = {}) {
    this.saveDir = path.resolve(saveDir);
    this.enabled = enabled === true;
    this.flushIntervalMs = Math.max(25, flushIntervalMs | 0);
    this.batchSize = Math.max(64, Math.min(16_384, batchSize | 0));
    this.serializeMobile = serializeMobile;
    this.serializeItem = serializeItem;
    this.serializeMeta = serializeMeta;
    this.sequence = 0;
    this.pending = new Map();
    this._domainKeys = new Set();
    this._domainDepth = 0;
    this._entityBatch = null;
    this.world = null;
    this.scheduler = null;
    this._unsubscribe = null;
    this._timer = null;
    this._worker = null;
    this._rpcId = 0;
    this._rpcPending = new Map();
    this._writeTail = Promise.resolve();
    this._closed = false;
    this.metaDirty = false;
    this.stats = {
      queued: 0, coalesced: 0, written: 0, removed: 0, bytes: 0, flushes: 0,
      checkpoints: 0, lastFlushMs: 0, lastError: null, lastStages: null,
    };
    journalsByDirectory.set(this.saveDir, this);
  }

  recover() {
    // SQLite replays its own WAL while opening the database.
    return { recovered: 0, corruptLines: 0 };
  }

  attach(world, scheduler = null) {
    this._stopTimer();
    this.world = world;
    journalsByDirectory.set(this.saveDir, this);
    this.scheduler = scheduler;
    this._closed = false;
    world.mutationJournal = this;
    if (!this.enabled) return this;
    this._unsubscribe = world.interest?.onDirty?.((serial, mask, kind, revision) => {
      this.queue(serial, mask, kind, revision);
    });
    const flush = () => {
      if (this._autoFlush || (!this.pending.size && !this.metaDirty)) return;
      this._autoFlush = this.flushAsync(this.batchSize)
        .catch((error) => { this.stats.lastError = String(error?.message ?? error).slice(0, 1000); })
        .finally(() => { this._autoFlush = null; });
    };
    this._timer = scheduler?.every
      ? scheduler.every('world-sqlite-wal', this.flushIntervalMs, flush)
      : setInterval(flush, this.flushIntervalMs);
    this._timer?.unref?.();
    return this;
  }

  configure({ flushIntervalMs, batchSize } = {}) {
    let restart = false;
    if (Number.isFinite(Number(flushIntervalMs))) {
      const next = Math.max(25, Math.min(60_000, Number(flushIntervalMs) | 0));
      restart = next !== this.flushIntervalMs;
      this.flushIntervalMs = next;
    }
    if (Number.isFinite(Number(batchSize))) {
      this.batchSize = Math.max(64, Math.min(16_384, Number(batchSize) | 0));
    }
    if (restart && this.world) this.attach(this.world, this.scheduler);
    return this.snapshot();
  }

  queue(serialLike, mask = EntityDirty.All, kind = 'entity', revision = 0) {
    if (!this.enabled || this._closed) return false;
    const serial = Number(serialLike) >>> 0;
    if (!serial || (kind !== 'mobile' && kind !== 'item')) return false;
    const key = `${kind}:${serial}`;
    const previous = this.pending.get(key);
    if (previous) this.stats.coalesced++;
    this.pending.delete(key);
    this.pending.set(key, {
      group: previous?.group,
      serial,
      kind,
      mask: ((previous?.mask ?? 0) | Number(mask)) >>> 0,
      revision: Math.max(previous?.revision ?? 0, Number(revision) || 0),
      sequence: ++this.sequence,
    });
    if (this._domainDepth > 0) this._domainKeys.add(key);
    this._entityBatch?.add(key);
    this.stats.queued++;
    return true;
  }

  /** Queue registry/config metadata for the next entity transaction. */
  markMetaDirty() {
    if (!this.enabled || this._closed || !this.world) return false;
    this.metaDirty = true;
    return true;
  }

  /** Collect dirty records from a synchronous gameplay operation. A later
   * update to one of them must still commit with all its peers. Independent
   * purchases do not have to serialize the entire world metadata registry. */
  withEntities(commit) {
    if (!this.enabled || this._closed || this._entityBatch) return commit();
    const keys = this._entityBatch = new Set();
    try { return commit(); }
    finally {
      this._entityBatch = null;
      this._linkEntities(keys);
    }
  }

  _linkEntities(keys) {
    if (keys.size < 2) return;
    // Merge overlapping operations through their shared stack or container.
    // Always grow the largest existing set, avoiding repeated copying for a
    // busy customer who buys from multiple vendors before the next flush.
    let combined = null;
    const groups = new Set();
    for (const key of keys) {
      const group = this.pending.get(key)?.group;
      if (!group) continue;
      groups.add(group);
      if (!combined || combined.size < group.size) combined = group;
    }
    combined ??= new Set();
    const include = (key) => {
      const record = this.pending.get(key);
      if (!record) return;
      combined.add(key);
      record.group = combined;
    };
    for (const group of groups) if (group !== combined) for (const key of group) include(key);
    for (const key of keys) include(key);
  }

  /** Group dirty entities touched by a synchronous gameplay commit with
   * its registry state. A later coalesced mark keeps the key in this group.
   * Gameplay must still validate inputs before changing anything. */
  withWorldMeta(commit) {
    this._domainDepth++;
    try { return commit(); }
    finally { this._domainDepth--; }
  }

  _workerForWrites() {
    if (this._worker) return this._worker;
    const here = path.dirname(fileURLToPath(import.meta.url));
    const worker = new Worker(path.join(here, 'sqlite-persistence-worker.js'));
    worker.on('message', (message) => {
      const pending = this._rpcPending.get(message?.id);
      if (!pending) return;
      this._rpcPending.delete(message.id);
      if (this._rpcPending.size === 0) worker.unref();
      if (message.ok) pending.resolve(message.result ?? {});
      else pending.reject(new Error(message.error ?? 'SQLite persistence worker failed'));
    });
    const failWorker = (error) => {
      if (this._worker !== worker) return;
      this.stats.lastError = String(error?.message ?? error).slice(0, 1000);
      for (const pending of this._rpcPending.values()) pending.reject(error);
      this._rpcPending.clear();
      this._worker = null;
    };
    worker.on('error', failWorker);
    worker.on('exit', (code) => failWorker(new Error(`SQLite persistence worker exited (${code})`)));
    worker.unref();
    this._worker = worker;
    return worker;
  }

  _rpc(operation, extra = {}) {
    const worker = this._workerForWrites();
    worker.ref();
    const id = ++this._rpcId;
    return new Promise((resolve, reject) => {
      this._rpcPending.set(id, { resolve, reject });
      try { worker.postMessage({ id, operation, saveDir: this.saveDir, ...extra }); }
      catch (error) {
        this._rpcPending.delete(id);
        if (!this._rpcPending.size) worker.unref();
        reject(error);
      }
    });
  }

  _takeBatch(limit, { slice = false, includeMeta = false } = {}) {
    // Limit both capture time and structured-clone size. Metadata-coupled
    // entities are always committed together, even above this soft budget.
    const deadline = slice && !this._domainKeys.size ? performance.now() + 4 : Infinity;
    if (slice) limit = Math.min(limit, 768);
    const rows = [];
    const removals = [];
    const keys = [];
    let entries = this.pending;
    if (this._domainKeys.size > 0) {
      // Keep the usual FIFO budget for unrelated work. Only the touched
      // keys may exceed that budget, never the entire pending queue.
      entries = new Map();
      for (const [key, value] of this.pending) {
        entries.set(key, value);
        if (entries.size >= limit) break;
      }
      for (const key of this._domainKeys) {
        if (this.pending.has(key)) entries.set(key, this.pending.get(key));
      }
      limit = entries.size;
    }
    let groups;
    const capture = (key, pending) => {
      const entity = pending.kind === 'mobile'
        ? this.world?.mobiles?.get(pending.serial)
        : this.world?.items?.get(pending.serial);
      // Several changes can share this batch. The current world state
      // determines whether to persist a row or delete it.
      if (!entity) {
        removals.push(pending.serial);
      } else {
        const data = pending.kind === 'mobile'
          ? this.serializeMobile(entity)
          : this.serializeItem(entity);
        rows.push({
          kind: pending.kind,
          revision: pending.revision || pending.sequence,
          playerOwned: pending.kind === 'mobile'
            ? mobileBelongsToPlayer(this.world, entity)
            : itemBelongsToPlayer(this.world, entity),
          data,
        });
      }
      keys.push(key);
    };
    let nextCheck = 64;
    for (const [key, pending] of entries) {
      if (pending.group) {
        if (groups?.has(pending.group)) continue;
        (groups ??= new Set()).add(pending.group);
        for (const peer of pending.group) {
          const record = this.pending.get(peer);
          if (record?.group === pending.group) capture(peer, record);
        }
      } else capture(key, pending);
      // A metadata transaction can span more than the ordinary FIFO limit.
      if (this._domainKeys.size) continue;
      if (keys.length >= limit) break;
      if (keys.length >= nextCheck && deadline !== Infinity) {
        if (performance.now() >= deadline) break;
        nextCheck = keys.length + 64;
      }
    }
    const batch = { rows, removals, keys, groups };
    // Finish serialization before removing any pending entries. A throwing
    // metadata producer must leave the entire transaction available to retry.
    if (this._domainKeys.size > 0 || includeMeta) {
      batch.generation = Math.max(1, (this.world._saveGeneration | 0) + 1);
      this.world._saveGeneration = batch.generation;
      batch.meta = this._meta();
      this.metaDirty = false;
      this._domainKeys.clear();
    }
    for (const key of keys) this.pending.delete(key);
    return batch;
  }

  _restoreBatch(batch) {
    if (batch?.meta) {
      this.metaDirty = true;
      for (const key of batch.keys) this._domainKeys.add(key);
    }
    for (const row of batch?.rows ?? []) {
      this.queue(row.data.serial, EntityDirty.All, row.kind, row.revision);
    }
    for (const serial of batch?.removals ?? []) {
      const kind = serial >= 0x40000000 ? 'item' : 'mobile';
      this.queue(serial, EntityDirty.Removed, kind);
    }
    for (const group of batch?.groups ?? []) this._linkEntities(group);
  }

  _meta() {
    return {
      version: 1,
      serials: {
        nextMobile: this.world?.serial?.nextMobile,
        nextItem: this.world?.serial?.nextItem,
      },
      worldMeta: this.serializeMeta(this.world),
    };
  }

  _enqueue(task) {
    const next = this._writeTail.catch(() => {}).then(task);
    this._writeTail = next;
    return next;
  }

  /** Order a small durable domain transaction after older worker writes and
   * before subsequent flush snapshots. The task must apply its in-memory
   * result before returning so later batches observe the committed state. */
  runExclusive(task) {
    if (this._closed) return Promise.reject(new Error('World persistence is closed'));
    return this._enqueue(task);
  }

  flushAsync(limit = this.batchSize) {
    if (!this.pending.size && !this.metaDirty) return Promise.resolve({ rows: 0, removals: 0, bytes: 0, ms: 0 });
    return this._flush(Math.max(1, limit | 0), false);
  }

  flushAllAsync({ includeMeta = true } = {}) {
    return this._flush(Infinity, includeMeta);
  }

  _flush(limit, includeMeta) {
    if (!this.enabled || !this.world) return Promise.resolve({ rows: 0, removals: 0, bytes: 0, ms: 0 });
    const requested = performance.now();
    return this._enqueue(async () => {
      const started = performance.now();
      const stages = {
        queueMs: started - requested, prepareMs: 0, maxPrepareMs: 0,
        dispatchMs: 0, workerMs: 0, lockMs: 0, writeMs: 0, commitMs: 0, transactions: 0,
      };
      const total = { rows: 0, removals: 0, changes: 0, bytes: 0, ms: 0, stages };
      const drain = limit === Infinity;
      let inFlight;
      const write = async (batch, prepareStart) => {
        inFlight = batch;
        const { rows, removals, meta, generation } = batch;
        const dispatch = performance.now();
        const prepareMs = dispatch - prepareStart;
        stages.prepareMs += prepareMs;
        stages.maxPrepareMs = Math.max(stages.maxPrepareMs, prepareMs);
        // Retry bookkeeping stays on the main thread.
        const sent = this._rpc('write', { batch: { rows, removals, meta, generation } });
        const waiting = performance.now();
        stages.dispatchMs += waiting - dispatch;
        const result = await sent;
        inFlight = null;
        stages.workerMs += performance.now() - waiting;
        stages.transactions++;
        for (const key of ['lockMs', 'writeMs', 'commitMs']) stages[key] += result.stages?.[key] ?? 0;
        for (const key of ['rows', 'removals', 'changes', 'bytes']) total[key] += result[key] ?? 0;
        this.stats.written += result.rows ?? 0;
        this.stats.removed += result.removals ?? 0;
        this.stats.bytes += result.bytes ?? 0;
        this.stats.flushes++;
      };
      try {
        let remaining = limit;
        while (remaining > 0 && (this.pending.size || (!drain && this.metaDirty))) {
          const prepareStart = performance.now();
          const batch = this._takeBatch(drain ? this.batchSize : remaining, {
            slice: true, includeMeta: !drain && this.metaDirty,
          });
          if (!batch.keys.length && !batch.meta) break;
          remaining -= batch.keys.length;
          await write(batch, prepareStart);
          if (!remaining || !this.pending.size) break;
          await new Promise((resolve) => setImmediate(resolve));
        }
        if (includeMeta) {
          const prepareStart = performance.now();
          const generation = Math.max(1, (this.world._saveGeneration | 0) + 1);
          this.world._saveGeneration = generation;
          const meta = this._meta();
          this.metaDirty = false;
          await write({ meta, generation, keys: [] }, prepareStart);
        }
      } catch (error) {
        this._restoreBatch(inFlight);
        if (includeMeta) this.metaDirty = true;
        this.stats.lastError = String(error?.message ?? error).slice(0, 1000);
        throw error;
      }
      total.ms = Number((performance.now() - started).toFixed(3));
      for (const key in stages) stages[key] = Number(stages[key].toFixed(3));
      this.stats.lastStages = stages;
      this.stats.lastFlushMs = total.ms;
      this.stats.lastError = null;
      return total;
    });
  }

  flushSync(limit = Infinity, { includeMeta = false } = {}) {
    if (!this.enabled || !this.world) return { rows: 0, removals: 0, bytes: 0, ms: 0 };
    const batch = this._takeBatch(Number.isFinite(limit) ? Math.max(1, limit | 0) : Number.MAX_SAFE_INTEGER, { includeMeta });
    if (!batch.keys.length && !batch.meta) return { rows: 0, removals: 0, bytes: 0, ms: 0 };
    let result;
    try { result = writeWorldBatchSync(this.saveDir, batch); }
    catch (error) { this._restoreBatch(batch); throw error; }
    this.stats.lastStages = result.stages;
    this.stats.written += result.rows ?? 0;
    this.stats.removed += result.removals ?? 0;
    this.stats.bytes += result.bytes ?? 0;
    this.stats.flushes++;
    this.stats.lastFlushMs = result.ms ?? 0;
    return result;
  }

  beginCheckpoint() {
    while (this.pending.size) this.flushSync(this.batchSize);
    return this.sequence;
  }

  commitCheckpoint() {
    const result = sqliteCheckpointSync(this.saveDir, 'PASSIVE');
    this.stats.checkpoints++;
    return result;
  }

  waitForIdle() { return this._writeTail.catch(() => {}); }

  _stopTimer() {
    this._unsubscribe?.();
    this._unsubscribe = null;
    if (typeof this._timer?.cancel === 'function') this._timer.cancel();
    else if (this._timer) clearInterval(this._timer);
    this._timer = null;
  }

  async closeAsync() {
    this._stopTimer();
    if (this.world && this.enabled) await this.flushAllAsync({ includeMeta: true });
    try {
      if (this._worker) await this._rpc('checkpoint', { mode: 'TRUNCATE' });
      if (this._worker) await this._rpc('close');
    } finally {
      const worker = this._worker;
      this._worker = null;
      await worker?.terminate?.();
      this._closed = true;
      if (journalsByDirectory.get(this.saveDir) === this) journalsByDirectory.delete(this.saveDir);
    }
  }

  close() {
    this._stopTimer();
    if (this.world && this.enabled && (this.pending.size || this.metaDirty)) {
      this.flushSync(Infinity, { includeMeta: true });
    }
    this._closed = true;
    if (journalsByDirectory.get(this.saveDir) === this) journalsByDirectory.delete(this.saveDir);
  }

  snapshot() {
    let database = null;
    try { database = sqliteDiagnosticsSync(this.saveDir); } catch { /* database may be busy */ }
    return {
      ...this.stats,
      enabled: this.enabled,
      pending: this.pending.size,
      sequence: this.sequence,
      flushIntervalMs: this.flushIntervalMs,
      batchSize: this.batchSize,
      database,
    };
  }
}

export function createWorldMutationJournal(saveDir, options) {
  return new WorldMutationJournal(saveDir, options);
}

export function mutationJournalDiagnostics(saveDir) {
  return journalsByDirectory.get(path.resolve(saveDir))?.snapshot?.() ?? null;
}
