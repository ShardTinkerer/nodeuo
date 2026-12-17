// Ordinary magery uses the same book and pursuit code as the other schools.
import { registerCasterBehavior } from './_caster-helper.js';
import { isHumanoid, retreat } from './_pursuit.js';
import { sendToClientsNear } from '../../_spatial.js';

const spells = [
  { name: 'Magic Arrow', mana: 6, damage: [3, 7], soundId: 0x1e5, graphicId: 0x36e4, fxSpeed: 7 },
  { name: 'Fireball', mana: 9, damage: [6, 12], soundId: 0x15e, graphicId: 0x36d4, fxSpeed: 5 },
];

export default function register(api) {
  if (!api.ai || !api.combat || !api.protocol || !api.monsters) return () => {};
  return registerCasterBehavior(api, {
    name: 'mage',
    recoveryMs: 1500,
    spellsField: 'magery.spells',
    fallbackSpells: spells,
    preCast(mob, target, ctx, state) {
      if (!mob.hpMax || mob.hp >= 0.2 * mob.hpMax || !(mob.mana >= 11)) return false;
      mob._fleeingUntil = ctx.now + 3000;
      retreat(api, ctx, mob, state, target);
      mob.mana -= 11;
      mob.hp = Math.min(mob.hpMax, mob.hp + 25 + Math.floor(Math.random() * 11));
      api.combat.animate(ctx.world, mob, isHumanoid(mob) ? 0x10 : 12);
      if (api.protocol.healthUpdate) {
        sendToClientsNear(
          api,
          mob,
          api.protocol.healthUpdate({ serial: mob.serial, current: mob.hp, max: mob.hpMax }),
        );
      }
      return true;
    },
  });
}
