import { afterEach, describe, expect, it, vi } from 'vitest';
import registerShutdown from '../../scripts/src/commands/admin/shutdown.js';

function setup() {
  vi.useFakeTimers();
  const requestShutdown = vi.fn();
  const broadcast = vi.fn();
  const commands = new Map();
  const api = {
    ctx: { requestShutdown },
    world: { mobiles: new Map([[1, { serial: 1, client: { sendSystemMessage: broadcast } }]]) },
    commands: { register: (command) => commands.set(command.name, command),
      unregister: (name) => commands.delete(name) },
  };
  const dispose = registerShutdown(api);
  const run = (...args) => commands.get('shutdown').run({ args, state: { sendSystemMessage: vi.fn() } });
  return { run, requestShutdown, broadcast, dispose };
}

afterEach(() => { vi.useRealTimers(); });

describe('shutdown command lifecycle', () => {
  it('honors zero delay and invokes the complete runtime shutdown only once', async () => {
    const { run, requestShutdown } = setup();
    run('0');
    run('0');
    await vi.runAllTimersAsync();
    expect(requestShutdown).toHaveBeenCalledExactlyOnceWith('COMMAND');
  });

  it('aborts every warning and the shutdown, then permits a new countdown', async () => {
    const { run, requestShutdown, broadcast } = setup();
    run('180');
    run('abort');
    broadcast.mockClear();
    await vi.advanceTimersByTimeAsync(180_000);
    expect(broadcast).not.toHaveBeenCalled();
    expect(requestShutdown).not.toHaveBeenCalled();
    run('10');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(requestShutdown).toHaveBeenCalledExactlyOnceWith('COMMAND');
  });

  it('cancels all countdown timers when the script is reloaded', async () => {
    const { run, dispose, requestShutdown, broadcast } = setup();
    run('180');
    dispose();
    broadcast.mockClear();
    await vi.runAllTimersAsync();
    expect(requestShutdown).not.toHaveBeenCalled();
    expect(broadcast).not.toHaveBeenCalled();
  });
});
