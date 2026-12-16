import { spawnSync } from 'node:child_process';
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import assert from 'node:assert/strict';
import { capacityFaults } from './mixed-patrol.mjs';

const { values } = parseArgs({
  options: {
    levels: { type: 'string', default: '2,3,6' },
    seconds: { type: 'string', default: '60' },
    p95: { type: 'string', default: '100' },
    'rss-mib': { type: 'string' },
    'ai-ms': { type: 'string' },
    label: { type: 'string', default: 'capacity-' + Date.now() },
    events: { type: 'boolean' },
    json: { type: 'boolean' },
  },
});
const levels = values.levels.split(',').map(Number);
const seconds = Number(values.seconds),
  p95 = Number(values.p95),
  label = values.label;
assert.ok(
  levels.every((g, i) => Number.isInteger(g) && g >= 2 && g <= 26 && (!i || g > levels[i - 1])),
  'Use increasing groups, 2..26.',
);
assert.ok(Number.isInteger(seconds) && seconds >= 10 && seconds <= 1200, 'Use 10..1200 seconds per stage.');
assert.ok(Number.isFinite(p95) && p95 > 0, 'Expected a positive movement p95 target in ms.');
const limits = {};
for (const [option, key] of [
  ['rss-mib', 'rssMiB'],
  ['ai-ms', 'aiMs'],
]) {
  if (values[option] === undefined) continue;
  const n = Number(values[option]);
  assert.ok(Number.isFinite(n) && n > 0, 'Use a positive value for --' + option);
  limits[key] = n;
}
assert.match(label, /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,50}$/);
const base = 'artifacts/audit/mixed-runs/';
mkdirSync(base, { recursive: true });
for (const id of [label, ...levels.map((g) => label + '-g' + g)])
  assert.ok(!existsSync(base + id + '.json'), 'Choose an unused label.');
const result = {
  label,
  seconds,
  p95,
  limits,
  events: !!values.events,
  levels,
  stages: [],
  highestPassingClients: 0,
  stopped: null,
};
for (const groups of levels) {
  const id = label + '-g' + groups;
  if (!values.json) console.log('Starting isolated stage', id, groups * 3, 'clients');
  // Each stage has its own disposable data directory and an identical encounter
  // sequence. All clients use real sockets. Avoid carrying GC state or shops
  // with depleted stock from one population into the next.
  const child = spawnSync(
    process.execPath,
    [
      'tools/audit/mixed-shard.mjs',
      '--groups',
      String(groups),
      '--seconds',
      String(seconds),
      '--label',
      id,
      ...(values.events ? ['--events'] : []),
    ],
    {
      windowsHide: true,
      encoding: 'utf8',
      maxBuffer: 1048576,
    },
  );
  const path = base + id + '.json';
  const report = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
  if (child.status !== 0 || !report?.ok || !report.stage) {
    result.stopped = 'Scenario failed at ' + id;
    console.error(child.error?.message ?? child.stderr?.slice(-1400));
    process.exitCode = 1;
    break;
  }
  const stage = report.stage;
  const reasons = capacityFaults(stage, p95, seconds >= 35, limits);
  const summary = {
    id,
    clients: report.clients,
    walkers: stage.walkers,
    journeys: report.encounters.legs?.length ?? 1,
    completed: stage.completed,
    p95Ms: stage.p95Ms,
    missed: stage.missed,
    aiCalls: stage.aiCalls,
    aiMeanMs: stage.aiMeanMs === null ? null : Number(stage.aiMeanMs.toFixed(3)),
    saves: stage.saves,
    saveP95Ms: stage.saves ? stage.saveMs.p95 : null,
    peakMiB: Math.round(stage.rssBytes.max / 1048576),
    retainedMiB: Number((report.retainedHeap[0].after / 1048576).toFixed(2)),
    reasons,
  };
  result.stages.push(summary);
  if (!values.json) console.log(summary);
  if (reasons.length) {
    result.stopped = reasons.join(', ');
    process.exitCode = 1;
    break;
  }
  result.highestPassingClients = report.clients;
}
writeFileSync(base + label + '.json', JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
console.log(
  values.json
    ? JSON.stringify(result)
    : 'Highest passing clients at tested levels: ' +
        result.highestPassingClients +
        ' · ' +
        (result.stopped ?? 'all levels passed'),
);
