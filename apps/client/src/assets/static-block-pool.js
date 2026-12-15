// Dense city ranges are decoded off-thread. Small terrain requests and
// saturated pools fall back immediately, without a second network fetch.
const lanes = new Set();
let disabled = false;
export const staticJobs = { batches: 0, blocks: 0, retries: 0 };
export async function decodeStaticBatch(view, rows, base) {
  if (!view || disabled || typeof Worker !== 'function' || rows.length < 2) return null;
  const lo = rows[0].offset - base;
  const hi = Math.max(...rows.map((r) => r.offset + r.size - base));
  if (lo < 0 || hi > view.byteLength || hi - lo < 4096 || hi - lo > 1024 * 1024) return null;
  let lane = [...lanes].find((l) => !l.busy);
  if (!lane) {
    if (lanes.size >= (globalThis.navigator?.hardwareConcurrency >= 4 ? 2 : 1)) return null;
    try {
      lane = { worker: new Worker(new URL('./static-block-worker.js', import.meta.url), { type: 'module' }) };
      lanes.add(lane);
    } catch {
      disabled = true;
      return null;
    }
  }
  clearTimeout(lane.idle);
  lane.busy = true;
  return new Promise((resolve) => {
    const stop = () => {
      lanes.delete(lane);
      lane.worker.terminate();
    };
    const timer = setTimeout(() => finish(null), 1200);
    function finish(result) {
      if (!lane.busy) return;
      lane.busy = false;
      clearTimeout(timer);
      lane.worker.onmessage = lane.worker.onerror = lane.worker.onmessageerror = null;
      if (!result) {
        staticJobs.retries++;
        stop();
      } else {
        staticJobs.batches++;
        staticJobs.blocks += rows.length;
        lane.idle = setTimeout(stop, 60000);
      }
      resolve(result);
    }
    lane.worker.onmessage = (e) => finish(e.data?.length === rows.length ? e.data : null);
    lane.worker.onerror = lane.worker.onmessageerror = () => {
      disabled = true;
      finish(null);
    };
    try {
      const bytes = view.buffer.slice(view.byteOffset + lo, view.byteOffset + hi);
      const ranges = rows.map((r) => [r.offset - base - lo, r.size]);
      lane.worker.postMessage({ bytes, ranges }, [bytes]);
    } catch {
      finish(null);
    }
  });
}
