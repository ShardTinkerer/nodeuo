import { Worker, workerData, parentPort } from 'node:worker_threads';
import { hitChance, rollDamage, swingDelayMs } from '../combat-formulas.js';

// Rehearsals use the live catalogue's base stats and the shard's actual melee
// formulas. A private PRNG keeps the battle reproducible without ever reseeding
// other sessions, AI, item drops or authentication.
export function simulate({ seed, team, seconds = 60 }) {
  let random = seed >>> 0;
  const rng = () => (random = (Math.imul(1664525, random) + 1013904223) >>> 0) / 4294967296;
  const actors = team.map((member, index) => ({
    ...member,
    index,
    hp: member.hpMax,
    at: 0,
    damage: 0,
    swings: 0,
    steps: 0,
  }));
  const trace = [];
  let time = 0;
  for (let turn = 0; turn < 15000; turn++) {
    let a = null;
    for (const c of actors) if (c.hp > 0 && (!a || c.at < a.at)) a = c;
    if (!a || a.at > seconds * 1000) break;
    const t = actors
      .filter((c) => c.hp > 0 && c.side !== a.side)
      .sort((l, r) => Math.abs(l.x - a.x) - Math.abs(r.x - a.x) || l.index - r.index)[0];
    if (!t) break;
    time = a.at;
    if (Math.abs(a.x - t.x) > 1) {
      a.x += Math.sign(t.x - a.x);
      a.at += 400;
      a.steps++;
      continue;
    }
    const damage = rng() < hitChance(a, t) ? rollDamage(a, t, rng) : 0;
    a.damage += Math.min(t.hp, damage);
    a.swings++;
    t.hp = Math.max(0, t.hp - damage);
    if (trace.length < 256) trace.push({ time, from: a.index, to: t.index, damage, hp: t.hp });
    a.at += Math.max(250, a.attackInterval ?? swingDelayMs(a));
  }
  const survivors = [0, 1].map((n) => actors.filter((a) => a.side === n && a.hp > 0).length);
  return {
    seed,
    time,
    survivors,
    trace,
    actors: actors.map(({ kind, side, hp, damage, swings, steps }) => ({
      kind,
      side,
      hp,
      damage,
      swings,
      steps,
    })),
  };
}
export function batch(input) {
  const first = simulate(input);
  let wins = 0,
    losses = 0,
    time = 0;
  for (let i = 0; i < input.samples; i++) {
    const run = i ? simulate({ ...input, seed: input.seed + i }) : first;
    if (!run.survivors[1]) wins++;
    else if (!run.survivors[0]) losses++;
    time += run.time;
  }
  return { ...first, wins, losses, samples: input.samples, average: Math.round(time / input.samples) };
}
if (workerData?.job === 'lab-battle') parentPort.postMessage(batch(workerData.input));
function inWorker(input) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), {
      workerData: { job: 'lab-battle', input },
      execArgv: [],
    });
    const timer = setTimeout(() => {
      worker.terminate();
      reject(Error('Trial budget exceeded. Reduce the number of samples.'));
    }, 10000);
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', (code) => {
      clearTimeout(timer);
      if (code) reject(Error('Trial worker stopped.'));
    });
  });
}
export function createRehearsal(ctx) {
  let current = null,
    previous = null,
    busy = false;
  const recent = [];
  const log = (kind, a, b, n) => {
    recent.push({ kind, at: Date.now(), a: a?.name, b: b?.name, n });
    if (recent.length > 60) recent.shift();
  };
  ctx.world.events.on('combat:damage', (e) => log('hit', e.attacker, e.victim, e.amount));
  ctx.world.events.on('mobile:killed', (e) => log('death', e.killer, e.victim ?? e.mobile));
  return {
    status: () => ({ current, previous, recent: recent.slice(-12), busy }),
    async action(op, params) {
      if (op !== 'run' || busy) throw Error('Trial unavailable.');
      const { seed, samples, groups } = params;
      if (
        !Number.isInteger(seed) ||
        seed < 0 ||
        seed > 0xffffffff ||
        !Number.isInteger(samples) ||
        samples < 1 ||
        samples > 100 ||
        !Array.isArray(groups) ||
        groups.length !== 2
      )
        throw Error('Invalid trial parameters.');
      const team = [];
      for (const [side, { kind, count }] of groups.entries()) {
        const cfg = ctx.monsters.get(kind);
        if (!cfg || !Number.isInteger(count) || count < 1 || count > 10)
          throw Error('Choose a creature and 1 to 10 copies.');
        for (let i = 0; i < count; i++) {
          const stat = (v, fallback) =>
            Number.isFinite(v) ? v : Array.isArray(v) ? Number(v[0]) || fallback : fallback;
          const str = stat(cfg.str, 50),
            dex = stat(cfg.dex, 50);
          team.push({
            kind,
            side,
            x: side ? 6 : -6,
            str,
            dex,
            stam: dex,
            int: stat(cfg.int, 30),
            hpMax: Math.max(1, stat(cfg.hpMax ?? cfg.hp, str)),
            attackInterval: stat(cfg.attackInterval, 2000),
            weaponSkill: stat(cfg.weaponSkill, Math.min(100, Math.floor(str * 0.7))),
            armor: stat(cfg.armor ?? cfg.ar, Math.floor(str / 10)),
            skills: cfg.skills ?? {},
          });
        }
      }
      busy = true;
      try {
        const input = { team, seed, samples };
        const result = await inWorker(input);
        previous = current;
        current = { ...result, groups };
        return { input, result };
      } finally {
        busy = false;
      }
    },
  };
}
