import { describe, expect, it, vi } from 'vitest';
import { World } from '../src/world/world.js';
import { restoreWorld, snapshotWorld } from '../src/world/persistence.js';
import { GuildRegistry } from '../src/guild.js';
import { CommandRegistry } from '../src/net/commands.js';
import registerGuild from '../../scripts/src/commands/guild/guild.js';

function setup() {
  const world = new World();
  let time = 10;
  const guilds = new GuildRegistry(world, () => time);
  const commands = new CommandRegistry();
  const prompts = { ask: vi.fn() };
  registerGuild({ world, commands, guilds, prompts });
  const players = ['Alice', 'Bob Smith', 'Carol'].map((name) => {
    const mobile = world.createMobile({ name });
    mobile.isPlayer = true;
    const state = { mobile, sendSystemMessage: vi.fn(), send: vi.fn() };
    mobile.client = state;
    return mobile;
  });
  const run = (sender, line) => expect(commands.dispatch(line, { state: sender.client, sender })).toBe(true);
  return {
    world,
    guilds,
    run,
    prompts,
    players,
    expire: () => {
      time += 300000;
    },
  };
}

describe('guild membership via standard speech commands', () => {
  it('requires an unexpired personal invitation, including spelling variants', () => {
    const {
      run,
      expire,
      players: [alice, bob, carol],
    } = setup();
    run(alice, 'guild join North Star');
    run(bob, 'guild join north STAR');
    expect(bob._guild).toBeFalsy();
    run(alice, 'guild invite Bob Smith');
    run(carol, 'guild join North Star');
    expect(carol._guild).toBeFalsy();
    expire();
    run(bob, 'guild join North Star');
    expect(bob._guild).toBeFalsy();
    run(alice, 'guild invite Bob Smith');
    run(bob, 'guild join north star');
    expect(bob._guild).toBe(alice._guild);
    run(bob, 'guild invite Carol');
    run(carol, 'guild join North Star');
    expect(carol._guild).toBeFalsy();
    run(alice, 'guild say Welcome');
    expect(bob.client.send).toHaveBeenCalledOnce();
    expect(carol.client.send).not.toHaveBeenCalled();
    run(bob, 'guild leave');
    run(bob, 'guild join North Star');
    expect(bob._guild).toBeFalsy();
  });

  it('restores a shared roster, officer and charter without retaining transient invitations', () => {
    const {
      world,
      run,
      prompts,
      players: [alice, bob, carol],
    } = setup();
    run(bob, 'guild join Pilots');
    run(bob, 'guild invite Alice');
    run(alice, 'guild join Pilots');
    run(bob, 'guild-charter');
    prompts.ask.mock.calls[0][2]({ text: 'Keep the beacon lit.' });
    run(bob, 'guild invite Carol');
    const restored = new World();
    restoreWorld(restored, JSON.parse(JSON.stringify(snapshotWorld(world))));
    const registry = new GuildRegistry(restored);
    const guild = registry.guildOf(bob.serial);
    expect(guild).toMatchObject({ name: 'Pilots', leader: bob.serial, charter: 'Keep the beacon lit.' });
    expect(registry.guildOf(alice.serial)).toBe(guild);
    expect(registry.requestJoin(carol.serial, 'Pilots')).toContain('invitation');
    registry.leave(bob.serial);
    expect(guild.leader).toBe(alice.serial);
    expect(restored.mobiles.get(alice.serial)._guildMembership.charter).toBe(guild.charter);
    expect(registry.guildOf(bob.serial)).toBeNull();
  });

  it('invalidates in-flight prompts and invitations on disband and recreation', () => {
    const {
      run,
      prompts,
      players: [alice, bob, carol],
    } = setup();
    run(alice, 'guild join Sun');
    run(alice, 'guild invite Bob Smith');
    run(alice, 'guild-charter');
    run(alice, 'guild leave');
    run(carol, 'guild join Sun');
    run(bob, 'guild join Sun');
    expect(bob._guild).toBeFalsy();
    run(alice, 'guild join Moon');
    prompts.ask.mock.calls[0][2]({ text: 'Old charter' });
    expect(alice._guild.charter).toBe('');
    expect(carol._guild.charter).toBe('');
  });
});
