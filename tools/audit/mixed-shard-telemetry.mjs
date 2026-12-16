import { subscribe } from 'node:diagnostics_channel';
import { runtimeGovernor } from '../../apps/server/src/systems/runtime-governor.js';

// Capture the last per-process counts before each graceful shutdown.
// Keep only script basenames and kinds, never a deployment's full paths.
process.on('message', (message) => {
  if (message?.type !== 'costs') return;
  const rows = [];
  for (const { name, calls, totalMs, maxMs } of runtimeGovernor.watchdog.phases.values()) {
    if (name !== 'ai' && !name.startsWith('script:')) continue;
    const label = name === 'ai' ? 'ai' : 'script:' + name.slice(7).split(/[\\/]/).at(-1);
    rows.push({ label, calls, totalMs, maxMs });
  }
  process.send?.({ type: 'costs', rows });
});

// Loaded with --import in the isolated benchmark child. Existing profiler channel,
// no administrative HTTP route or sampling timer in a production server.
subscribe('nodeuo.runtime.sample', (sample) => {
  process.send?.({ type: 'telemetry', sample });
});
