// NinjaAI — stealth + backstab + smoke-bomb retreat. ServUO `NinjaAI.cs`.
//
// Behavior cycle:
//   1. Hidden by default; approaches target while invisible.
//   2. On adjacency, reveal + 2x melee swing (backstab burst).
//   3. After burst, smoke-bomb (re-hide) + 2-tile retreat.
//   4. Cooldown 4s before next burst.

import { approach, face, focus, inReach, retreat } from './_pursuit.js';

/** @param {import('@uo/server/src/scripts.js').ScriptAPI} api */
export default function register(api) {
  if (!api.ai || !api.combat) return () => {};
  const FALLBACK = {
    name: 'a ninja',
    body: 0x0190,
    hue: 0x21,
    hp: 80,
    hpMax: 80,
    aggroRange: 10,
    attackInterval: 800,
  };
  const cfgFor = (kind) => api.monsters?.get?.(kind) ?? FALLBACK;

  api.ai.registerBehavior({
    name: 'ninja',
    initState() {
      return {
        kind: null,
        targetSerial: 0,
        nextStepAt: 0,
        nextBurstAt: 0,
        burstSwingsLeft: 0,
        retreatUntil: 0,
      };
    },
    tick(ctx, mob, state) {
      const cfg = cfgFor(state.kind);
      const now = ctx.now;
      const target = focus(api, ctx, mob, state, cfg, 10);
      if (!target) {
        state.burstSwingsLeft = 0;
        return;
      }
      if (now < state.retreatUntil) {
        retreat(api, ctx, mob, state, target);
        return;
      }
      if (!inReach(mob, target)) {
        // A target leaving during a burst used to strand the ninja forever.
        state.burstSwingsLeft = 0;
        if (!mob.hidden) {
          mob.hidden = true;
          ctx.broadcastMove?.(mob);
        }
        approach(api, ctx, mob, state, target, 300);
        return;
      }
      if (!state.burstSwingsLeft && now >= (state.nextBurstAt ?? 0)) {
        state.burstSwingsLeft = 2;
      }
      if (state.burstSwingsLeft > 0) {
        if (mob.hidden) {
          mob.hidden = false;
          ctx.broadcastMove?.(mob);
        }
        face(ctx, mob, target);
        state.burstSwingsLeft--;
        api.combat.animate(ctx.world, mob, 0x09);
        const base = (cfg.dmgMin ?? 6) + Math.floor(Math.random() * 6);
        // Backstab: +50% damage on first hit if target unaware.
        const mul = state.burstSwingsLeft === 1 ? 1.5 : 1.0;
        api.combat.damage(ctx.world, target, Math.round(base * mul), mob);
        if (state.burstSwingsLeft === 0) {
          // Smoke bomb — re-hide, retreat for 1.5s, then 4s cooldown.
          mob.hidden = true;
          ctx.broadcastMove?.(mob);
          state.retreatUntil = now + 1500;
          state.nextBurstAt = now + 4000;
        }
      }
    },
  });

  return () => api.ai.unregisterBehavior('ninja');
}
