import { describe, expect, it, vi } from 'vitest';
import { handleHelpRequest } from '../src/net/handlers/community.js';
import * as helpQueue from '../src/help-queue.js';

describe('standard 0x9B help flow', () => {
  it('opens the standard gump and stores one report only after submission', () => {
    helpQueue.clearAll();
    let submit;
    const cases = [];
    const messages = [];
    const state = {
      accountName: 'player',
      mobile: { name: 'Traveler', serial: 0x1234 },
      sendSystemMessage: (text) => messages.push(text),
      ctx: {
        gumps: { send: vi.fn() },
        systems: { serverGumps: { openHelpCategoriesGump: (_g, _s, cb) => { submit = cb; } } },
        platformOperations: { createModerationCase: (input) => { cases.push(input); return { ok: true }; } },
        world: { mobiles: new Map() },
      },
    };
    handleHelpRequest(state, new Uint8Array(258));
    expect(helpQueue.listOpen()).toHaveLength(0);
    submit(null);
    expect(helpQueue.listOpen()).toHaveLength(0);

    handleHelpRequest(state, new Uint8Array(258));
    submit({ category: 1, text: 'A door vanished after restart' });
    expect(helpQueue.listOpen()).toHaveLength(1);
    expect(helpQueue.listOpen()[0]).toMatchObject({ category: 1, text: 'A door vanished after restart' });
    expect(cases).toEqual([{
      reporter: 'player', mobileSerial: 0x1234, category: 'bug',
      summary: 'A door vanished after restart',
    }]);
    expect(messages.at(-1)).toMatch(/Your page \(#1\)/);
    helpQueue.clearAll();
  });
});
