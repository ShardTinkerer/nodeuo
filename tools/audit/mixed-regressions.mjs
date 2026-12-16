import { isDeepStrictEqual } from 'node:util';

// A single noisy run should not fail solely because a sub-ms timer doubled.
// Relative and absolute thresholds must both be crossed.
function measurements(r) {
  const rows = [];
  const add = (name, value, floor = 1, unit = 'ms') => rows.push({ name, value, floor, unit });
  for (const phase of [
    'total',
    'startup',
    'login',
    'encounters',
    'firstShutdown',
    'restart',
    'secondShutdown',
  ])
    add('phase.' + phase, r.phasesMs?.[phase], 50);
  for (const key of ['rssBytes', 'heapUsedBytes']) {
    add('peak.' + key, r.profiler?.[key]?.max / 1048576, 8, 'MiB');
    add('median.' + key, r.profiler?.[key]?.p50 / 1048576, 8, 'MiB');
  }
  if (r.walkingIntervals?.count) add('movement.loop.p95', r.walkingIntervals.p95, 2);
  for (const kind of ['tcp', 'ws', 'nodeuo']) {
    for (const name of ['create', 'reconnect', 'ping', 'move', 'status', 'skills']) {
      const sample = r.byTransportMs?.[kind]?.[name];
      add(
        kind + '.' + name + '.p95',
        sample?.count ? sample.p95 : NaN,
        ['create', 'reconnect'].includes(name) ? 35 : 1,
      );
    }
  }
  for (const key of ['ai', 'scripts']) {
    add(key + '.mean', r[key]?.calls ? r[key].meanMs : NaN, 0.025);
    add(key + '.max', r[key]?.calls ? r[key].maxMs : NaN, 2);
  }
  return rows;
}

function validation(report, label) {
  const failures = [];
  const check = (ok, name) => {
    if (!ok) failures.push(label + ': ' + name);
  };
  check(report?.schema === 2, 'unsupported format');
  check(report?.ok === true, 'scenario did not finish cleanly');
  for (const key of ['inventory', 'positions', 'movement', 'encounters', 'relog'])
    check(report?.checks?.[key] === true, key);
  const groups = report?.scenario?.groups;
  check(groups >= 1 && report?.clients === groups * 3, 'participant count');
  check(report?.inventoryItems >= report?.clients * 3, 'missing inventory count');
  check(report?.rounds >= report?.scenario?.rounds, 'incomplete patrol');
  check(report?.runtime?.node && report.runtime.arch && report.runtime.platform, 'missing runtime');
  check(report?.rejected === 0, 'rejected movement');
  check(report?.worldDeltas > 0 && report.worldAcks >= report.worldDeltas, 'world acknowledgement');
  if (report?.scenario?.save) check(report.autosaves >= 1, 'missing interval save');
  if (report?.scenario?.mode === 'siege') {
    const e = report.encounters;
    check(e?.spell?.damage > 0 && e.bossSwingMs > 0, 'spell or boss swing');
    check(e?.purchases?.length === groups && e?.pvpSwingsMs?.length === groups, 'purchase or PvP count');
    check(report.waves?.length === report.scenario.waves, 'missing reconnect wave');
    check(
      report.waves?.every((w) => w.count >= 3 && w.count % 3 === 0 && w.durationMs > 0),
      'incomplete reconnect wave',
    );
  }
  return failures;
}

export function compareMixed(before, after, threshold = 20) {
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1000)
    throw Error('Choose a percentage between 0 and 1000.');
  const failures = [...validation(before, 'before'), ...validation(after, 'after')];
  if (!isDeepStrictEqual(before.scenario, after.scenario))
    failures.push('The scenarios differ. Use identical workload flags.');
  if (before.inventoryItems !== after.inventoryItems) failures.push('Inventory counts do not match.');
  for (const key of ['node', 'arch', 'platform']) {
    if (before.runtime?.[key] !== after.runtime?.[key]) failures.push('Runtime mismatch: ' + key);
  }
  const rows = [];
  const prior = new Map(measurements(before).map((r) => [r.name, r.value]));
  for (const { name, value, floor, unit } of measurements(after)) {
    const previous = prior.get(name);
    if (![previous, value].every((v) => Number.isFinite(v) && v >= 0)) {
      failures.push('Missing measurement: ' + name);
      continue;
    }
    const delta = value - previous;
    const percent = previous ? (100 * delta) / previous : null;
    const regression = delta > floor && delta > (previous * threshold) / 100;
    rows.push({ name, unit, before: previous, after: value, delta, percent, regression });
  }
  if (before.walkingIntervals?.count && !after.walkingIntervals?.count)
    failures.push('Missing movement interval samples.');
  const scripts = [];
  const old = new Map((before.scripts?.top ?? []).map((r) => [r.label, r]));
  for (const current of after.scripts?.top ?? []) {
    const prev = old.get(current.label);
    if (!prev?.calls || !current.calls) continue;
    const was = prev.totalMs / prev.calls,
      is = current.totalMs / current.calls;
    scripts.push({ name: current.label, before: was, after: is, delta: is - was, calls: current.calls });
  }
  scripts.sort((a, b) => b.delta - a.delta);
  return {
    threshold,
    runs: [before, after].map((r) => ({
      label: r.label,
      release: r.runtime?.release,
      patrolRounds: r.rounds,
      profilerSamples: r.profiler?.heapUsedBytes?.count,
      aiCalls: r.ai?.calls,
      scriptCalls: r.scripts?.calls,
    })),
    failures,
    rows,
    scripts,
    regressions: rows.filter((r) => r.regression).map((r) => r.name),
  };
}
