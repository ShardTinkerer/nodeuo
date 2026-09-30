import { describe, expect, it, vi } from 'vitest';
import registerEvents from '../../scripts/src/commands/system/events.js';

describe('shard event log permissions', () => {
  it('only allows an authenticated administrator to clear events', () => {
    let command;
    const clear = vi.fn();
    registerEvents({
      commands: { register: (entry) => { command = entry; } },
      systems: { shardEvents: { clear } },
    });
    const state = { account: { accessLevel: 'Player' }, sendSystemMessage: vi.fn() };
    command.run({ state, sender: { accessLevel: 4 } }, ['clear']);
    expect(clear).not.toHaveBeenCalled();
    state.account.accessLevel = 'Admin';
    command.run({ state }, ['clear']);
    expect(clear).toHaveBeenCalledOnce();
  });
});
