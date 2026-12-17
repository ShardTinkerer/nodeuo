import { containerContentUpdate, removeEntity } from '@uo/protocol';
import { containerChildren, containerChildrenRecursive, createItem, mutateInventory, setItemParent, destroyItem as destroyWorldItem } from '../../world/items.js';

// Bulk order deeds are physical items. Only the backpack counts toward
// crafting and redemption. Equipped bank boxes never count as a backpack.
// BOD shape (`item.bod`):
//   {
//     skill:       number,   // skill id (1..58)
//     itemId:      number,   // target output art id
//     quantity:    number,   // total to craft (10 / 15 / 20)
//     progress:    number,   // count delivered so far (0..quantity)
//     exceptional: boolean,  // requires exceptional quality
//     material:    string,   // 'iron'|'dull copper'|... (regular = 'iron')
//     reward:      string,   // brief reward description
//   }
//
// Two tiny APIs:
//   `makeRandomBOD(skillId)` — fresh deed with skill-appropriate target
//   `recordCraftForBods(world, crafter, recipe, exceptional)` — advance
//                                                                progress on every
//                                                                matching deed
// in the crafter's backpack. Called from the craft pipeline.
//
// The lifecycle script (apps/scripts/src/items/bulk-order-deeds.js)
// drives onUse (show progress) and onPickUp (system-message).

/** @typedef {{skill:number,itemId:number,quantity:number,progress:number,exceptional:boolean,material:string,reward:string}} BulkOrder */

const QUANTITIES = [10, 15, 20];
const MATERIALS  = ['iron', 'dull copper', 'shadow iron', 'copper', 'bronze', 'gold', 'agapite', 'verite', 'valorite'];

function backpack(world, player) {
  for (const item of containerChildren(world,player.serial)) if (item.layer === 21) return item;
  return null;
}

function* deeds(world, player) {
  const pack = backpack(world,player);
  const items = pack ? containerChildrenRecursive(world,pack.serial) : containerChildren(world,player.serial);
  for (const item of items) if (item.bod && !item.layer) yield item;
}

function materialName(name) {
  const key = name ?? 'iron';
  return key === 'dull-copper' ? 'dull copper' : key === 'shadow' ? 'shadow iron' : key;
}

/**
 * Pick a random integer in [0, n).
 */
function ri(n) { return Math.floor(Math.random() * n); }

/**
 * Generate a fresh BOD for `skillId`. Returns null when the skill has
 * no target catalogue (callers should fall back to another skill or
 * skip the offer).
 *
 * @param {number} skillId
 * @param {object|null} [large] Match the first open slot of an active large order.
 * @returns {BulkOrder | null}
 */
export function makeRandomBOD(skillId, large = null) {
  const catalog = _SKILL_TARGETS[skillId];
  if (!catalog?.length) return null;
  const target = large?.skill === skillId && large.large
    ? large.slots.find(s => !s.done) : null;
  const chosen = target ?? catalog[ri(catalog.length)];
  const quantity = QUANTITIES[ri(QUANTITIES.length)];
  const exceptional = target ? large.exceptional : skillId !== 24 && Math.random() < 0.25;
  const material = target ? large.material : randomMaterial(skillId);
  const reward = makeRewardLabel(quantity, exceptional, material);
  return {
    skill: skillId,
    itemId: chosen.itemId,
    quantity,
    progress: 0,
    exceptional,
    material,
    reward,
    label: `${quantity} ${exceptional ? 'exceptional ' : ''}${chosen.label}` +
           (material !== 'iron' ? ` (${material})` : ''),
  };
}

function randomMaterial(skill) {
  return skill === 8 && Math.random() >= 0.6 ? MATERIALS[1 + ri(MATERIALS.length-1)] : 'iron';
}

