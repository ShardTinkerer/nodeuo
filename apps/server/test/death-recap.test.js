import { describe, expect, it } from 'vitest';
import { World } from '../src/world/world.js';
import { killMobile } from '../src/corpse.js';
import { buildDeathRecap, deathRecapMessages } from '../src/systems/death-recap.js';

describe('death recap and classic-client fallback', () => {
  it('aggregates recent HP damage, bounds the display, and omits old hits', () => {
    const now = 1_000_000;
    const victim = { _lastDamageTypeName: 'fire', damageEntries: [
      { attackerSerial: 1, attackerName: 'Orc', totalDamage: 12, lastDamageAt: now - 5_000 },
      { attackerSerial: 1, attackerName: 'Orc', totalDamage: 8, lastDamageAt: now - 4_000 },
      { attackerSerial: 2, attackerName: 'Rat', totalDamage: 5, lastDamageAt: now - 3_000 },
      { attackerSerial: 3, attackerName: 'Old foe', totalDamage: 500, lastDamageAt: now - 130_000 },
    ] };
    const recap = buildDeathRecap(victim, { name: 'Orc' }, now);
    expect(recap).toEqual({
      killer: 'Orc', lastDamageType: 'fire',
      topSources: [{ name: 'Orc', damage: 20 }, { name: 'Rat', damage: 5 }],
    });
    expect(deathRecapMessages(recap)).toEqual([
      'Death recap: last blow by Orc (fire).',
      'Recent damage: Orc 20, Rat 5.',
    ]);
  });

  it('delivers readable standard UO messages even when the rich UI is unavailable', () => {
    const world = new World();
    const victim = world.createMobile({ name: 'Traveler', body: 0x0190, x: 10, y: 10, z: 0, map: 1 });
    const killer = world.createMobile({ name: 'Orc', body: 0x0011, x: 11, y: 10, z: 0, map: 1 });
    victim.hpMax = 50;
    victim.hp = 0;
    victim.damageEntries = [{
      attackerSerial: killer.serial, attackerName: killer.name,
      totalDamage: 20, lastDamageAt: Date.now(),
    }];
    const messages = [];
    victim.client = {
      send: () => {},
      sendSystemMessage: (message) => {
        if (!message.startsWith('@@')) messages.push(message);
      },
    };
    killMobile(world, victim, killer);
    expect(messages).toContain('Death recap: last blow by Orc.');
    expect(messages).toContain('Recent damage: Orc 20.');
    expect(messages).toContain('Seek a healer or shrine to return to life.');
  });
});
