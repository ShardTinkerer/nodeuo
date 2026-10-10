import { Worker } from 'node:worker_threads';

// Reuse Sharp workers for the whole export. Repeatedly loading libvips in
// short-lived isolates exhausted Windows TLS slots during large exports.
export class GfxV2WorkerPool {
  constructor(size = 6) {
    this.closed = false;
    this.failure = null;
    this.active = null;
    this.workers = Array.from({ length: size }, () => {
      const record = { worker: new Worker(new URL('./gfxv2-ai-worker.mjs', import.meta.url)), busy: false };
      record.worker.on('message', result => {
        const active = this.active;
        if (!active || !record.busy) return;
        record.busy = false;
        if (result.type === 'error') { this.fail(new Error(result.error)); return; }
        try { active.onResult(result); } catch (error) { this.fail(error); return; }
        active.completed++;
        if (active.completed === active.entries.length) { this.active = null; active.resolve(); }
        else this.dispatch(record);
      });
      record.worker.on('error', error => this.fail(error));
      record.worker.on('exit', code => {
        if (!this.closed) this.fail(new Error(`Image worker exited unexpectedly (${code})`));
      });
      return record;
    });
  }

  fail(error) {
    this.failure ??= error;
    const active = this.active;
    this.active = null;
    active?.reject(this.failure);
  }

  dispatch(record) {
    const active = this.active;
    if (!active || record.busy || active.cursor >= active.entries.length) return;
    const index = active.cursor++;
    record.busy = true;
    try { record.worker.postMessage(active.task(active.entries[index], index)); }
    catch (error) { this.fail(error); }
  }

  async run(entries, task, onResult = () => {}) {
    if (this.closed || this.failure) throw this.failure ?? new Error('Image worker pool is closed');
    if (this.active) throw new Error('Concurrent jobs need separate image worker pools');
    if (!entries.length) return;
    await new Promise((resolve, reject) => {
      this.active = { entries, task, onResult, cursor: 0, completed: 0, resolve, reject };
      for (const record of this.workers) this.dispatch(record);
    });
  }

  async close() {
    this.closed = true;
    if (this.active) this.fail(new Error('Image worker pool closed during a job'));
    await Promise.allSettled(this.workers.map(({ worker }) => worker.terminate()));
  }
}
