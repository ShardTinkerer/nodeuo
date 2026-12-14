import { describe, it, expect } from 'vitest';
import * as protocol from '@uo/protocol';
import { stamp, sweepExpired } from '../src/aggression.js';
import { restoreStatusIcons, sendStatusIcon } from '../src/net/status-icons.js';
import { decodeBuffDebuff } from '../../client/src/net/incoming.js';

describe('live and reconnect status effects', () => {
  function actor() {
    const packets = [];
    const client = { send: p => packets.push(decodeBuffDebuff(p)) };
    const mob = { serial: 1, client };
    const world = { mobiles: new Map([[1, mob]]), _protocol: protocol };
    return { packets, mob, world };
  }

  it('replays only live effects and retains their deadlines', () => {
    const { mob, packets } = actor();
    mob.effects = [
      { name: 'bless', expiresAt: 5500 }, { name: 'poison', expiresAt: 4000 },
      { name: 'night-sight', expiresAt: 1000 },
    ];
    restoreStatusIcons(mob.client, mob, 1000);
    expect(packets).toHaveLength(2);
    expect(packets[0]).toMatchObject({ icon: 0x418, title: 'bless', secondary: 'buff', duration: 5 });
    expect(packets[1]).toMatchObject({ icon: 0x40e, title: 'poison', secondary: 'debuff', duration: 3 });
    sendStatusIcon(mob.client, mob, 'remove', mob.effects[1], 4000);
    expect(packets[2]).toMatchObject({ icon: 0x40e, action: 0 });
  });

  it('restores a second live custom effect when the same icon is shared', () => {
    const { mob, packets } = actor();
    mob.effects = [{ icon: 0x410, name: 'other', expiresAt: 12000 }];
    sendStatusIcon(mob.client, mob, 'remove', { icon: 0x410, name: 'first' }, 10000);
    expect(packets[0]).toMatchObject({ title: 'other', action: 1, duration: 2 });
  });

  it('sends and clears Heat of Battle using its real cliloc and icon', () => {
    const { mob, packets, world } = actor();
    stamp(world, mob, null);
    expect(packets[0]).toMatchObject({ icon: 0x45f, titleCliloc: 1153801, secondaryCliloc: 1153827 });
    mob._combatUntil -= 10000;
    stamp(world, mob, null);
    expect(packets[1]).toMatchObject({ icon: 0x45f, action: 1, duration: 120 });
    sweepExpired(world, mob._combatUntil);
    expect(packets[2]).toMatchObject({ icon: 0x45f, action: 0 });
  });
});
