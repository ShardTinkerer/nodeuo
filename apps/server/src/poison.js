// Poison — 5-level damage-over-time system. Port of ServUO
// `Scripts/Misc/Poison.cs` (PoisonImpl) adapted to our timer-less effect
// model in status-effects.js.
//
// Levels (ServUO AOS table):
//   0  Lesser    min=4  max=16  scalar=7.5   intervalMs=2250  count=10
//   1  Regular   min=8  max=18  scalar=10.0  intervalMs=3250  count=10
//   2  Greater   min=12 max=20  scalar=15.0  intervalMs=4250  count=10
//   3  Deadly    min=16 max=30  scalar=30.0  intervalMs=5250  count=15
//   4  Lethal    min=20 max=50  scalar=35.0  intervalMs=5250  count=20
//
// Each tick rolls min..max scaled by `scalar/100`. We don't reproduce
// the random "delay before first tick" — the effect ticks every
// `tickIntervalMs` set on the descriptor, with the first tick at apply
// time + intervalMs (status-effects.tickAll handles cadence).
//
// Cure chance (from PoisonImpl.GetMessageInterval / Cure path): higher
// poison levels are progressively harder to cure. We compute a
// per-attempt success chance keyed off the curing skill (Magery for
// `Cure` spell, Healing for bandage cure):
//   skill 0   → base
//   skill 100 → +0.55
// Returns 0..1 — caller does the roll.

import { apply, remove, has } from './status-effects.js';

/** @typedef {0|1|2|3|4} PoisonLevel */

// Poison level table — DEFAULT values preserved here for tests + safety
// in case scripts haven't loaded the JSON yet (engine boots usable).
// Live data is set via setPoisonTable(...) from
// apps/scripts/src/systems/poison.js (+ data/config/poison-levels.json).
/** @type {Array<{name:string,minDmg:number,maxDmg:number,scalar:number,intervalMs:number,count:number}>} */
let TABLE = [
  { name: 'Lesser',  minDmg: 4,  maxDmg: 16, scalar: 7.5,  intervalMs: 2250, count: 10 },
  { name: 'Regular', minDmg: 8,  maxDmg: 18, scalar: 10.0, intervalMs: 3250, count: 10 },
  { name: 'Greater', minDmg: 12, maxDmg: 20, scalar: 15.0, intervalMs: 4250, count: 10 },
  { name: 'Deadly',  minDmg: 16, maxDmg: 30, scalar: 30.0, intervalMs: 5250, count: 15 },
  { name: 'Lethal',  minDmg: 20, maxDmg: 50, scalar: 35.0, intervalMs: 5250, count: 20 },
];

/** Replace the poison level table. Called by scripts/systems/poison.js. */
export function setPoisonTable(table) {
  if (Array.isArray(table) && table.length === 5) TABLE = table.slice();
}

/** Hook for damage delivery — main.js wires this so the tick can apply
 *  HP loss + broadcast 0x77 health update. Without it the effect is a
 *  no-op (tests stub the listener directly). */
let _damageHook = null;
export function setDamageHook(fn) { _damageHook = fn; }

/** Deal `amount` to `mob`. Routes through the registered hook so combat
 *  visibility / death handling stays in one place. Falls back to direct
 *  mutation for unit tests. */
function _dealDamage(mob, amount, source = null) {
  if (_damageHook) {
    try { _damageHook(mob, amount, source); return; } catch { /* fall through */ }
  }
  mob.hp = Math.max(0, (mob.hp ?? mob.hits ?? 100) - amount);
}

/**
 * Apply poison of the given level to a mobile. A boss rider or a spell
 * may shorten a dose, but never multiply its configured number of pulses.
 * Refuses to downgrade an active stronger poison.
 *
 * @param {*} mob
 * @param {PoisonLevel} level
 * @param {*} [source]
 * @param {number} [durationMs]
 * @returns {boolean} true if the effect was attached / refreshed
 */
export function applyPoison(mob, level, source = null, durationMs = Infinity) {
  if (!mob || mob.ghost || mob.dead || mob.hp <= 0 || !(durationMs > 0)) return false;
  // Audit #38 P1 #1 — Stone Form grants poison immunity. ServUO
  // `StoneFormSpell.CheckImmunity` short-circuits Poison.ApplyPoison.
  if (mob._stoneForm) return false;
  // Audit #38 P1 #2 — Evil Omen ups poison level by 1 then consumes.
  // ServUO `PoisonImpl.OnApply` reads `EvilOmen.TryEndEffect`.
  let lvlIn = level | 0;
  if ((mob.evilOmenUntil ?? 0) > Date.now()) {
    lvlIn += 1;
    mob.evilOmenUntil = 0;
  }
  const lvl = Math.max(0, Math.min(TABLE.length - 1, lvlIn));
  const def = TABLE[lvl];

  // Refuse to downgrade — stronger poison wins, weaker poison silently
  // bounces (mirrors ServUO Mobile.ApplyPoison behaviour where the
  // "you are already poisoned by a stronger poison" message fires).
  if (has(mob, 'poison')) {
    const cur = mob.effects?.find?.((e) => e.name === 'poison');
    // BH #13 B5 — equal-level poison no-op (ServUO "you are already
    // poisoned by an equal strength" message). Was `>` so equal-level
    // fell through to apply() which reset ticksRemaining to full count
    // → a 1-tick-left Regular poison could be refreshed for 10 more.
    if (cur && (cur.data?.level ?? 0) >= lvl) return false;
  }

  const now = Date.now();
  const duration = Math.min(durationMs, def.intervalMs * def.count);
  attachPoison(mob, lvl, source?.serial ?? 0, now + duration, now);
  return true;
}

