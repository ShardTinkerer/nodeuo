import { describe, expect, it, vi } from 'vitest';
import registerGuild from '../../scripts/src/commands/guild/guild.js';
import registerGuildBook from '../../scripts/src/commands/guild/guildbook.js';
import registerGuildInfo from '../../scripts/src/commands/guild/guild-info.js';

describe('guild roster compatibility', () => {
  it('renders Set backed membership as a standard gump and uses rich UI when negotiated', () => {
    const guild = { name: 'Cartographers', members: new Set([1, 2]) };
    const world = { mobiles: new Map([
      [1, { serial: 1, name: 'Alice', _guild: guild }],
      [2, { serial: 2, name: 'Bob', client: {} }],
    ]) };
    const commands = new Map();
    const sent = [];
    const gumps = [];
    const api = {
      world,
      guilds: { guildOf: () => guild },
      commands: { register: (command) => commands.set(command.name, command), unregister: vi.fn() },
      gumps: { send: (_state, spec) => gumps.push(spec) },
    };
    registerGuild(api);
    registerGuildBook(api);
    registerGuildInfo(api);
    const state = { mobile: world.mobiles.get(1), supportsNodeUO: () => false,
      sendSystemMessage: (line) => sent.push(line) };
    for (const name of ['guildbook', 'guild-info']) commands.get(name).run({ state, sender: state.mobile }, []);
    commands.get('guild').run({ state }, ['gump']);
    expect(gumps).toHaveLength(3);
    expect(gumps[0].texts.join(' ')).toContain('Bob (online)');
    expect(sent).not.toContain(expect.stringMatching(/@@OPEN/));
    state.supportsNodeUO = () => true;
    commands.get('guildbook').run({ state, sender: state.mobile }, []);
    expect(sent.at(-1)).toContain('@@OPEN_GUILD_GUMP@@');
  });
});
