import { describe, it, expect, vi } from 'vitest';
import { serializeMobile } from '../src/world/persistence.js';
import * as statusEffects from '../src/status-effects.js';
import mystic, { HAMMER_BODY } from '../../scripts/src/spells/mysticism/mystic-transformation.js';
import wraith from '../../scripts/src/spells/necro/wraith-form.js';

function setup(body = 0x191) {
  const sender = {
    serial: 13,
    isPlayer: true,
    body,
    bodyId: body,
    _resistOverlay: { physical: 4, fire: 6 },
    client: { send: vi.fn() },
  };
  const world = { mobiles: new Map([[sender.serial, sender]]) };
  const protocol = {
    mobileUpdate: (v) => v,
    playSound: () => null,
    huedEffect: () => null,
    EffectKind: { FromSource: 0 },
  };
  const api = { world, statusEffects, protocol };
  const ctx = { sender, state: { sendSystemMessage: vi.fn() } };
  return { api, ctx, sender };
}
describe('Living transformation identity', () => {
  it('uses a living golem for Hammer Form and broadcasts that exact body', () => {
    const { api, ctx, sender } = setup();
    expect(mystic.cast(api, ctx)).toBe(true);
    expect(sender).toMatchObject({ body: 0x2f0, bodyId: 0x2f0, _origBody: 0x191 });
    expect(sender.client.send).toHaveBeenCalledWith(expect.objectContaining({ body: HAMMER_BODY }));
    expect(mystic.cast(api, ctx)).toBe(false);
    expect(sender.effects).toHaveLength(1);
    expect(sender.effects[0].name).toBe('mystic-transformation');
  });
  it('preserves unrelated overlays during dispel and cancels all bonuses', () => {
    const { api, ctx, sender } = setup();
    mystic.cast(api, ctx);
    sender._resistOverlay.physical += 3;
    sender._resistOverlay.energy = 12;
    expect(statusEffects.remove(sender, 'mystic-transformation')).toBe(true);
    expect(sender).toMatchObject({
      body: 0x191,
      bodyId: 0x191,
      _resistOverlay: { physical: 7, fire: 6, energy: 12 },
    });
    expect(sender._origBody).toBeUndefined();
    expect(sender._mysticTransformUntil).toBeUndefined();
    expect(sender._mysticTransformDmgBonus).toBeUndefined();
  });
  it('keeps ghost identity when an effect expires after death', () => {
    const { api, ctx, sender } = setup();
    mystic.cast(api, ctx);
    sender.body = sender.bodyId = 0x193;
    sender.ghost = true;
    statusEffects.tickAll(api.world, Date.now() + 61_000);
    expect(sender).toMatchObject({ body: 0x193, bodyId: 0x193, _resistOverlay: { physical: 4, fire: 6 } });
    expect(sender._origBody).toBeUndefined();
    expect(mystic.cast(api, ctx)).toBe(false);
  });
  it('saves the underlying appearance and strips timed resistance without touching the live effect', () => {
    const { api, ctx, sender } = setup();
    mystic.cast(api, ctx);
    const row = serializeMobile(sender);
    expect(row).toMatchObject({ body: 0x191, bodyId: 0x191, _resistOverlay: { physical: 4, fire: 6 } });
    expect(row._mysticTransformation).toBeUndefined();
    expect(row._mysticTransformManaRegen).toBeUndefined();
    expect(sender.body).toBe(HAMMER_BODY);
    expect(sender._resistOverlay.physical).toBeGreaterThan(4);
  });
  it('picks the female wraith on all three races', () => {
    for (const body of [0x191, 0x25e, 0x29b]) {
      const { api, ctx, sender } = setup(body);
      wraith.cast(api, ctx);
      expect(sender.body).toBe(748);
      statusEffects.remove(sender, 'wraith-form');
      expect(sender.body).toBe(body);
    }
  });
});