function makeRewardLabel(quantity, exceptional, material) {
  let pts = quantity;
  if (exceptional) pts *= 2;
  if (material !== 'iron') pts *= 2;
  if (pts >= 60) return 'Gold + recipe scroll';
  if (pts >= 40) return 'Gold pile';
  return 'Small gold reward';
}

/**
 * Update every BOD in `crafter`'s backpack that matches `recipe`'s
 * output. Caller is expected to know whether the craft was exceptional;
 * we honour the BOD's own `exceptional` and `material` constraints.
 *
 * BUGFIX #73 (PHASE DE): the previous implementation ignored
 * `bod.material`, so a deed asking for "20 valorite plate chest"
 * advanced on plain iron crafts. That trivialised every coloured-
 * material BoD and let players farm valorite-tier rewards with bulk
 * iron ingots.
 *
 * @param {*} world
 * @param {*} crafter
 * @param {{outputItemId:number, skillId:number, material?:string}} recipe
 * @param {boolean} exceptional
 * @returns {number}  number of BODs that advanced (0+)
 */
export function recordCraftForBods(world, crafter, recipe, exceptional, material) {
  if (!world?.items || !crafter) return 0;
  const recipeMaterial = materialName(material ?? recipe.material);
  let advanced = 0;
  for (const it of deeds(world, crafter)) {
    const bod = it.bod;
    if (bod.large) continue;
    if (bod.skill !== recipe.skillId) continue;
    if (bod.itemId !== recipe.outputItemId) continue;
    if (bod.exceptional && !exceptional) continue;
    if ((bod.material ?? 'iron') !== recipeMaterial) continue;
    if (bod.progress >= bod.quantity) continue;
    bod.progress += 1;
    world.markEntityProperties?.(it, 'item');
    advanced += 1;
    if (bod.progress >= bod.quantity) {
      crafter.client?.sendSystemMessage?.(
        `Bulk order complete: ${bod.label}. Reward: ${bod.reward}.`,
      );
      tryAdvanceLargeBod(world, crafter, it);
    }
  }
  return advanced;
}

/**
 * PHASE DE — Large BODs.
 *
 * A large BOD bundles 4-6 small BODs of related items (e.g. a "Plate
 * Mail Set" needs Helm + Chest + Legs + Ring Arms small BODs). The
 * large deed lives in the player's pack and tracks `slots[]` — each
 * slot points to a child small-BOD `serial`. When a child completes
 * we mark its slot done; when every slot is done the large BOD itself
 * fills out its reward.
 *
 * Large BOD shape (`item.bod`):
 *   {
 *     large: true,
 *     skill: number,
 *     label: string,
 *     slots: [
 *       { itemId: number, label: string, smallBodSerial: number|null,
 *         done: boolean },
 *       ...
 *     ],
 *     material: string,
 *     exceptional: boolean,
 *     reward: string,
 *   }
 *
 * The large deed is created via `makeLargeBOD(skillId, kind)` where
 * `kind` is one of LARGE_BOD_RECIPES. Players bind their existing
 * small deeds via `bindSmallToLarge(largeBod, smallItem)`.
 */

