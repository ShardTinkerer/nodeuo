// MysticTransformationSpell — ServUO `Spells/Mysticism/Mystic.cs` base
// transformation. The base ServUO class is abstract; concrete subclasses
// are Stone Form (already shipped) and (in some shards) an alternate
// transformation. We surface the "alternate" form here as Hammer Form:
// a 60-s mystic battle transformation that boosts physical damage and
// mana regen at the cost of move speed.
//
// Mirrors the resist-overlay + body swap pattern used by Stone Form,
// Reaper Form, and Lich Form so the rest of the engine reads the same
// fields uniformly.

import { aura, broadcastEffect, broadcastSound, broadcastBodyChange, skillValue } from '../_helpers.js';

const SKILL_MYSTICISM = 56;
const SKILL_FOCUS     = 51;
const SKILL_IMBUING   = 57;
const DURATION_MS     = 60 * 1000;
// Stock golem animation. 0x192 is reserved for a human ghost on every client.
export const HAMMER_BODY = 0x2F0;

export default {
  name: 'mystic-transformation', school: 'mysticism', circle: 5, mana: 23,
  cast(api, ctx) {
    const m = ctx.sender;
    if (m.dead || m.ghost || m.mountedFrom || m._mountItemSerial || m.flying) {
      ctx.state.sendSystemMessage?.('You must be alive and on foot to transform.');
      return false;
    }
    if (m._origBody != null) {
      ctx.state.sendSystemMessage?.('You are already transformed.');
      return false;
    }
    const mys = skillValue(m, SKILL_MYSTICISM);
    const sec = Math.max(skillValue(m, SKILL_FOCUS), skillValue(m, SKILL_IMBUING));
    const dmgBonus = Math.floor((mys + sec) / 12);          // +10..16 % SDI
    const manaRegen = Math.floor((mys + sec) / 200);        // +0..4 mana/s
    const resBonus = Math.max(2, Math.min(6, Math.floor((mys + sec) / 32)));

    m._origBody = m.body ?? m.bodyId;
    m.body = m.bodyId = HAMMER_BODY;
    const prior = m._resistOverlay ?? {};
    m._resistOverlay = {
      physical: (prior.physical | 0) + resBonus,
      fire:     prior.fire     | 0,
      cold:     prior.cold     | 0,
      poison:   prior.poison   | 0,
      energy:   prior.energy   | 0,
    };
    m._resBagDirty = true;
    m._mysticTransformation = true;
    m._mysticTransformDmgBonus = dmgBonus;
    m._mysticTransformManaRegen = manaRegen;
    m._mysticTransformUntil = Date.now() + DURATION_MS;
    // Timed effects participate in dispel, death and save cleanup. Remove
    // exactly this overlay delta, even when another spell changed resists.
    const until = m._mysticTransformUntil;
    function onRemove(mob) {
      if (!mob._mysticTransformation || mob._mysticTransformUntil !== until) return;
      const restore = !mob.ghost && !mob.dead && mob.body === HAMMER_BODY && mob._origBody != null;
      if (restore) mob.body = mob.bodyId = mob._origBody;
      if (mob._resistOverlay) {
        const cur = { ...mob._resistOverlay };
        cur.physical = (cur.physical | 0) - resBonus;
        mob._resistOverlay = Object.values(cur).some(Boolean) ? cur : null;
      }
      mob._resBagDirty = true;
      delete mob._mysticTransformation;
      delete mob._mysticTransformDmgBonus;
      delete mob._mysticTransformManaRegen;
      delete mob._mysticTransformUntil;
      delete mob._origBody;
      if (restore) {
        broadcastBodyChange(api, api.world, mob);
        mob.client?.sendSystemMessage?.('The mystic energies fade from your form.');
      }
    }
    if (api.statusEffects?.apply) {
      api.statusEffects.apply(m, {
        name: 'mystic-transformation', durationMs: DURATION_MS,
        data: { resistDeltas: { physical: resBonus } }, onRemove,
      });
    } else {
      setTimeout(() => onRemove(m), DURATION_MS).unref?.();
    }

    try {
      broadcastBodyChange(api, api.world, m);
      broadcastEffect(api, api.world, m, aura(api, m, { itemId: 0x375A, hue: 0x47 }));
      broadcastSound(api, api.world, m, 0x208);
    } catch { /* */ }
    ctx.state.sendSystemMessage?.('Mystic energies forge your body into a vessel of war.');
    return true;
  },
};
