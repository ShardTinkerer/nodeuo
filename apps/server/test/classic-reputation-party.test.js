import { afterEach, describe, expect, it, vi } from 'vitest';
import { adjustKarma, karmaTitleFor } from '../src/notoriety.js';
import { PartyRegistry } from '../src/party.js';
import { combat } from '../src/net/handlers.js';
import { decodeSkills } from '../../client/src/net/incoming.js';

afterEach(() => vi.restoreAllMocks());

describe('classic skill notifications', () => {
  it('updates both client rows, with their own locks and caps, for a partial transfer', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const packets = [];
    const mob = {
      serial: 1, skills: { 1: 100, 2: 100, 3: 100, 4: 100, 5: 100, 6: 100, 7: 20.2, 8: 99.8 },
      skillLocks: { 7: 'down' }, skillCaps: { 7: 115 },
      client: { send: (packet) => packets.push(packet), sendSystemMessage: vi.fn() },
    };
    combat.awardSkill(mob, 8, 99.8);
    const updates = packets.filter((p) => p[0] === 0x3A);
    expect(updates.map((p) => p.length)).toEqual([13, 13]);
    expect(updates.map(decodeSkills)).toEqual([
      { type: 0xDF, skills: [{ id: 6, value: 200, base: 200, lock: 1, cap: 1150 }] },
      { type: 0xDF, skills: [{ id: 7, value: 1000, base: 1000, lock: 0, cap: 1000 }] },
    ]);
    expect(mob.client.sendSystemMessage).toHaveBeenCalledTimes(1);
  });

  it('sends nothing for a failed roll and only one delta without a transfer', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.999);
    const packets = [];
    const mob = {
      serial: 1, skills: { 1: 10, 2: 50 }, skillLocks: { 2: 'down' },
      client: { send: (packet) => packets.push(packet), sendSystemMessage: vi.fn() },
    };
    combat.awardSkill(mob, 1, 10);
    expect(packets).toHaveLength(0);
    expect(mob.client.sendSystemMessage).not.toHaveBeenCalled();
    random.mockReturnValue(0);
    combat.awardSkill(mob, 1, 10);
    expect(packets.filter((p) => p[0] === 0x3A).map(decodeSkills)).toEqual([
      { type: 0xDF, skills: [{ id: 0, value: 110, base: 110, lock: 0, cap: 1000 }] },
    ]);
    expect(mob.skills[2]).toBe(50);
  });
});

describe('classic reputation brackets', () => {
  it('uses the strongest earned title on both sides of zero', () => {
    const values = [-10000, -9999, -5000, -4999, -1250, -1249, 0, 1250, 5000, 10000];
    expect(values.map(karmaTitleFor)).toEqual([
      'the Dread Lord', 'the Wicked', 'the Wicked', 'the Disgraced', 'the Disgraced',
      null, null, 'the Trustworthy', 'the Honorable', 'the Glorious Lord',
    ]);
  });

  it('announces one change per crossing and respects locked karma', () => {
    const sendSystemMessage = vi.fn();
    const mob = { name: 'Rook', karma: -4999, client: { sendSystemMessage } };
    adjustKarma(mob, -1);
    adjustKarma(mob, -100);
    expect(sendSystemMessage).toHaveBeenCalledTimes(1);
    expect(sendSystemMessage).toHaveBeenLastCalledWith(expect.stringContaining('the Wicked'));
    adjustKarma(mob, -5000);
    expect(sendSystemMessage).toHaveBeenLastCalledWith(expect.stringContaining('the Dread Lord'));
    mob.karmaLocked = true;
    expect(adjustKarma(mob, 100)).toBe(-10000);
    expect(sendSystemMessage).toHaveBeenCalledTimes(2);
  });
});

describe('party invitation age', () => {
  function fixture() {
    const mobiles = new Map([1, 2, 3].map((serial) => [serial, { serial, client: { send: vi.fn() } }]));
    const parties = new PartyRegistry({ mobiles });
    const clock = vi.spyOn(Date, 'now').mockReturnValue(0);
    parties.invite(1, 2);
    return { parties, clock, mobiles };
  }

  it('rejects a stale invitation before leaving a valid group and allows a new invitation', () => {
    const { parties, clock } = fixture();
    parties.invite(3, 2);
    parties.accept(2, 3);
    const current = parties.partyOf(2);
    clock.mockReturnValue(60_000);
    parties.accept(2, 1);
    expect(parties.partyOf(2)).toBe(current);
    expect(current.members).toEqual([3, 2]);
    expect(parties.partyOf(1)).toBeNull();
    expect(parties.byId.has(1)).toBe(false);
    parties.invite(1, 2);
    parties.accept(2, 1);
    expect(parties.partyOf(2).members).toEqual([1, 2]);
  });

  it('keeps an existing group when another invitation has expired', () => {
    const { parties, clock } = fixture();
    parties.invite(1, 3);
    clock.mockReturnValue(59_999);
    parties.accept(3, 1);
    clock.mockReturnValue(60_001);
    parties.accept(2, 1);
    expect(parties.partyOf(1).members).toEqual([1, 3]);
    expect(parties.partyOf(1).pending.size).toBe(0);
  });

  it('refreshes an expired popup and accepts the legacy serial-only format', () => {
    const { parties, clock, mobiles } = fixture();
    clock.mockReturnValue(60_000);
    parties.invite(1, 2);
    expect(mobiles.get(2).client.send).toHaveBeenCalledTimes(2);
    parties.partyOf(1).pending.set(2, 1);
    parties.accept(2, 1);
    expect(parties.partyOf(2).members).toEqual([1, 2]);
  });
});