const LARGE_BOD_RECIPES = {
  // Blacksmithy (8) — plate-mail set
  'plate-set': {
    skill: 8,
    label: 'Plate Mail Set',
    slots: [
      { itemId: 0x140A, label: 'Helmet' },
      { itemId: 0x1415, label: 'Plate Chest' },
      { itemId: 0x1411, label: 'Plate Legs' },
      { itemId: 0x13EE, label: 'Ring Arms' },
    ],
    reward: 'Runic hammer (gold or higher)',
  },
  // Blacksmithy (8) — weapons assortment
  'weapons-set': {
    skill: 8,
    label: 'Weapons Assortment',
    slots: [
      { itemId: 0x0F51, label: 'Dagger' },
      { itemId: 0x0F61, label: 'Longsword' },
      { itemId: 0x143B, label: 'Maul' },
    ],
    reward: 'Power scroll + ingot pile',
  },
  // Tailoring (35) — wardrobe
  'wardrobe': {
    skill: 35,
    label: 'Tailored Wardrobe',
    slots: [
      { itemId: 0x1516, label: 'Skirt' },
      { itemId: 0x1517, label: 'Shirt' },
      { itemId: 0x1F03, label: 'Robe' },
      { itemId: 0x1515, label: 'Cloak' },
    ],
    reward: 'Sewing kit (runic) + cloth bolts',
  },
  // Tailoring (35) — leather set
  'leather-set': {
    skill: 35,
    label: 'Leather Armor Set',
    slots: [
      { itemId: 0x13CC, label: 'Leather Tunic' },
      { itemId: 0x13CB, label: 'Leather Leggings' },
      { itemId: 0x13C6, label: 'Leather Gloves' },
      { itemId: 0x13CD, label: 'Leather Arms' },
    ],
    reward: 'Runic sewing kit (spined+)',
  },
  // Tailoring (35) — studded set
  'studded-set': {
    skill: 35,
    label: 'Studded Armor Set',
    slots: [
      { itemId: 0x13DB, label: 'Studded Tunic' },
      { itemId: 0x13DA, label: 'Studded Leggings' },
      { itemId: 0x13D5, label: 'Studded Gloves' },
      { itemId: 0x13DC, label: 'Studded Arms' },
    ],
    reward: 'Runic sewing kit (horned+)',
  },
  // Blacksmithy (8) — chainmail
  'chainmail-set': {
    skill: 8,
    label: 'Chainmail Set',
    slots: [
      { itemId: 0x13BB, label: 'Chain Coif' },
      { itemId: 0x13BF, label: 'Chain Tunic' },
      { itemId: 0x13BE, label: 'Chain Leggings' },
    ],
    reward: 'Runic hammer (verite+)',
  },
  // Blacksmithy (8) — ringmail
  'ringmail-set': {
    skill: 8,
    label: 'Ringmail Set',
    slots: [
      { itemId: 0x13EC, label: 'Ring Tunic' },
      { itemId: 0x13EE, label: 'Ring Arms' },
    ],
    reward: 'Runic hammer (agapite+)',
  },
  // Bowcraft/Fletching (9) — bowyer
  'bow-set': {
    skill: 9,
    label: 'Bowyer Set',
    slots: [
      { itemId: 0x13B2, label: 'Bow' },
      { itemId: 0x0F50, label: 'Crossbow' },
      { itemId: 0x13FD, label: 'Heavy Crossbow' },
    ],
    reward: 'Runic fletcher (oak+)',
  },
  // Inscription (24) — magery scroll set
  'scroll-set': {
    skill: 24,
    label: 'Scroll Set',
    slots: [
      { itemId: 0x1F31, label: 'Magic Arrow Scroll' },
      { itemId: 0x1F30, label: 'Heal Scroll' },
      { itemId: 0x1F4A, label: 'Lightning Scroll' },
      { itemId: 0x1F56, label: 'Energy Bolt Scroll' },
    ],
    reward: 'Power scroll (10%) + 1000gp',
  },
};

// =====================================================================
//  BOD reward catalog — concrete itemIds the world.createItem path can
//  spawn when a small or large BOD is turned in. ServUO has full reward
//  tables in `BulkRewardCalculator.cs`; we ship a focused subset that
//  covers each skill family. Reward is rolled by tier.
// =====================================================================

