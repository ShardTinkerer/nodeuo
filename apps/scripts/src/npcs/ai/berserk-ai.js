// BerserkAI — never flees, hits harder as HP drops. Mirrors ServUO
// `BerserkAI.cs` ("Lord Oaks" lich-style enrage).
//
// Damage scaling:
//   HP > 75% → 1.0×
//   HP 25-75% → 1.25×
//   HP < 25% → 1.5× + +1 swing speed (stacks with paragon if applicable)

import { approach, face, focus, inReach } from './_pursuit.js';

/** @param {import('@uo/server/src/scripts.js').ScriptAPI} api */
export default function register(api) {
  if (!api.ai || !api.combat) return () => {};
  const FALLBACK = {
    name: 'a berserker',
    body: 0x0011,
    hue: 0x40,
    hp: 200,
    hpMax: 200,
    aggroRange: 12,
    attackInterval: 1400,
  };
  const cfgFor = (kind) => api.monsters?.get?.(kind) ?? FALLBACK;

  api.ai.registerBehavior({
    name: 'berserk',
    initState() {
      return { kind: null, targetSerial: 0, nextStepAt: 0, nextSwingAt: 0 };
    },
    tick(ctx, mob, state) {
      const cfg = cfgFor(state.kind);
      const now = ctx.now;
      const target = focus(api, ctx, mob, state, cfg, 12);
      if (!target) return;
      if (!inReach(mob, target)) {
        approach(api, ctx, mob, state, target, 280);
        return;
      }

      // HP-driven aggression multiplier.
      const hpFrac = (mob.hp ?? 0) / Math.max(1, mob.hpMax ?? 1);
      const dmgMul = hpFrac < 0.25 ? 1.5 : hpFrac < 0.75 ? 1.25 : 1.0;
      const swingMul = hpFrac < 0.25 ? 0.7 : 1.0;

      if (now >= (state.nextSwingAt ?? 0)) {
        face(ctx, mob, target);
        state.nextSwingAt = now + Math.max(400, (cfg.attackInterval ?? 1400) * swingMul);
        api.combat.animate(ctx.world, mob, 0x09);
        const base =
          (cfg.dmgMin ?? 8) + Math.floor(Math.random() * Math.max(1, (cfg.dmgMax ?? 16) - (cfg.dmgMin ?? 8)));
        api.combat.damage(ctx.world, target, Math.round(base * dmgMul), mob);
      }
    },
  });

  return () => api.ai.unregisterBehavior('berserk');
}
