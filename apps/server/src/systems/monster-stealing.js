// A stamped monster carries a finite, per-spawn stash. The thirty second
// interval limits attempts on that creature across thieves and restarts.
import { effectiveSkill } from '../combat-formulas.js';
import { childrenOf } from '../world/items.js';
import { inWorldLayer } from '../world/visibility.js';
import { canCarry, pileWeight } from '../world/weight.js';

const COOLDOWN_MS = 30_000;
const SKILL_STEALING = 34;

export function canSteal(mob, target) {
  return !!(mob && target && target !== mob && target.hp > 0 && !target.dead && !target.ghost
    && !target.isPlayer && !target.client && !target.controlMaster && !target.summonedBy
    && !target.invulnerable && !target.hidden && !target.summoned && target._stealableLoot
    && Array.isArray(target._stealablePool) && target._stealablePool.length
    && !mob.ghost && !mob.dead && mob.hp > 0 && !mob.warMode
    && mob.map === target.map && inWorldLayer(mob, target)
    && Math.max(Math.abs(mob.x - target.x), Math.abs(mob.y - target.y)) <= 2
    && Math.abs(mob.z - target.z) <= 16);
}

export function tryMonsterSteal(api, mob, target) {
  const { world } = api;
  if (!canSteal(mob, target) || world.mobiles.get(target.serial) !== target
    || api.ai?.canSee?.(mob, target) === false) {
    return { ok: false, reason: 'No stealable loot on that creature.' };
  }
  const now = Date.now();
  if (target._stealNextAt > now) return { ok: false, reason: 'You cannot steal again so soon.' };
  const pack = [...childrenOf(world, mob.serial)].find(it => it.layer === 21);
  if (!pack) return { ok: false, reason: 'You need a backpack.' };

  const margin = effectiveSkill(mob, SKILL_STEALING) - Math.min(95, Math.max(5, (target.fame ?? 5000) / 100));
  const chance = Math.min(95, Math.max(5, 50 + margin));
  if (Math.random() * 100 >= chance) {
    target._stealNextAt = now + COOLDOWN_MS;
    world.markEntityProperties?.(target, 'mobile');
    api.ai?.wake?.(target, mob);
    return { ok: false, attempted: true, aggro: true, criminal: margin < -25, reason: 'Caught! They noticed you.' };
  }

  const pool = target._stealablePool;
  const index = Math.floor(Math.random() * pool.length);
  const pick = pool[index];
  if (!canCarry(world, mob, pileWeight(pick))) return { ok: false, reason: 'That is too heavy.' };
  const item = api.items.createItem(world, {
    itemId: pick.itemId, name: pick.name ?? 'stolen item', hue: pick.hue ?? 0, amount: 1,
    servuoClass: pick.servuoClass ?? 'StealableInstance', servuoClasses: pick.servuoClasses,
    parent: pack.serial, x: 0, y: 0, z: 0, map: mob.map, gridX: 30, gridY: 30,
  });
  if (!item || item.parent !== pack.serial) return { ok: false, reason: 'You could not take the item.' };
  pool.splice(index, 1);
  target._stealNextAt = now + COOLDOWN_MS;
  world.markEntityProperties?.(target, 'mobile');
  return { ok: true, attempted: true, item };
}