const BOD_REWARD_CATALOG = {
  // Blacksmithy (skill 8)
  8: {
    common:  [{ itemId: 0x1BF2, name: 'iron ingots', amount: 50 }],
    uncommon:[{ itemId: 0x14F0, name: 'crafted runic blueprint' }],
    rare:    [{ itemId: 0x13E3, name: 'gold runic hammer', material: 'gold' }],
    legendary:[{ itemId: 0x13E3, name: 'valorite runic hammer', material: 'valorite' }],
    powerScrollSkill: 8,
  },
  // Tailoring (skill 35)
  35: {
    common:  [{ itemId: 0x1766, name: 'cloth bolts', amount: 20 }],
    uncommon:[{ itemId: 0x14F0, name: 'sewing kit' }],
    rare:    [{ itemId: 0x13E4, name: 'horned runic sewing kit', material: 'horned' }],
    legendary:[{ itemId: 0x13E4, name: 'barbed runic sewing kit', material: 'barbed' }],
    powerScrollSkill: 35,
  },
  // Bowcraft/Fletching (skill 9)
  9: {
    common:  [{ itemId: 0x1BD7, name: 'boards', amount: 30 }],
    uncommon:[{ itemId: 0x102C, name: 'carpentry tools' }],
    rare:    [{ itemId: 0x13E1, name: 'oak runic fletcher', material: 'oak' }],
    legendary:[{ itemId: 0x13E1, name: 'frostwood runic fletcher', material: 'frostwood' }],
    powerScrollSkill: 9,
  },
  // Inscription (skill 24)
  24: {
    common:  [{ itemId: 0x0E34, name: 'blank scrolls', amount: 30 }],
    uncommon:[{ itemId: 0x14F0, name: 'rune deed' }],
    rare:    [{ itemId: 0x14F0, name: 'recipe scroll' }],
    legendary:[{ itemId: 0x1F4C, name: 'major recipe scroll' }],
    powerScrollSkill: 24,
  },
};

/**
 * Roll a reward bundle from the catalog. Tier is decided by quantity +
 * exceptional + material. Returns an array of `{itemId, amount?, name?}`
 * entries the caller spawns into the player's pack.
 */
export function rollBodReward(bod) {
  const cat = BOD_REWARD_CATALOG[bod.skill];
  if (!cat) return [{ itemId: 0x0EED, name: 'gold', amount: 100 }];
  let tier = 'common';
  if (bod.exceptional && bod.material !== 'iron') tier = 'rare';
  else if (bod.exceptional || bod.material !== 'iron') tier = 'uncommon';
  if (bod.large && bod.exceptional && (bod.material === 'valorite' || bod.material === 'barbed')) tier = 'legendary';
  return cat[tier] ?? cat.common ?? [];
}

export const _BOD_REWARD_CATALOG = BOD_REWARD_CATALOG;

/**
 * Build a Large BOD payload for the given recipe key. Returns null if
 * the recipe is unknown.
 *
 * @param {keyof typeof LARGE_BOD_RECIPES} recipeKey
 * @returns {object|null}
 */
export function makeLargeBOD(recipeKey) {
  const recipe = LARGE_BOD_RECIPES[recipeKey];
  if (!recipe) return null;
  const exceptional = recipe.skill !== 24 && Math.random() < 0.25;
  const material = randomMaterial(recipe.skill);
  return {
    large: true,
    skill: recipe.skill,
    label: `${recipe.label}${exceptional ? ' (Exceptional)' : ''}`,
    slots: recipe.slots.map((s) => ({
      itemId: s.itemId, label: s.label,
      smallBodSerial: null, done: false,
    })),
    material,
    exceptional,
    reward: recipe.reward,
  };
}

/**
 * Attach a small BOD to a slot in a large BOD. Both must have matching
 * skill / item / material / exceptional; the small BOD must already be
 * complete (otherwise the player could front-load progress).
 *
 * @param {object} largeBod    large BOD's payload
 * @param {object} smallItem   the small BOD item (with `.bod`)
 * @returns {{ok:true}|{ok:false, reason:string}}
 */
