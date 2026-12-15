import { Worker } from 'node:worker_threads';

// All inputs are server-side fixtures. A request can only name a scenario.
export const loadProfiles = Object.freeze([
  ...[100,500,1000].map(npcs => Object.freeze({
    id: 'arena'+npcs, title:'Arena · '+npcs+' NPC', players:24, npcs, items:768, steps:64, side:96,
  })),
  Object.freeze({ id: 'crossroads', title: 'Crossroads', players: 16, npcs: 64, items: 512, steps: 64, side: 96 }),
  Object.freeze({ id: 'market', title: 'Market day', players: 64, npcs: 200, items: 1536, steps: 80, side: 112 }),
  Object.freeze({ id: 'parade', title: 'Lantern parade', players: 160, npcs: 440, items: 3072, steps: 96, side: 112 }),
]);

function spawn(profile) {
  return new Worker(new URL('./performance-lab-worker.js', import.meta.url), {
    workerData: { profile }, name: 'nodeuo-replay',
    // No inherited preload scripts, credentials, tracing or data roots.
    env: { NODE_ENV: 'test' }, execArgv: [],
    resourceLimits: { maxOldGenerationSizeMb: 192, maxYoungGenerationSizeMb: 32, stackSizeMb: 4 },
  });
}

export class PerformanceLab {
  constructor({ spawnWorker = spawn, limitMs = 30_000 } = {}) {
    this.spawnWorker = spawnWorker;
    this.limitMs = limitMs;
    this.active = null;
    this.sequence = 0;
    this.history = [];
    this.closed = false;
  }

  status() {
    return { profiles: loadProfiles, active: this.active?.row ?? null, history: this.history };
  }

  start(profile) {
    if (this.closed) throw Error('The performance lab is closing.');
    if (this.active) throw Error('A replay is already in progress.');
    if (!loadProfiles.some(p => p.id === profile)) throw Error('Choose a listed replay.');
    const worker = this.spawnWorker(profile);
    const row = { id: ++this.sequence, profile, startedAt: Date.now(), phase: 'Starting', progress: 0 };
    const job = this.active = { row, worker };
    const stop = (phase, message) => {
      if (job.stopping) return;
      job.stopping = true;
      row.phase = phase;
      if (message) row.message = message;
      // Do not admit another worker until this one has actually exited.
      worker.terminate().catch(() => {});
    };
    job.stop = stop;
    const timeout = setTimeout(() => stop('Failed', 'Time limit exceeded.'), this.limitMs);
    timeout.unref?.();
    job.done = new Promise(resolve => {
      worker.on('message', data => {
        if (job.stopping) return;
        if (data.result) {
          row.result = data.result;
          row.progress = 100;
          stop(data.result.ok ? 'Complete' : 'Failed');
        } else {
          row.phase = data.phase;
          row.progress = data.progress;
        }
      });
      worker.once('error', error => stop('Failed', error.message.slice(0, 200)));
      worker.once('exit', () => {
        clearTimeout(timeout);
        if (!job.stopping) {
          row.phase = 'Failed';
          row.message = 'Replay exited before completing its checks.';
        }
        row.finishedAt = Date.now();
        this.history.unshift(row);
        if (this.history.length > 10) this.history.pop();
        this.active = null;
        resolve(row);
      });
    });
    return job;
  }

  cancel(id) {
    const job = this.active;
    if (!job || job.row.id !== id || job.stopping) throw Error('This replay has already ended.');
    job.stop('Cancelled');
    return job.done;
  }

  dispose() {
    this.closed = true;
    this.active?.stop('Cancelled');
    return this.active?.done;
  }
}
