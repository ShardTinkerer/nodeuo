import { buffAdd, buffRemove } from '@uo/protocol';
import { buffIconForEffect } from '../status-effects.js';

const DEBUFF_NAMES = new Set([
  'poison', 'curse', 'masscurse', 'paralyze', 'weaken', 'clumsy', 'feeblemind', 'sleep',
  'bleed', 'strangle', 'corpseskin', 'mindrot', 'painspike', 'evilomen', 'bloodoathcurse',
  'mortalstrike', 'spellplague', 'thunderstorm', 'essenceofwind', 'despair',
]);

const iconOf = effect => effect.icon ?? buffIconForEffect(effect.name);

export function sendStatusIcon(state, mob, action, effect, now = Date.now()) {
  const icon = iconOf(effect);
  if (action === 'remove') {
    // Shards can reuse a classic icon for more than one custom effect.
    const other = mob.effects?.findLast(e => e !== effect && iconOf(e) === icon && e.expiresAt > now);
    if (!other) return state.send(buffRemove({ serial: mob.serial, icon }));
    effect = other;
  }
  const normalized = String(effect.name).toLowerCase().replace(/[^a-z]/g, '');
  state.send(buffAdd({
    serial: mob.serial, icon, name: effect.name,
    kind: DEBUFF_NAMES.has(normalized) ? 'debuff' : 'buff',
    remainingMs: Number.isFinite(effect.expiresAt) ? Math.max(1, effect.expiresAt - now) : 0,
  }));
}

export function restoreStatusIcons(state, mob, now = Date.now()) {
  for (const effect of mob.effects ?? []) {
    if (effect.expiresAt > now) sendStatusIcon(state, mob, 'add', effect, now);
  }
  if (mob._combatUntil > now) {
    state.send(buffAdd({ serial: mob.serial, icon: 0x45f, remainingMs: mob._combatUntil - now,
      titleCliloc: 1153801, secondaryCliloc: 1153827, name: '', kind: '' }));
  }
}