/** Upper bound for a single dose before combat modifiers. */
export function poisonDamageCeiling(level, durationMs) {
  const def = TABLE[level];
  if (!def) return 0;
  const pulses = Math.min(def.count, Math.ceil(durationMs / def.intervalMs));
  return pulses * Math.max(1, Math.round(def.maxDmg * def.scalar / 100));
}

function clearPoison(mob) {
  mob.poisoned = false;
  mob.poisonLevel = 0;
  mob._poisonExpiresAt = 0;
  mob._poisonSourceSerial = 0;
}

// The expiry timestamp fixes both the number of pulses left and their
// phase. Reconnecting cannot restart an interval or replay missed damage.
function attachPoison(mob, level, sourceSerial, expiresAt, now) {
  const def = TABLE[level];
  const remaining = Math.min(def.count, Math.ceil((expiresAt - now) / def.intervalMs));
  const data = { level, source: sourceSerial || null, ticksRemaining: remaining };
  apply(mob, {
    name: 'poison',
    expiresAt,
    lastTickAt: expiresAt - remaining * def.intervalMs,
    tickIntervalMs: def.intervalMs,
    fixedPulses: true,
    data,
    tick(target, world, at) {
      if (target.ghost || target.hp <= 0) {
        remove(target, 'poison', world);
        return;
      }
      const dmg = (def.minDmg + Math.floor(Math.random() * (def.maxDmg - def.minDmg + 1)))
        * def.scalar / 100;
      data.ticksRemaining = Math.max(0, Math.min(data.ticksRemaining - 1,
        Math.ceil((expiresAt - (at ?? Date.now())) / def.intervalMs)));
      const source = sourceSerial ? world?.mobiles?.get(sourceSerial) ?? null : null;
      _dealDamage(target, Math.max(1, Math.round(dmg)), source);
    },
    onRemove: clearPoison,
  });
  mob.poisoned = true;
  mob.poisonLevel = level;
  mob._poisonExpiresAt = expiresAt;
  mob._poisonSourceSerial = sourceSerial;
}

/** Rebind saved poison after the world is populated and before login. */
export function reapplyPoisonAfterRestore(world, now = Date.now()) {
  let restored = 0;
  for (const mob of world.mobiles.values()) {
    if (!mob.poisoned && !mob._poisonExpiresAt) continue;
    const exp = mob._poisonExpiresAt;
    const level = mob.poisonLevel;
    if (!mob.poisoned || mob.ghost || mob.hp <= 0 || !Number.isFinite(exp) || exp <= now
        || !Number.isInteger(level) || !TABLE[level]) {
      clearPoison(mob);
      mob.flags &= ~0x04;
      continue;
    }
    attachPoison(mob, level, mob._poisonSourceSerial ?? 0, exp, now);
    // The status-icon observer is installed later during server boot.
    mob.flags = (mob.flags ?? 0) | 0x04;
    restored++;
  }
  return restored;
}

/**
 * Probability (0..1) that a cure attempt at the given skill (0..100)
 * succeeds against the current poison level on the target. Returns 0
 * if the target isn't poisoned. Source: ServUO PoisonImpl.GetMessageInterval +
 * Curse/Cure tables.
 *
 *   chance = (skill - minSkill) / range  + bonus
 *   level→{minSkill,range} table:
 *     0 → -10..40   (very forgiving)
 *     1 →   0..50
 *     2 →  20..60
 *     3 →  40..80
 *     4 →  60..100
 */
export function curingChance(mob, curingSkill = 0) {
  const e = mob?.effects?.find?.((x) => x.name === 'poison');
  if (!e) return 0;
  const lvl = e.data?.level ?? 0;
  const ranges = [
    { min: -10, max: 40 },
    { min:   0, max: 50 },
    { min:  20, max: 60 },
    { min:  40, max: 80 },
    { min:  60, max: 100 },
  ];
  const r = ranges[lvl] ?? ranges[ranges.length - 1];
  const span = r.max - r.min;
  const c = (curingSkill - r.min) / span;
  return Math.max(0, Math.min(1, c));
}

/**
 * Attempt to cure poison on `mob`. `curingSkill` is the skill driving
 * the attempt (Magery for Cure, Healing for bandage). Returns true on
 * success.
 */
export function attemptCure(mob, curingSkill = 100, world = null) {
  if (has(mob, 'poison') && Math.random() >= curingChance(mob, curingSkill)) return false;
  forceCure(mob, world);
  return true;
}

/** Force-clear poison without a roll — used by Cleanse By Fire / GM. */
export function forceCure(mob, world = null) {
  // Legacy imports may carry poison flags without an active effect.
  if (!mob) return false;
  const removed = remove(mob, 'poison', world);
  if (!removed && !mob.poisoned && !mob._poisonExpiresAt) return false;
  clearPoison(mob);
  return true;
}

/** Current poison level (0..4) or -1 if not poisoned. */
export function levelOf(mob) {
  const e = mob?.effects?.find?.((x) => x.name === 'poison');
  if (!e) return -1;
  return e.data?.level ?? 0;
}

/** Read-only table copy for tests / introspection. */
export function poisonTable() {
  return TABLE.map((row) => ({ ...row }));
}
