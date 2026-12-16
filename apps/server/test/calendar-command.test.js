import { describe, expect, it, vi } from 'vitest';
import registerCalendar from '../../scripts/src/commands/system/calendar.js';

describe('public shard calendar', () => {
  it('uses a standard gump and hides draft/completed events', () => {
    const events = [
      { id: 'draft', title: 'Secret', status: 'draft', startsAt: 1 },
      { id: 'dragon', title: 'Dragon Hunt', description: 'Gather at the bank.',
        status: 'active', startsAt: 2, currentPhase: 'hunt',
        phases: [{ id: 'hunt', label: 'Hunt', objectives: ['Defeat dragon'] }] },
      { id: 'old', title: 'Finished', status: 'completed', startsAt: 3 },
      { id: 'paused', title: 'Secret paused', status: 'paused' },
      { id: 'future', title: 'Secret future', status: 'active', startsAt: Date.now() + 60000 },
      { id: 'expired', title: 'Secret expired', status: 'active', startsAt: 1, endsAt: 2 },
    ];
    let command;
    const gumps = [];
    const state = { sendSystemMessage: vi.fn() };
    registerCalendar({
      ctx: { platformOperations: { listLiveEvents: () => ({ events }) } },
      commands: { register: (value) => { command = value; }, unregister: vi.fn() },
      gumps: { send: (_state, spec, callback) => gumps.push({ spec, callback }) },
    });
    expect(command.access).toBe('Player');
    command.run({ state }, []);
    expect(gumps[0].spec.texts.join(' ')).toContain('Dragon Hunt');
    expect(gumps[0].spec.texts.join(' ')).not.toContain('Secret');
    gumps[0].callback({ buttonId: 100 });
    expect(gumps[1].spec.texts.join(' ')).toContain('Defeat dragon');
    events[1].status = 'paused';
    gumps[0].callback({ buttonId: 100 });
    expect(gumps).toHaveLength(2);
    expect(state.sendSystemMessage).toHaveBeenLastCalledWith('This event is no longer active.');
    command.run({ state }, ['draft']);
    expect(state.sendSystemMessage).toHaveBeenCalledWith('No public event with that ID.');
  });
});
