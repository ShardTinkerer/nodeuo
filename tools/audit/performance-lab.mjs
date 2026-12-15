import { PerformanceLab, loadProfiles } from '../../apps/server/src/systems/performance-lab.js';

const flags = process.argv.slice(2);
const json = flags.includes('--json');
const ids = flags.filter(k => !k.startsWith('--'));
if (!ids.length) ids.push('crossroads');
if (flags.includes('--all')) ids.splice(0, ids.length, ...loadProfiles.map(p => p.id));
if (ids.some(id => !loadProfiles.some(p => p.id === id)) ||
  flags.some(k => k.startsWith('--') && !['--json','--all'].includes(k))) {
  throw Error('Usage: node tools/audit/performance-lab.mjs [crossroads market parade | --all] [--json]');
}
const lab = new PerformanceLab();
const rows = [];
const digests = new Map();
for (const id of ids) {
  const row = await lab.start(id).done;
  rows.push(row);
  const r = row.result;
  if (!r?.ok || (digests.has(id) && r.digest !== digests.get(id))) {
    process.exitCode = 1;
    console.error('Replay failed', id, row.message || r?.checks, r?.digest);
  }
  if (!r) break;
  digests.set(id, r.digest);
  if (!json) {
    console.log(`${id} · ${r.displacements} steps · p95 ${r.pulses.p95} ms · ${r.stepsPerSecond} steps/s · ${r.cache.percent}% cache hits · ${r.stale}/${r.windows} stale · ${r.digest}`);
  }
}
if (json) console.log(JSON.stringify(rows));
