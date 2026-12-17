// ThiefAI — NPC pickpocket / poisoner. Mirrors ServUO `ThiefAI.cs`.
//
// Behavior:
//   - Approach silently (favours Hiding skill if available).
//   - When adjacent to a player, attempt to "snoop" their backpack
//     (we surface the gesture as a hidden flag so detection scripts
//     can react).
//   - On melee opportunity, swing a poisoned blade — applies the
//     `poison` status effect via api.statusEffects on hit.
import { approach, face, focus, inReach } from './_pursuit.js';

/** @param {import('@uo/server/src/scripts.js').ScriptAPI} api */
export default function register(api) {
  if (!api.ai || !api.combat) return () => {};
  const FALLBACK = {
    name: 'a thief',
    body: 0x0190,
    hue: 0,
    hp: 50,
    mana: 30,
    manaMax: 30,
    aggroRange: 8,
    attackInterval: 1500,
    poison: { name: 'lesser', durationMs: 12_000 },
  };
  const cfgFor = (kind) => api.monsters?.get?.(kind) ?? FALLBACK;

  api.ai.registerBehavior({
    name: 'thief',
    initState() {
      return { kind: null, targetSerial: 0, nextStepAt: 0, nextSwingAt: 0, home: null };
    },
    tick(ctx, mob, state) {
      if (state.home === null) state.home = { x: mob.x, y: mob.y };
      const cfg = cfgFor(state.kind);
      const now = ctx.now;
      const target = focus(api, ctx, mob, state, cfg, 8);
      const hidden = !!target && !inReach(mob, target);
      if (hidden !== !!mob.hidden) {
        mob.hidden = hidden;
        ctx.broadcastMove?.(mob);
      }
      if (!target) return;
      if (hidden) {
        approach(api, ctx, mob, state, target, 350);
        return;
      }
      if (now >= (state.nextSwingAt ?? 0)) {
        face(ctx, mob, target);
        state.nextSwingAt = now + (cfg.attackInterval ?? 1500);
        api.combat.animate(ctx.world, mob, 0x09);
        const dmg = 4 + Math.floor(Math.random() * 6);
        api.combat.damage(ctx.world, target, dmg, mob);
        // Apply poison via status effects (if available).
        if (api.statusEffects && cfg.poison) {
          api.statusEffects.apply(target, {
            name: 'poison',
            durationMs: cfg.poison.durationMs ?? 10_000,
            tickIntervalMs: 2000,
            data: { tier: cfg.poison.name ?? 'lesser' },
            tick(victim, w) {
              const t = (cfg.poison.dmg ?? 3) + Math.floor(Math.random() * 3);
              api.combat.damage(w, victim, t, mob);
            },
          });
        }
      }
    },
  });

  return () => api.ai.unregisterBehavior('thief');
}
