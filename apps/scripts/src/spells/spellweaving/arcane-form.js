import { aura, broadcastEffect, broadcastSound } from '../_helpers.js';

// Keep the temporary bonuses separate from equipment. Both consumers
// check the deadline and apply their normal caps after adding the bonus.

export default {
  name: 'arcane-form',
  canCast({ caster }) {
    return caster._arcaneFormUntil > Date.now()
      ? { ok: false, reason: 'already-in-arcane-form' } : { ok: true };
  },
  cast(api, ctx) {
    const m = ctx.sender;
    if (m._arcaneFormUntil && m._arcaneFormUntil > Date.now()) {
      ctx.state.sendSystemMessage('You are already in arcane form.');
      return;
    }
    const until = Date.now() + 60_000;
    // Install first. If an expired copy awaits the next sweep, its
    // onRemove runs synchronously during replacement.
    api.statusEffects.apply(m, {
      name: 'arcane-form', expiresAt: until, icon: 0x420,
      onRemove(mob) {
        delete mob._arcaneFormSDI;
        delete mob._arcaneFormLMC;
        delete mob._arcaneFormUntil;
      },
    });
    m._arcaneFormUntil = until;
    m._arcaneFormSDI = 10;
    m._arcaneFormLMC = 5;
    broadcastEffect(api, api.world, m, aura(api, m, { itemId: 0x376A, hue: 0x4D2 }));
    broadcastSound(api, api.world, m, 0x5BB);
    ctx.state.sendSystemMessage('Arcane Form grants +10% spell damage and 5% lower mana cost for one minute.');
  },
};
