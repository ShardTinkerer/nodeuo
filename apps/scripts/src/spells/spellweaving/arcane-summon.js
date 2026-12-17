import { aura, broadcastEffect, broadcastHealthUpdate, broadcastSound } from '../_helpers.js';
import { findSummonSpot, liveFollowerSlots, summonOne } from '../_summon-helpers.js';

const KIND = 'arcane-construct';

export default {
  name: 'arcane-summon',
  canCast({ caster }, api) {
    const template = api.monsters?.get?.(KIND);
    if (!template) return { ok: false, reason: 'missing-construct-template' };
    if (liveFollowerSlots(api, caster) + template.controlSlots > (caster.followersMax ?? 5)) {
      return { ok: false, reason: 'too-many-followers' };
    }
    if (!findSummonSpot(api, caster)) return { ok: false, reason: 'no-summon-space' };
    return { ok: true };
  },
  cast(api, ctx) {
    // Recheck the space and slots after the cast delay. The shared path
    // handles speech orders, disappearance, dispel and follower accounting.
    const construct = summonOne(api, ctx, {
      kind: KIND, templateOnly: true, durationMs: 90_000,
      followerCost: api.monsters.get(KIND).controlSlots,
      label: 'Your arcane construct follows your attacks for 90 seconds.',
    });
    if (!construct) return;
    broadcastHealthUpdate(api, api.world, construct);
    broadcastEffect(api, api.world, construct, aura(api, construct, { itemId: 0x375A, hue: 0x4D2 }));
    broadcastSound(api, api.world, construct, 0x5BB);
  },
};
