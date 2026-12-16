import { outboundSnapshot } from '../net/outbound-queues.js';
import { loginSnapshot } from '../net/login-phases.js';
import { positionBacklogMetrics } from '../net/position-backlog.js';
import { saveCounters } from '../world/persistence.js';
import { createCostTrace } from '../systems/incident-costs.js';
import { incidents } from '../systems/incident-window.js';
import { PerformanceLab } from '../systems/performance-lab.js';
import { runtimeGovernor } from '../systems/runtime-governor.js';
import { runtimeProfiler } from '../systems/runtime-profiler.js';
import { runtimeServiceLevels } from '../systems/service-levels.js';

export function scriptCosts(runtime, ai) {
  const rows = [];
  function record(file, kind, stats) {
    if (!stats?.calls && !stats?.errors) return;
    const { calls, errors, totalMs, maxMs, slowCalls = 0 } = stats;
    rows.push({ file, kind, calls, errors, totalMs, maxMs, slowCalls });
  }
  for (const owner of runtime?.diagnostics?.()?.owners ?? []) {
    for (const entry of owner.resources?.callbacks ?? []) record(owner.file, entry.kind, entry);
  }
  for (const [name, stats] of ai?.behaviorDiagnostics ?? []) {
    record(ai.behaviorSources?.get(name) ?? name, 'AI · ' + name, stats);
  }
  rows.sort((a, b) => b.totalMs - a.totalMs);
  return {
    count: rows.length,
    top: rows.slice(0, 8),
    alerts: rows
      .filter((r) => r.errors || r.slowCalls || r.maxMs > 16.67)
      .sort((a, b) => b.maxMs - a.maxMs)
      .slice(0, 6),
  };
}

function liveMetrics(world, now, scriptRuntime, ai, connections) {
  const { gcPauseMs, eventLoopUtilizationPercent, memory, systems } = runtimeProfiler.snapshot();
  return {
    at: now,
    incidents: incidents.snapshot(now),
    scripts: scriptCosts(scriptRuntime, ai),
    login: loginSnapshot(connections),
    outbound: outboundSnapshot(connections),
    positions: positionBacklogMetrics(connections, now),
    online: world?._onlineMobilesAuthoritative ? world._onlineMobiles.size : null,
    levels: runtimeServiceLevels.snapshot(now),
    gcPauseMs,
    eventLoopUtilizationPercent,
    memory,
    heap: runtimeProfiler.memory.slice(-90).map((row) => row.heapUsed),
    systems: systems.slice(0, 6),
    cache: runtimeGovernor.visibilityCache.snapshot(),
    queues: { visibility: runtimeGovernor.visibility.size, background: runtimeGovernor.background.size },
  };
}

export function registerPerformanceLabRoutes(
  routes,
  { world, signal, scriptRuntime, ai, connections, lab = new PerformanceLab() },
) {
  // The replay never receives a live World, network handle, credentials,
  // user code or paths. Share one worker and one monitoring sample per admin
  // server even with multiple administrators viewing this tab.
  if (signal?.aborted) lab.dispose();
  else signal?.addEventListener('abort', () => lab.dispose(), { once: true });
  if (signal && !signal.aborted) {
    const stop = world?.interest?.onDirty?.((serial, mask, kind, revision, change) =>
      incidents.touch(change, Date.now()),
    );
    const journal = world?.mutationJournal;
    const collect = createCostTrace(runtimeGovernor.watchdog, journal, () => saveCounters(journal?.saveDir));
    const sample = setInterval(() => {
      const now = Date.now();
      incidents.interval(now - 1000).costs = collect(now);
      incidents.sample(connections, now);
    }, 1000);
    sample.unref?.();
    signal.addEventListener(
      'abort',
      () => {
        clearInterval(sample);
        stop?.();
      },
      { once: true },
    );
  }
  let live;
  const snapshot = () => {
    const now = Date.now();
    if (!live || now - live.at >= 4000) live = liveMetrics(world, now, scriptRuntime, ai, connections);
    return { ...lab.status(), live };
  };
  routes.push({ method: 'GET', path: '/api/performance-lab/status', run: snapshot });
  routes.push({
    method: 'POST',
    path: '/api/performance-lab/control',
    run: ({ body }) => {
      try {
        if (body?.action === 'start') lab.start(body.profile);
        else if (body?.action === 'cancel') lab.cancel(body.id);
        else return { error: 'Choose start or cancel.' };
        return snapshot();
      } catch (error) {
        return { error: error.message };
      }
    },
  });
}