export function bindSmallToLarge(largeBod, smallItem) {
  const small = smallItem?.bod;
  if (!largeBod?.large) return { ok: false, reason: 'not-large' };
  if (!small || small.large || small.boundTo || !small.quantity) return { ok:false, reason:'unavailable-small' };
  if (small.skill !== largeBod.skill) return { ok: false, reason: 'skill-mismatch' };
  if (small.progress < small.quantity) return { ok: false, reason: 'small-incomplete' };
  if ((small.material ?? 'iron') !== largeBod.material) return { ok: false, reason: 'material-mismatch' };
  if (Boolean(small.exceptional) !== Boolean(largeBod.exceptional)) {
    return { ok: false, reason: 'exceptional-mismatch' };
  }
  const slot = largeBod.slots.find((s) => !s.done && s.itemId === small.itemId);
  if (!slot) return { ok: false, reason: 'no-matching-slot' };
  slot.smallBodSerial = smallItem.serial;
  slot.done = true;
  return { ok: true };
}

/**
 * Whether every slot of a large BOD is filled.
 * @param {object} largeBod
 */
export function isLargeBodComplete(largeBod) {
  return Boolean(largeBod?.large) && largeBod.slots.every((s) => s.done);
}

/**
 * Internal: the small BOD just completed. If the crafter is also
 * holding a matching large BOD with an empty slot, auto-bind. We do
 * this on completion (rather than each craft) so the small deed has
 * an opportunity to match across all the large BODs in the pack.
 */
function tryAdvanceLargeBod(world, crafter, smallItem) {
  for (const candidate of deeds(world, crafter)) {
    const lb = candidate.bod;
    if (!lb?.large) continue;
    const r = bindSmallToLarge(lb, smallItem);
    if (r.ok) {
      smallItem.bod.boundTo = candidate.serial;
      world.markEntityProperties?.(candidate, 'item');
      world.markEntityProperties?.(smallItem, 'item');
      crafter.client?.sendSystemMessage?.(`Bound to large bulk order: ${lb.label}.`);
      if (isLargeBodComplete(lb)) {
        crafter.client?.sendSystemMessage?.(
          `Large bulk order complete: ${lb.label}. Reward: ${lb.reward}.`,
        );
      }
      return;
    }
  }
}

export const _LARGE_BOD_RECIPES = LARGE_BOD_RECIPES;

/**
 * Format a BOD as multi-line status text. Used by the lifecycle
 * `onUse` handler when the player double-clicks the deed.
 *
 * @param {BulkOrder} bod
 */
export function formatBod(bod) {
  return [
    `Bulk Order Deed: ${bod.label}`,
    `  Skill: ${bod.skill}`,
    `  Material: ${bod.material}`,
    bod.exceptional ? '  Exceptional required' : '  Regular quality',
    `  Progress: ${bod.progress}/${bod.quantity}`,
    `  Reward: ${bod.reward}`,
  ].join('\n');
}

export const _SKILL_TARGETS = {};
for (const recipe of Object.values(LARGE_BOD_RECIPES)) {
  (_SKILL_TARGETS[recipe.skill] ??= []).push(...recipe.slots);
}
export const _QUANTITIES = QUANTITIES;

// ---------- BulkOrderBook -------------------------------------------------
//
// ServUO `Items/BulkOrders/BulkOrderBook.cs`. A container item with up
// to 500 slots, each slot either a small or large BOD record. Players
// drop their deeds into the book to free up backpack space and so the
// vendor turn-in code can iterate the lot in one go.
//
// We model the book as a regular container item (gumpId set) plus a
// `bookSlots` capability cap. `addBodToBook(book, deedItem)` moves the
// deed inside (parent reassignment); `removeBodFromBook` is the inverse.
//
// The book's contents are indexable / sortable via `listBookEntries(book)`
// returning a flat array sorted by skill → quantity → material.

const BOOK_CAPACITY = 500;

/**
 * Drop a deed item into a BOD book. Validates capacity + that the item
 * is actually a deed.
 *
 * @returns {{ok:true}|{ok:false, reason:string}}
 */
