const round = (value) => Math.round(value * 1000) / 1000;
const scriptKey = (name) => name.slice(7).split(/[\\/]/).at(-1).slice(0, 104);

// Read existing cumulative counters once per interval. Neither callback
// execution nor the SQLite writer depends on a listener being present.
export function createCostTrace(watchdog, journal, readSaves, now = Date.now()) {
  const prior = new WeakMap();
  let since = now,
    previous = readSaves(),
    flushes = journal?.stats?.flushes ?? 0;
  for (const entry of watchdog.phases.values()) prior.set(entry, { calls: entry.calls, ms: entry.totalMs });
  return function sample(at) {
    const costs = {
      span: at - since,
      ai: 0,
      aiCalls: 0,
      scripts: 0,
      calls: 0,
      top: [],
      longest: null,
      save: 0,
      saves: 0,
      failed: 0,
      wal: 0,
      writes: 0,
    };
    for (const entry of watchdog.phases.values()) {
      const { name, calls, totalMs } = entry;
      if (name !== 'ai' && !name.startsWith('script:')) continue;
      let old = prior.get(entry);
      if (!old) prior.set(entry, (old = { calls: 0, ms: 0 }));
      if (old.calls === calls) continue;
      const count = Math.max(0, calls - old.calls),
        elapsed = Math.max(0, totalMs - old.ms);
      old.ms = totalMs;
      old.calls = calls;
      if (name === 'ai') {
        costs.ai = round(elapsed);
        costs.aiCalls = count;
      } else {
        costs.scripts += elapsed;
        costs.calls += count;
        if (costs.top.length < 4 || elapsed > costs.top[3].ms) {
          costs.top.push({ name: scriptKey(name), calls: count, ms: round(elapsed) });
          costs.top.sort((a, b) => b.ms - a.ms);
          if (costs.top.length > 4) costs.top.pop();
        }
      }
    }
    costs.scripts = round(costs.scripts);
    // Individual peaks come from the bounded slow-call log. Lifetime maxima
    // are unsuitable because a single old stall could be counted forever.
    for (let i = watchdog.slow.length - 1; i >= 0; i--) {
      const row = watchdog.slow[i];
      if (row.at < since) break;
      if (row.at < at && row.name.startsWith('script:') && row.ms > (costs.longest?.ms ?? 0))
        costs.longest = { name: scriptKey(row.name), ms: row.ms };
    }
    const current = readSaves();
    if (current) {
      costs.save = round(Math.max(0, current.totalMs - (previous?.totalMs ?? 0)));
      costs.saves = Math.max(0, current.completed - (previous?.completed ?? 0));
      costs.failed = Math.max(0, current.failed - (previous?.failed ?? 0));
    }
    previous = current;
    if (journal?.stats) {
      const stats = journal.stats;
      costs.writes = Math.max(0, stats.flushes - flushes);
      if (costs.writes) costs.wal = round(stats.lastFlushMs ?? 0);
      flushes = stats.flushes;
    }
    since = at;
    return costs;
  };
}
