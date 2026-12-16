export const MAX_FLUSH_FRAMES = 128;
export const MAX_FLUSH_BYTES = 512 * 1024;
const MAX_LATEST = 512;
const now = () => performance.now();

export function replacementKey(message) {
  return String(
    message.replace ?? `${message.feature}:${message.payload?.serial ?? message.payload?.target ?? ''}`,
  );
}

// A caller may reclaim a deferred position frame directly, so account
// for bytes in delete() as well as when flushing or replacing a key.
export class LatestQueue extends Map {
  bytes = 0;
  evicted = 0;
  put(key, message, bytes, limit, queuedAt = now()) {
    this.delete(key);
    while (this.size && (this.size >= MAX_LATEST || this.bytes + bytes > limit)) {
      this.delete(this.keys().next().value);
      this.evicted++;
    }
    this.set(key, { message, bytes, queuedAt });
    this.bytes += bytes;
  }
  delete(key) {
    const row = this.get(key);
    if (!row) return false;
    this.bytes -= row.bytes;
    return super.delete(key);
  }
  clear() {
    this.bytes = 0;
    super.clear();
  }
}

// Movement is the common case (mask 1). Track other masks only if a
// sender actually uses one. Removing an actor never scans other actors.
export function rememberDelta(state, serial, mask, key, signature) {
  const cache = state._lastEntityDelta;
  cache.delete(key);
  cache.set(key, signature);
  if (mask !== 1) {
    const extras = (state._extraDeltaKeys ??= new Map());
    if (!extras.has(serial)) extras.set(serial, new Set());
    extras.get(serial).add(key);
  }
  if (cache.size > 4096) forgetSignature(state, cache.keys().next().value);
}
function forgetSignature(state, key) {
  state._lastEntityDelta.delete(key);
  if (!state._extraDeltaKeys?.size || state._deferredCosmetic.has('entity:' + key)) return;
  const serial = Number(key.slice(0, key.indexOf(':')));
  const extras = state._extraDeltaKeys.get(serial);
  if (extras?.delete(key) && !extras.size) state._extraDeltaKeys.delete(serial);
}
export function releaseCosmetic(state, key) {
  state._deferredCosmetic.delete(key);
  // A queued mask can outlive its signature when more than 4,096
  // unrelated updates were sent before the next drain.
  if (!state._extraDeltaKeys?.size || !key.startsWith('entity:')) return;
  const token = key.slice(7);
  if (!state._lastEntityDelta.has(token)) forgetSignature(state, token);
}
export function discardCosmetic(state, key) {
  state._deferredCosmetic.delete(key);
  if (key.startsWith('entity:')) forgetSignature(state, key.slice(7));
}
export function clearActor(state, serial) {
  if (!state._lastEntityDelta.size && !state._deferredCosmetic.size) return;
  const clear = (key) => {
    state._lastEntityDelta.delete(key);
    if (state._deferredCosmetic.delete('entity:' + key)) state.backpressureStats.invalidated++;
  };
  clear(serial + ':1');
  const extra = state._extraDeltaKeys?.get(serial);
  if (extra) {
    for (const key of extra) clear(key);
    state._extraDeltaKeys.delete(serial);
  }
}
function serialAt(p, i) {
  return ((p[i] << 24) | (p[i + 1] << 16) | (p[i + 2] << 8) | p[i + 3]) >>> 0;
}
export function classicBoundary(state, packet) {
  const offset = packet[0] === 0x78 ? 3 : 1;
  if (packet.length >= offset + 4) clearActor(state, serialAt(packet, offset));
}
export function outsideView(state, packet) {
  if (packet[0] !== 0x77 || packet.length < 5 || !state._visibleMobiles) return false;
  const serial = serialAt(packet, 1);
  return serial !== state.mobile?.serial && !state._visibleMobiles.has(serial);
}

export function outboundSnapshot(connections, at = now()) {
  const out = {
    connections: 0,
    waiting: 0,
    slow: 0,
    socketBytes: 0,
    oldestMs: 0,
    classic: 0,
    reliable: 0,
    reliableBytes: 0,
    latest: 0,
    latestBytes: 0,
    invalidated: 0,
    superseded: 0,
    expired: 0,
    evicted: 0,
    yields: 0,
    peakFrames: 0,
  };
  for (const s of connections ?? []) {
    if (s._closed) continue;
    out.connections++;
    const bytes = Number(s.ws?.bufferedAmount) || 0;
    out.socketBytes += bytes;
    const slow = bytes > (s.backpressureLimits?.soft ?? Infinity);
    if (slow) out.slow++;
    const fifo = s._nodeUOJsonReliableQueue,
      head = s._nodeUOJsonReliableHead ?? 0;
    const reliable = (fifo?.length ?? 0) - head;
    const latest = s._nodeUOJsonDeferred;
    const classic = s._deferredCosmetic;
    if (slow || classic?.size || latest?.size || reliable) {
      out.waiting++;
      let front = Math.min(fifo?.[head]?.queuedAt ?? at, classic?.values().next().value?.queuedAt ?? at);
      // A token-limited retry may move an older envelope to the tail.
      if (latest?.size) for (const row of latest.values()) front = Math.min(front, row.queuedAt ?? at);
      out.oldestMs = Math.max(out.oldestMs, Math.round(at - front));
    }
    out.classic += classic?.size ?? 0;
    out.latest += latest?.size ?? 0;
    out.latestBytes += latest?.bytes ?? 0;
    out.evicted += latest?.evicted ?? 0;
    out.reliable += reliable;
    out.reliableBytes += s._nodeUOJsonReliableBytes ?? 0;
    const stats = s.backpressureStats;
    out.invalidated += stats?.invalidated ?? 0;
    out.superseded += stats?.superseded ?? 0;
    out.expired += (stats?.staleDropped ?? 0) + (s.nodeUOJsonStats?.expired ?? 0);
    out.yields += (stats?.jsonYields ?? 0) + (stats?.cappedTurns ?? 0);
    out.peakFrames = Math.max(out.peakFrames, stats?.peakFlushFrames ?? 0);
  }
  return out;
}
