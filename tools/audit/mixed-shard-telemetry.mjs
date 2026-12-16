import { subscribe } from 'node:diagnostics_channel';

// Loaded with --import in the isolated benchmark child. Existing profiler channel,
// no administrative HTTP route or sampling timer in a production server.
subscribe('nodeuo.runtime.sample', (sample) => {
  process.send?.({ type: 'telemetry', sample });
});