export function addBodToBook(world, book, deedItem) {
  if (!book || !book.bodBook) return { ok: false, reason: 'not-a-book' };
  if (!deedItem?.bod) return { ok: false, reason: 'not-a-bod' };
  const count = countBookEntries(world, book);
  if (count >= BOOK_CAPACITY) return { ok: false, reason: 'book-full' };
  setItemParent(world, deedItem, book.serial);
  return { ok: true };
}

export function removeBodFromBook(world, book, deedSerial, dropTo) {
  if (!book?.bodBook) return { ok: false, reason: 'not-a-book' };
  const deed = world.items.get(deedSerial);
  if (!deed || deed.parent !== book.serial) return { ok: false, reason: 'not-in-book' };
  if (dropTo) {
    setItemParent(world, deed, dropTo.parent ?? null);
    deed.x = dropTo.x; deed.y = dropTo.y; deed.z = dropTo.z;
    if (dropTo.map != null) deed.map = dropTo.map;
  }
  return { ok: true, deed };
}

export function countBookEntries(world, book) {
  if (!world?.items) return 0;
  let n = 0;
  for (const it of containerChildren(world,book.serial)) if (it.bod) n++;
  return n;
}

export function listBookEntries(world, book) {
  if (!world?.items) return [];
  const out = [];
  for (const it of containerChildren(world,book.serial)) {
    if (!it.bod) continue;
    out.push(it);
  }
  out.sort((a, b) => {
    const ab = a.bod, bb = b.bod;
    if (ab.skill !== bb.skill) return ab.skill - bb.skill;
    if ((ab.quantity ?? 0) !== (bb.quantity ?? 0)) {
      return (bb.quantity ?? 0) - (ab.quantity ?? 0);
    }
    return String(ab.material ?? '').localeCompare(String(bb.material ?? ''));
  });
  return out;
}

export const BOD_BOOK_CAPACITY = BOOK_CAPACITY;

// All claim paths settle a live deed exactly once, including its bound
// children. A held drag is temporarily parented to the player by 0x07.
const vendorSkills = { smith:8, blacksmith:8, tailor:35, bowyer:9, fletcher:9, scribe:24 };
/** Return the craft skill supported by a town vendor. */
export function bodVendorSkill(vendor) {
  for (const key of [vendor?.vendorKind, vendor?.kind]) {
    if (Object.hasOwn(vendorSkills,key)) return vendorSkills[key];
  }
  return null;
}

function complete(bod) {
  return bod?.large
    ? bod.slots?.length > 0 && isLargeBodComplete(bod)
    : bod?.quantity > 0 && bod.progress >= bod.quantity;
}

/** A completed deed bound to a larger order cannot be redeemed separately. */
export function canClaimBod(item) {
  return complete(item?.bod) && !item.bod.boundTo;
}

