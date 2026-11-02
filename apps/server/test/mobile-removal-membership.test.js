import { describe, expect, it, vi } from 'vitest';
import { World } from '../src/world/world.js';
import { GuildRegistry } from '../src/guild.js';
import { PartyRegistry } from '../src/party.js';

function setup() {
  const world = new World();
  const guilds = new GuildRegistry(world);
  const parties = new PartyRegistry(world);
  world.onMobileDestroyed((serial, departing) => {
    expect(world.mobiles.has(serial)).toBe(false);
    guilds.leave(serial, departing);
    parties.leave(serial, departing);
  });
  const player = (name) => {
    const mob = world.createMobile({ name, x: 10, y: 10, map: 1 });
    mob.client = { send: vi.fn() };
    return mob;
  };
  return { world, guilds, parties, player };
}

describe('destroyed mobile registry cleanup', () => {
  it('releases party and guild membership after the world lookup is removed', () => {
    const { world, guilds, parties, player } = setup();
    const alice = player('Alice'), bob = player('Bob'), carol = player('Carol');
    for (const mobile of [alice, bob, carol]) guilds.join(mobile.serial, 'Explorers');
    for (const mobile of [bob, carol]) {
      parties.invite(alice.serial, mobile.serial);
      parties.accept(mobile.serial, alice.serial);
    }
    const party = parties.partyOf(alice.serial);
    world.destroyMobile(bob.serial);
    expect([...guilds.byName.get('Explorers').members]).toEqual([alice.serial, carol.serial]);
    expect(party.members).toEqual([alice.serial, carol.serial]);
    expect(bob._party).toBeUndefined();
    expect(bob._guild).toBeUndefined();
    world.destroyMobile(alice.serial);
    expect(parties.parties.size).toBe(0);
    expect(parties.byId.size).toBe(0);
    expect(party.pending.size).toBe(0);
    expect(carol._party).toBeUndefined();
    expect(world.sectors.validate(world).ok).toBe(true);
  });

  it('removes an empty guild and remains idempotent for repeated removal', () => {
    const { world, guilds, player } = setup();
    const alice = player('Alice');
    guilds.join(alice.serial, 'Explorers');
    world.removeMobile(String(alice.serial));
    expect(guilds.byName.size).toBe(0);
    expect(world.mobiles.has(alice.serial)).toBe(false);
    world.removeMobile(alice.serial);
    expect(guilds.byName.size).toBe(0);
  });
});
