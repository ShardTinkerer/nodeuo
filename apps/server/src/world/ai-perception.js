import { inWorldLayer } from './visibility.js';
import { lineOfSight } from './los.js';

// A spawn can specify just its template and home, and saves can predate a
// new timer. Keep the shared state object (several scripts retain it).
export function initialState(behavior, state) {
  if (state == null) return behavior.initState?.() ?? {};
  if (!behavior.initState || typeof state !== 'object' || Array.isArray(state)) return state;
  const defaults = behavior.initState();
  if (!defaults || typeof defaults !== 'object') return state;
  if (!Object.isExtensible(state)) state = { ...state };
  for (const key of Object.keys(defaults)) {
    if (state[key] === undefined) state[key] = defaults[key];
  }
  return state;
}

export function canTarget(mob, other, now = Date.now()) {
  if (
    !mob ||
    !other ||
    mob === other ||
    mob.serial === other.serial ||
    mob.map !== other.map ||
    other.ghost ||
    !(other.hp > 0) ||
    other.hidden ||
    other.visible === false ||
    other.flags & 0x80 ||
    other.mounted ||
    other.client?._closed ||
    (other.isPlayer && !other.client) ||
    !inWorldLayer(mob, other) ||
    !inWorldLayer(other, mob) ||
    mob._peacefulUntil > now
  )
    return false;
  const master = mob.controlMaster || mob.summonedBy || mob.ownerSerial;
  const ally = other.controlMaster || other.summonedBy || other.ownerSerial;
  if ((master && (master === other.serial || master === ally)) || ally === mob.serial) return false;
  if (mob._provokedUntil > now && mob._provokedTarget) return mob._provokedTarget === other.serial;
  return !mob.team || mob.team !== other.team;
}

export function canSee(mob, target) {
  return !!(
    mob &&
    target &&
    mob.map === target.map &&
    inWorldLayer(mob, target) &&
    lineOfSight(mob.map, mob, target)
  );
}

// Combat scripts normally read targetSerial. Keep their aim in sync with
// bard skills while leaving the NPC's normal timers and patrol home intact.
export function bardOverride(world, mob, binding, now) {
  const state = binding.state;
  if (mob._peacefulUntil > now) {
    mob.combatant = 0;
    binding.provoked = 0;
    if (state && typeof state === 'object') {
      if (state.targetSerial) state.targetSerial = 0;
      if (state.currentTargetSerial) state.currentTargetSerial = 0;
      if (state.path) state.path = null;
    }
    return true;
  }
  const id = mob._provokedUntil > now && mob._provokedTarget;
  if (id && canTarget(mob, world.mobiles.get(id), now)) {
    mob.combatant = binding.provoked = id;
    if (state && typeof state === 'object') state.targetSerial = id;
  } else if (binding.provoked || mob._provokedTarget) {
    const old = binding.provoked || mob._provokedTarget;
    if (state?.targetSerial === old) state.targetSerial = 0;
    if (mob.combatant === old) mob.combatant = 0;
    binding.provoked = mob._provokedTarget = mob._provokedUntil = 0;
  }
  return false;
}

// Only the first successful focus of a real hostile behaviour is announced.
// An information script observing a passerby is not a combatant.
const hostile = new Set([
  'aggressive',
  'archer',
  'predator',
  'mage',
  'necromage',
  'necro',
  'mystic',
  'spellbinder',
  'spellweaving',
  'berserk',
  'orc-scout',
  'thief',
  'ninja',
  'samurai',
  'paladin',
  'boss',
]);
export function reportFocus(ai, mob, binding, now) {
  const serial = binding.state?.targetSerial >>> 0;
  if (!serial) {
    binding.focus = 0;
    return;
  }
  if (!hostile.has(binding.behavior) || mob.controlled) return;
  const acquisition = binding.focus !== serial;
  if (!acquisition && (!(binding.pendingUntil > now) || binding.nextNotice > now)) return;
  const target = ai.world.mobiles.get(serial);
  if (
    !target?.client ||
    !canTarget(mob, target, now) ||
    mob.hidden ||
    mob.visible === false ||
    mob.flags & 0x80
  )
    return;
  if (acquisition) {
    binding.focus = serial;
    ai.schedulerDiagnostics.acquisitions++;
    // World replication may still be adding this creature to the client's
    // view. Retry briefly, without announcing stale targets later in combat.
    binding.pendingUntil =
      ai.deps.onFocus && target.client.supportsNodeUO?.('combat.telegraphs') ? now + 3000 : 0;
  }
  if (!(binding.pendingUntil > now) || binding.nextNotice > now) return;
  binding.nextNotice = now + 500;
  if (!canSee(mob, target)) return;
  try {
    if (ai.deps.onFocus(mob, target, now) === false) return;
  } catch {
    // A disconnected recipient must not trip the behaviour circuit breaker.
    ai.schedulerDiagnostics.noticeErrors++;
  }
  binding.pendingUntil = 0;
  binding.nextNotice = now + 2500;
}