const settling = new WeakSet();
function settleBod(world, player, deed, vendor, rewards, deps) {
  if (!player || !deed || world.items.get(deed.serial) !== deed || settling.has(deed)) return null;
  if (!canClaimBod(deed) || !rewards.length) return null;
  const pack = backpack(world, player);
  if (!pack) return null;
  const carried = new Set(deeds(world, player));
  const held = deps.held === deed && player.client?.heldItem === deed && deed.parent === player.serial;
  if (!carried.has(deed) && !held) return null;
  const bod = deed.bod;
  const consumed = new Set([deed]);
  for (const slot of bod.large ? bod.slots : []) {
    const child = world.items.get(slot.smallBodSerial);
    const small = child?.bod;
    if (
      !carried.has(child) ||
      consumed.has(child) ||
      !complete(small) ||
      small.large ||
      small.itemId !== slot.itemId ||
      small.skill !== bod.skill ||
      (small.boundTo && small.boundTo !== deed.serial) ||
      small.material !== bod.material ||
      !!small.exceptional !== !!bod.exceptional
    )
      return null;
    consumed.add(child);
  }
  // Old saves only pointed from the parent to the child.
  if (!bod.large)
    for (const other of carried) {
      if (other.bod.large && other.bod.slots.some((s) => s.smallBodSerial === deed.serial)) return null;
    }
  const slots = [...containerChildren(world, pack.serial)].length;
  const released = [...consumed].filter((it) => it.parent === pack.serial).length;
  if (slots - released + rewards.length > (pack.capacity ?? 125)) return null;
  for (const it of consumed) if (settling.has(it)) return null;
  for (const it of consumed) settling.add(it);
  try {
    const made = [];
    const ok = mutateInventory(world, () => {
      try {
        for (const row of rewards) {
          const item = (deps.createItem ?? createItem)(world, {
            ...row,
            amount: row.amount ?? 1,
            parent: pack.serial,
            gridX: 35 + made.length * 22,
            gridY: 45,
            map: player.map,
          });
          if (!item) throw new Error('reward unavailable');
          made.push(item);
        }
      } catch {
        for (const item of made) destroyWorldItem(world, item.serial);
        return false;
      }
      for (const it of consumed) destroyWorldItem(world, it.serial);
      return true;
    });
    if (!ok) return null;
    const gold = made.reduce((n, i) => n + (i.itemId === 0xeed ? i.amount : 0), 0);
    (world.events ?? deps.events)?.emit?.('bod:turnedIn', { player, bod, deed, vendor, gold });
    for (const item of consumed) player.client?.send?.(removeEntity(item.serial));
    for (const item of made) player.client?.send?.(containerContentUpdate(item, pack.serial));
    player.client?.sendSystemMessage?.(
      `Bulk order accepted. ${made.map((i) => `${i.amount}× ${i.name}`).join(', ')}.`,
    );
    return { ok: true, gold, item: made[0] };
  } finally {
    for (const it of consumed) settling.delete(it);
  }
}

/** Exchange one completed order for its vendor payout. */
export function tryTurnInBod(world, vendor, player, deedItem, deps = {}) {
  const bod = deedItem?.bod;
  if (!bod) return { ok: false, reason: 'not-a-bod' };
  const trader = vendor?.kind === 'bod-rewarder';
  if (
    !vendor ||
    world.mobiles.get(vendor.serial) !== vendor ||
    vendor === player ||
    vendor.isPlayer ||
    vendor.map !== player.map ||
    Math.max(Math.abs(vendor.x - player.x), Math.abs(vendor.y - player.y)) > (deps.held ? 2 : 4)
  )
    return { ok: false, reason: 'too-far' };
  const accepts = Array.isArray(vendor.bodAcceptsSkill)
    ? vendor.bodAcceptsSkill.includes(bod.skill)
    : trader || bodVendorSkill(vendor) === bod.skill;
  if (!accepts) return { ok: false, reason: 'wrong-skill' };
  if (!canClaimBod(deedItem)) return { ok: false, reason: 'incomplete-or-bound' };
  const multiplier = Math.max(1, MATERIALS.indexOf(bod.material) + 1) * (bod.exceptional ? 2 : 1);
  const gold = deps.offer?.gold ?? (bod.large ? bod.slots.length * 5 : bod.quantity) * 25 * multiplier;
  const rewards = [{ itemId: 0xeed, amount: gold, name: 'gold', stackable: true }];
  if (deps.offer?.special) rewards.push(deps.offer.special);
  return settleBod(world, player, deedItem, vendor, rewards, deps) ?? { ok: false, reason: 'check-backpack' };
}

// ---- Reward selection -----------------------------------------------------
//
// ServUO BulkOrderInfo splits the reward pool into 5 buckets based on
// `points`. Bucket selection happens at turn-in time; the player picks
// one option from the bucket via a gump (we surface via system message
// + `[bod-reward <slot>` follow-up command for now, until the gump
// asset is shipped).

