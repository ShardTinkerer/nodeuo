// Reagent consumption — ENGINE.
//
// Reagent TABLE (spellId → required reagent itemIds[]) is projected out
// of the unified `apps/scripts/src/data/config/spells.json` catalog and
// pushed in at startup by `apps/scripts/src/spells/reagents.js` via
// `setReagentTable`. Pre-2026-05-17 the table lived in a standalone
// `spell-reagents.json` next to `spell-names.json` and `spell-data.json`
// — all three merged into `spells.json` so there's one row per spell
// with every field a caller might need.
//
// Engine API:
//   setReagentTable(table) — replace the lookup table
//   tryConsumeReagents(world, caster, spellId) — atomic: returns false
//     if any required reagent is missing, otherwise consumes 1 of each.
//   reagentsFor(spellId) — read-back used by tooltip / gump rendering.

import { containerContentUpdate, removeEntity } from '@uo/protocol';
import { containerChildren, containerChildrenRecursive, destroyItem } from '../../world/items.js';

/** @type {Record<number, number[]>} spellId → reagent itemIds */
let SPELL_REAGENTS = {};

export function setReagentTable(table) {
  SPELL_REAGENTS = { ...(table || {}) };
}

export function reagentsFor(spellId) {
  return SPELL_REAGENTS[spellId] ?? null;
}

/**
 * Attempt to consume all reagents required by `spellId` from the
 * caster's backpack. Atomic: scans first, only consumes if every
 * reagent is present in sufficient quantity, including duplicate costs.
 *
 * Returns true if the cast may proceed (reagents consumed or none
 * required). Returns false if any reagent is missing — engine should
 * abort the cast in that case.
 */
export function tryConsumeReagents(world, caster, spellId) {
  const reagents = SPELL_REAGENTS[spellId];
  if (!reagents || reagents.length === 0) return true;
  // ServUO Spell.ConsumeReagents starts at Backpack. The mobile itself
  // also contains equipped items, the drag cursor and the bank box.
  let backpack;
  for (const item of containerChildren(world, caster.serial)) {
    if (item.layer === 21) { backpack = item; break; }
  }
  if (!backpack) return false;
  const required = new Map();
  for (const reagentId of reagents) {
    const id = reagentId | 0;
    required.set(id, (required.get(id) ?? 0) + 1);
  }
  const takes = [];
  for (const it of containerChildrenRecursive(world, backpack.serial)) {
    // Field finds such as pristine mandrake share ordinary reagent art.
    if (it.questItem) continue;
    const id = it.itemId | 0;
    const needed = required.get(id);
    if (!needed) continue;
    const amount = Math.min(needed, (it.amount ?? 1) | 0);
    if (amount <= 0) continue;
    takes.push({ it, amount });
    if (needed === amount) required.delete(id);
    else required.set(id, needed - amount);
    if (!required.size) break;
  }
  if (required.size) return false;
  // Commit precisely the stacks verified above, with no second traversal.
  for (const { it, amount } of takes) {
    const removed = (it.amount ?? 1) === amount;
    if (removed) destroyItem(world, it.serial);
    else {
      it.amount -= amount;
      world.markEntityProperties?.(it, 'item');
    }
    try {
      caster.client?.send?.(removed ? removeEntity(it.serial) : containerContentUpdate(it, it.parent));
    } catch { /* the next container snapshot will reflect the cost */ }
  }
  return true;
}
