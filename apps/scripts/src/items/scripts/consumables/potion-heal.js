// Healing potion strengths follow the three ServUO AOS variants.
// Drinking is consumeOne() — stack-aware so a 3-pack of potions
// decrements amount by 1, a single bottle gets destroyed.
//
// BaseHealPotion locks the healing family for the duration of the
// potion just used. Switching to a weaker bottle cannot shorten the lock.

import { consumeOne } from '../_shared/consume.js';

const lesser = [6, 8, 3_000];
const normal = [13, 16, 8_000];
const greater = [20, 25, 10_000];

function strength(item) {
  const id = item.definitionId ?? item.tagId ?? item.servuoClass;
  if (id === 'potion-lesser-heal' || id === 'LesserHealPotion') return lesser;
  if (id === 'potion-greater-heal' || id === 'GreaterHealPotion') return greater;
  return normal;
}

export default function buildPotionHealScript(api) {
  return {
    name: 'potion-heal',
    onUse(world, item, user) {
      if (!user || user.ghost || user.hp <= 0) return false;
      const now = Date.now();
      if (user.hp >= user.hpMax) {
        user.client?.sendSystemMessage?.('You are already at full health.');
        return false;
      }
      if (user.poisoned || api.statusEffects?.has?.(user, 'poison') || (user._mortalStrikeUntil ?? 0) > now
          || user.effects?.some?.(effect => effect?.name === 'mortal-strike')) {
        user.client?.sendSystemMessage?.('You cannot heal yourself in your current state.');
        return false;
      }
      const readyAt = user._healPotionReadyAt ?? 0;
      if (readyAt > now) {
        const wait = Math.ceil((readyAt - now) / 1000);
        user.client?.sendSystemMessage?.(`You must wait ${wait}s before drinking another potion.`);
        return false;
      }
      const [min, max, delay] = strength(item);
      const heal = Math.min((user.hpMax ?? 50) - user.hp, min + Math.floor(Math.random() * (max - min + 1)));
      user.hp += heal;
      user._healPotionReadyAt = now + delay;
      user.client?.sendSystemMessage?.(`You drink the healing potion (+${heal} HP).`);
      if (api.protocol?.healthUpdate && user.client) {
        user.client.send(api.protocol.healthUpdate({
          serial: user.serial, current: user.hp, max: user.hpMax ?? 50,
        }));
      }
      consumeOne(api, world, item, user);
      return true;
    },
  };
}
