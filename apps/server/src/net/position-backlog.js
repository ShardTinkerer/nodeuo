// A small number of evictions only needs a compact set of serials. Sustained
// pressure switches to a lazy walk over the viewer's existing visibility
// sets. Neither path retains entity objects or creates a second world copy.
const MAX_PENDING = 4096;
const MAX_MISSED = 512;

function* visibleSerials(state) {
  function* mobile(serial) {
    if (!serial) return;
    yield serial;
    const children = state.ctx.world._childrenByParent?.get(serial);
    if (!children) return;
    for (const child of children) if (!state._visibleItems?.has(child)) yield child;
  }
  yield* mobile(state.mobile?.serial);
  for (const serial of state._visibleMobiles ?? [])
    if (serial !== state.mobile?.serial) yield* mobile(serial);
  yield* state._visibleItems ?? [];
}

export class PositionBacklog extends Map {
  missed = new Map();
  evictions = 0;
  repaired = 0;
  scans = 0;
  peakAgeMs = 0;
  nextRepairAt = 0;
  retryLimit = 128;
  blockedAt = null;
  scanSince = null;
  scan = null;
  repeatAt = null;
  turn = 0;

  get repairing() {
    return this.scanSince !== null || this.missed.size > 0;
  }
  get active() {
    return this.size > 0 || this.repairing;
  }

  remember(serial, queuedAt) {
    if (this.scanSince !== null) {
      // A newer eviction may be behind the live iterator. One more pass
      // suffices for all such evictions, regardless of their count.
      if (this.scan) this.repeatAt ??= queuedAt;
    } else if (this.missed.size >= MAX_MISSED) {
      this.scanSince = this.missed.values().next().value;
      this.missed.clear();
    } else this.missed.set(serial, queuedAt);
  }

  defer(changes, now) {
    for (const { serial, mask } of changes) {
      const current = this.get(serial);
      if (current) {
        current.mask |= mask;
        continue;
      }
      this.missed.delete(serial);
      this.set(serial, { serial, mask, queuedAt: now });
    }
    const excess = this.size - MAX_PENDING;
    if (excess <= 0) return;
    const cursor = this.values();
    for (let i = 0; i < excess; i++) {
      const { serial, queuedAt } = cursor.next().value;
      super.delete(serial);
      this.remember(serial, queuedAt);
      this.evictions++;
    }
  }

  delete(serial) {
    this.missed.delete(serial);
    return super.delete(serial);
  }

  clear() {
    super.clear();
    this.missed.clear();
    this.scan = this.scanSince = this.repeatAt = null;
    this.nextRepairAt = this.turn = 0;
    this.retryLimit = 128;
    this.blockedAt = null;
  }

  ageMs(now) {
    const oldest = Math.min(
      this.values().next().value?.queuedAt ?? now,
      this.missed.values().next().value ?? now,
      this.scanSince ?? now,
      this.size ? (this.blockedAt ?? now) : now,
    );
    return Math.max(0, now - oldest);
  }

  // At most 128 candidates per callback, even when the viewer has moved
  // and every queued serial is now invisible. read() resolves live values.
  takeRepairs(state, limit, read) {
    const batch = [];
    if (!this.scan && this.scanSince !== null) {
      this.scan = visibleSerials(state);
      this.scans++;
    }
    const cursor = this.scan ?? this.missed.keys();
    for (let checked = 0; checked < 128 && batch.length < limit; checked++) {
      const next = cursor.next();
      if (next.done) {
        this.scan = null;
        this.scanSince = this.repeatAt;
        this.repeatAt = null;
        break;
      }
      const serial = next.value >>> 0;
      this.missed.delete(serial);
      if (this.has(serial)) continue;
      const row = read(serial);
      if (row) batch.push(row);
    }
    return batch;
  }
}

// Aggregate only counters for active connections. O(connections), independent
// of the population and queue sizes. No player serials reach the admin UI.
export function positionBacklogMetrics(connections, now = Date.now()) {
  const result = { pending: 0, oldestMs: 0, peakAgeMs: 0, evictions: 0, repaired: 0, repairing: 0, scans: 0 };
  for (const state of connections ?? []) {
    const q = state._nodeUOReplicationPending;
    if (state._closed || !q) continue;
    result.pending += q.size;
    result.evictions += q.evictions ?? 0;
    result.repaired += q.repaired ?? 0;
    result.scans += q.scans ?? 0;
    if (q.repairing) result.repairing++;
    result.oldestMs = Math.max(result.oldestMs, q.ageMs?.(now) ?? 0);
    result.peakAgeMs = Math.max(result.peakAgeMs, q.peakAgeMs ?? 0, result.oldestMs);
  }
  return result;
}
