import { LAYER_TWO_HANDED } from '../../shared/layers.js';

// Native shield animation bodies verified against tiledata. Shields and
// weapons can share both the same layer and the same tile flags.
const SHIELD_BODIES = new Set([
  335, 337, 338, 339, 340, 343, 344,
  576, 577, 578, 579, 580, 581, 582, 605, 992, 993,
  1263, 1265, 1529, 1571, 1586, 1601, 1616, 1631,
]);

// The spellbook presentation flag is absent from classic equipment packets.
const SPELLBOOK_ITEMS = new Set([0x0efa, 0x2253, 0x2252, 0x238c, 0x23a0, 0x2d50, 0x2d9d]);

export function hidesPaperdollMainHand(mainHand, offHand, statics) {
  if (!mainHand || !offHand || SPELLBOOK_ITEMS.has(mainHand.itemId | 0)) return false;
  const tile = statics?.[offHand.itemId | 0];
  return !(tile?.layer === LAYER_TWO_HANDED && SHIELD_BODIES.has(tile.animId));
}
