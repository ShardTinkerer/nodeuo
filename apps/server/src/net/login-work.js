// Limit scrypt work submitted to libuv. Leave room for filesystem and DNS
// work on the default four-thread pool. Never retain credentials in metrics.
export class LoginWork {
  constructor({ concurrency = 2, maxWaiting = 32 } = {}) {
    this.concurrency = Math.max(1, Math.min(8, concurrency | 0));
    this.maxWaiting = Math.max(0, Math.min(128, maxWaiting | 0));
    this.waiting = [];
    this.active = 0;
    this.rejected = 0;
    this.completed = 0;
    this.peakWaiting = 0;
    this.peakActive = 0;
    this.lastWaitMs = 0;
  }

  run(work) {
    if (this.active >= this.concurrency && this.waiting.length >= this.maxWaiting) {
      this.rejected++;
      return Promise.resolve({ ok: false, reason: 'busy' });
    }
    return new Promise((resolve, reject) => {
      const queuedAt = performance.now();
      const start = async () => {
        this.lastWaitMs = Number((performance.now() - queuedAt).toFixed(3));
        this.peakActive = Math.max(this.peakActive, ++this.active);
        try {
          resolve(await work());
        } catch (error) {
          reject(error);
        } finally {
          this.completed++;
          this.active--;
          this.waiting.shift()?.();
        }
      };
      if (this.active < this.concurrency) start();
      else this.peakWaiting = Math.max(this.peakWaiting, this.waiting.push(start));
    });
  }

  snapshot() {
    return {
      concurrency: this.concurrency,
      maxWaiting: this.maxWaiting,
      active: this.active,
      waiting: this.waiting.length,
      peakActive: this.peakActive,
      peakWaiting: this.peakWaiting,
      rejected: this.rejected,
      completed: this.completed,
      lastWaitMs: this.lastWaitMs,
    };
  }
}
