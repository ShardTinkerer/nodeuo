import { describe, expect, it, vi } from 'vitest';
import registerReport from '../../scripts/src/commands/report.js';

describe('standard-protocol player report command', () => {
  it('requires detail, stores a durable case, acknowledges it and rate limits repeats', () => {
    const createModerationCase = vi.fn((input) => ({
      ok: true, case: { id: '12345678-abcd', ...input },
    }));
    let command;
    const api = {
      ctx: { platformOperations: { createModerationCase } },
      commands: { register: (value) => { command = value; }, unregister: vi.fn() },
    };
    registerReport(api);
    expect(command.access).toBe('Player');
    const messages = [];
    const state = { accountName: 'player-one', sendSystemMessage: (text) => messages.push(text) };
    const sender = { name: 'Traveler', serial: 0x1234 };
    const ctx = { state, sender };
    command.run(ctx, ['bug', 'short']);
    expect(createModerationCase).not.toHaveBeenCalled();
    expect(messages.at(-1)).toMatch(/Usage:/);

    command.run(ctx, ['bug', 'Door', 'vanished', 'after', 'restart']);
    expect(createModerationCase).toHaveBeenCalledWith({
      reporter: 'player-one', mobileSerial: 0x1234,
      category: 'bug', summary: 'Door vanished after restart',
    });
    expect(messages.at(-1)).toMatch(/Report received \(#12345678\)/);

    command.run(ctx, ['bug', 'It', 'happened', 'again']);
    expect(createModerationCase).toHaveBeenCalledTimes(1);
    expect(messages.at(-1)).toMatch(/Please wait/);
  });
});
