// [shutdown — graceful server shutdown with optional countdown. Mirrors
// ServUO `Shutdown.cs`: announces over global system message at the
// half-way and 1-minute marks, performs a final save, then exits the
// process. Default delay is 60 seconds; pass 0 for "right now" (still
// after final save).
//
// Usage:
//   [shutdown                 60-second countdown
//   [shutdown <seconds>       custom delay (clamped to [0, 3600])
//   [shutdown abort           cancel a pending shutdown
//
// Permission: Admin only — incidents involving accidental shutdowns by
// counselors are exactly the class of mistake this gate prevents.

import { onlineMobiles } from '../../_spatial.js';

function broadcastSystem(api, text) {
  for (const m of onlineMobiles(api)) m.client?.sendSystemMessage?.(text);
}

export default function (api) {
  const { commands } = api;
  let pendingAt = 0;
  let shutdownStarted = false;
  const timers = new Set();
  const cancelCountdown = () => {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    pendingAt = 0;
  };
  const schedule = (callback, delay) => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      callback();
    }, delay);
    timer.unref?.();
    timers.add(timer);
  };

  commands.register({
    name: 'shutdown',
    help: 'Graceful server shutdown after <seconds> (default 60). Use "abort" to cancel.',
    access: 'Admin',
    run: (ctx) => {
      const arg = ctx.args?.[0];
      if (arg && /^abort$/i.test(arg)) {
        if (pendingAt) {
          cancelCountdown();
          broadcastSystem(api, 'Server shutdown aborted by an administrator.');
          return;
        }
        ctx.state.sendSystemMessage('No shutdown is pending.');
        return;
      }
      if (shutdownStarted) {
        ctx.state.sendSystemMessage('Server shutdown is already in progress.');
        return;
      }
      if (pendingAt) {
        const remaining = Math.max(0, Math.round((pendingAt - Date.now()) / 1000));
        ctx.state.sendSystemMessage(`Shutdown already pending in ${remaining}s. Use "[shutdown abort" to cancel.`);
        return;
      }
      if (typeof api.ctx?.requestShutdown !== 'function') {
        ctx.state.sendSystemMessage('Graceful shutdown is unavailable.');
        return;
      }
      const requested = Number.parseInt(arg ?? '60', 10);
      const seconds = Math.max(0, Math.min(3600, Number.isFinite(requested) ? requested : 60));
      pendingAt = Date.now() + seconds * 1000;
      const fire = () => {
        cancelCountdown();
        shutdownStarted = true;
        broadcastSystem(api, 'The server is shutting down NOW.');
        // Stop ticks, drain sessions and save all durable subsystems through
        // the runtime coordinator, just like the launcher and admin panel.
        Promise.resolve().then(() => api.ctx.requestShutdown('COMMAND')).catch((error) => {
          shutdownStarted = false;
          console.error('[shutdown] graceful shutdown failed:', error);
        });
      };
      if (seconds === 0) { fire(); return; }
      broadcastSystem(api, `The server will shut down in ${seconds} seconds.`);
      // Half-way and 60s warnings — only schedule those that fall before
      // the actual fire moment.
      const halfway = Math.floor(seconds / 2);
      if (halfway > 5 && halfway !== seconds && halfway !== 60) {
        schedule(() => broadcastSystem(api, `Server shutdown in ${halfway} seconds.`), (seconds - halfway) * 1000);
      }
      if (seconds > 60) {
        schedule(() => broadcastSystem(api, 'Server shutdown in 60 seconds.'), (seconds - 60) * 1000);
      }
      if (seconds > 10) {
        schedule(() => broadcastSystem(api, 'Server shutdown in 10 seconds.'), (seconds - 10) * 1000);
      }
      schedule(fire, seconds * 1000);
      ctx.state.sendSystemMessage(`Shutdown scheduled in ${seconds}s.`);
    },
  });

  return () => {
    cancelCountdown();
    commands.unregister('shutdown');
  };
}
