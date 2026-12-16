import { makeRigPacket, unpackRig } from './diorama-rig-packet.js';

// Game, inspector and portraits share one lazy decoder. Never keep a worker
// alive on a shard that hasn't supplied an animated body recently.
let worker,
  disabled = false,
  idle = 0,
  seq = 0;
const pending = new Map();
export const rigJobs = { completed: 0, fallback: 0, rejected: 0, cancelled: 0 };

export function shutdownRigDecoder() {
  clearTimeout(idle);
  const old = worker;
  worker = null;
  old?.terminate();
  for (const entry of pending.values()) entry.finish(null);
}
function unavailable() {
  disabled = true;
  shutdownRigDecoder();
}
function decoder() {
  if (disabled || typeof Worker !== 'function') return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./diorama-rig-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => pending.get(data.id)?.finish(data);
    worker.onerror = worker.onmessageerror = unavailable;
  } catch {
    unavailable();
  }
  return worker;
}
function offload(bytes, hash, signal) {
  const lane = decoder();
  if (!lane || pending.size >= 6) return null;
  clearTimeout(idle);
  return new Promise((resolve) => {
    const id = ++seq;
    const abort = () => finish(null);
    const timer = setTimeout(unavailable, 6500);
    function finish(message) {
      if (!pending.delete(id)) return;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      if (!pending.size && worker) idle = setTimeout(shutdownRigDecoder, 30000);
      resolve(message);
    }
    pending.set(id, { finish });
    signal?.addEventListener('abort', abort, { once: true });
    try {
      // Keep the original capped byte stream until startup succeeds. A
      // blocked worker must never trigger a second fetch or skip the hash.
      const copy = bytes.slice();
      lane.postMessage({ id, hash, bytes: copy }, [copy.buffer]);
    } catch {
      unavailable();
    }
  });
}
export async function decodeRig(bytes, hash, signal) {
  signal?.throwIfAborted();
  const result = await offload(bytes, hash, signal);
  if (signal?.aborted) {
    rigJobs.cancelled++;
    signal.throwIfAborted();
  }
  if (result?.error) {
    rigJobs.rejected++;
    throw Error(result.error);
  }
  if (result?.packet) {
    rigJobs.completed++;
    return unpackRig(result.packet);
  }
  rigJobs.fallback++;
  const { packet } = await makeRigPacket(bytes, hash);
  signal?.throwIfAborted();
  return unpackRig(packet);
}
