import { describe, expect, it, vi } from 'vitest';
import { PartyFinder } from '../src/systems/party-finder.js';
import registerLfg from '../../scripts/src/commands/lfg.js';

describe('classic party finder', () => {
  it('posts, browses via standard gump, and sends the ordinary party invite', () => {
    let now = 10_000;
    const leader = { serial: 1, name: 'Leader', client: {} };
    const applicant = { serial: 2, name: 'Healer', client: {} };
    const world = { mobiles: new Map([[1, leader], [2, applicant]]) };
    const party = { invite: vi.fn(), partyOf: () => null };
    const finder = new PartyFinder(world, party, { now: () => now });
    const commands = [];
    const gumps = [];
    const api = { ctx: { partyFinder: finder },
      commands: { register: (command) => commands.push(command), unregister: vi.fn() },
      gumps: { send: (_state, spec, callback) => gumps.push({ spec, callback }) } };
    registerLfg(api);
    const command = commands[0];
    expect(command.access).toBe('Player');
    const messages = [];
    const leaderState = { mobile: leader, sendSystemMessage: (line) => messages.push(line) };
    const applicantState = { mobile: applicant, sendSystemMessage: (line) => messages.push(line) };
    command.run({ state: leaderState }, ['post', 'Dragon', 'hunt']);
    command.run({ state: applicantState }, ['list']);
    expect(gumps[0].spec.texts.join(' ')).toContain('Dragon hunt');
    gumps[0].callback({ buttonId: 100 });
    expect(party.invite).toHaveBeenCalledWith(1, 2);
    expect(finder.apply(2, 1).error).toMatch(/wait/);
    now += 30 * 60_000;
    expect(finder.list()).toHaveLength(0);
  });

  it('rejects offline, own, and already grouped applications', () => {
    const mobiles = new Map([[1, { serial: 1, name: 'L', client: {} }],
      [2, { serial: 2, name: 'A', client: {} }]]);
    const party = { invite: vi.fn(), partyOf: vi.fn(() => null) };
    const finder = new PartyFinder({ mobiles }, party);
    expect(finder.post(1, 'Boss run').ok).toBe(true);
    expect(finder.apply(1, 1).ok).toBe(false);
    party.partyOf.mockImplementation((serial) => serial === 2 ? { members: [2] } : null);
    expect(finder.apply(2, 1).error).toMatch(/current party/);
    mobiles.get(1).client = null;
    expect(finder.list()).toHaveLength(0);
  });
});