/**
 * Score one BOD's reward bucket. Returns 0..4 (low → high).
 * 0  small (< 30 pts)     — small gold pile
 * 1  medium (30..49)      — sturdy ingots / cloth bundle
 * 2  good (50..79)        — runic tool (basic)
 * 3  great (80..119)      — recipe scroll / coloured tool
 * 4  amazing (120+)       — top-tier runic + bonus
 */
export function bodRewardTier(bod) {
  let pts = bod.quantity | 0;
  if (bod.exceptional) pts *= 2;
  const matIdx = Math.max(0, MATERIALS.indexOf(bod.material ?? 'iron'));
  pts += matIdx * 8;
  if (bod.large) pts *= 1.5;
  if (pts >= 120) return 4;
  if (pts >= 80) return 3;
  if (pts >= 50) return 2;
  if (pts >= 30) return 1;
  return 0;
}

/**
 * Per-tier reward catalogues. Each entry: itemId / hue / amount / name.
 * Selected randomly when the player claims (the gump would let them
 * pick; we randomize as a compromise until the UI lands).
 */
const REWARD_POOLS = [
  // Tier 0 — small gold pile (always 100..200 gp).
  [{ itemId: 0x0eed, hue: 0, amountRange: [100, 200], name: 'gold' }],
  // Tier 1 — ingots / cloth bundle.
  [
    { itemId: 0x1bef, hue: 0, amountRange: [10, 20], name: 'iron ingot' },
    { itemId: 0x1766, hue: 0, amountRange: [5, 10], name: 'bolt of cloth' },
    { itemId: 0x0eed, hue: 0, amountRange: [400, 800], name: 'gold' },
  ],
  // Tier 2 — runic tool (basic dull-copper / spined leather).
  [
    { itemId: 0x13e3, hue: 0x973, name: 'dull copper runic hammer', amount: 1, charges: 30 },
    { itemId: 0x13e4, hue: 0x21e, name: 'spined leather runic sewing kit', amount: 1, charges: 30 },
    { itemId: 0x0eed, hue: 0, amountRange: [1500, 3000], name: 'gold' },
  ],
  // Tier 3 — recipe scroll / coloured runic tool.
  [
    { itemId: 0x13e3, hue: 0x966, name: 'shadow iron runic hammer', amount: 1, charges: 25 },
    { itemId: 0x14f0, hue: 0x47e, name: 'recipe scroll', amount: 1 },
    { itemId: 0x0eed, hue: 0, amountRange: [5000, 8000], name: 'gold' },
  ],
  // Tier 4 — top-tier (valorite-class).
  [
    { itemId: 0x13e3, hue: 0x8ab, name: 'valorite runic hammer', amount: 1, charges: 20 },
    { itemId: 0x14f0, hue: 0x97b, name: 'rare crafting recipe', amount: 1 },
    { itemId: 0x0eed, hue: 0, amountRange: [15000, 25000], name: 'gold' },
  ],
];

/**
 * Materialize a reward in `player`'s pack and destroy the deed.
 * Returns the item created (or null if no items module available).
 */
export function claimBodReward(world, player, deedItem, deps = {}) {
  if (!deedItem?.bod) return null;
  const bod = deedItem.bod;
  if (!bod.large && (bod.progress ?? 0) < (bod.quantity ?? 0)) return null;
  if (bod.large && !isLargeBodComplete(bod)) return null;
  const tier = bodRewardTier(bod);
  const pool = REWARD_POOLS[tier] ?? REWARD_POOLS[0];
  const pick = pool[Math.floor(Math.random() * pool.length)];
  const amount = pick.amountRange
    ? pick.amountRange[0] + Math.floor(Math.random() * (pick.amountRange[1] - pick.amountRange[0] + 1))
    : (pick.amount ?? 1);
  const gift = deps.choice == null ? { ...pick, amount } : rollBodReward(bod)[deps.choice];
  if (!gift) return null;
  const reward = settleBod(world, player, deedItem, null, [gift], deps)?.item;
  if (reward && gift.charges) reward.charges = gift.charges;
  return reward ?? null;
}
