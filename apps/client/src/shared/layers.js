// UO equipment layer constants. Mirrors CUO `Layer` enum + ServUO
// `Layer` enum (Server/Mobile.cs). 1..29 are the worn / held layers
// the paperdoll iterates; 0 is reserved for "not equipped", and 30+
// are internal markers (Bank, Mount visual, Shop containers, …) that
// neither paperdoll nor the admin editor surface.
//
// Shared equipment definitions. Imported by paperdoll-gump (draw
// order), mobile-renderer (per-direction equip overlay z-sort),
// vendor.js / clothing-presets.js (outfit application), and the
// admin editor's mobile inspector.

export const LAYER_INVALID    = 0;
export const LAYER_ONE_HANDED  = 1;
export const LAYER_TWO_HANDED  = 2;
export const LAYER_SHOES       = 3;
export const LAYER_PANTS       = 4;
export const LAYER_SHIRT       = 5;
export const LAYER_HELM        = 6;
export const LAYER_GLOVES      = 7;
export const LAYER_RING        = 8;
export const LAYER_TALISMAN    = 9;
export const LAYER_NECK        = 10;
export const LAYER_HAIR        = 11;
export const LAYER_WAIST       = 12;
export const LAYER_TORSO       = 13;        // inner chest
export const LAYER_BRACELET    = 14;
export const LAYER_FACE        = 15;        // unused on default human
export const LAYER_BEARD       = 16;
export const LAYER_TUNIC       = 17;        // outer chest
export const LAYER_EARRINGS    = 18;
export const LAYER_ARMS        = 19;
export const LAYER_CLOAK       = 20;
export const LAYER_BACKPACK    = 21;
export const LAYER_ROBE        = 22;
export const LAYER_SKIRT       = 23;
export const LAYER_LEGS        = 24;        // outer legs
export const LAYER_MOUNT       = 25;
export const LAYER_VENDOR_BUY  = 26;
export const LAYER_VENDOR_RESALE = 27;
export const LAYER_VENDOR_SELL = 28;
export const LAYER_BANK        = 29;

/** Native robe graphics whose hood covers the paperdoll's hair and helm. */
export function isHeadCoveredByRobe(robeId) {
  if (robeId === 0x230D || robeId === 0x230E) return false; // Gilded Dress
  if (robeId === 0x2042 || robeId === 0x2043) return true; // Full ceremonial suits
  if (robeId > 0x3173) return robeId === 0x4B9D || robeId === 0x7816;
  if (robeId <= 0x2687) return robeId >= 0x204E;
  return robeId === 0x2FB9 || robeId === 0x3173;
}

/** Inclusive range of layers the paperdoll draws + the player can
 *  actually equip. Excludes the special vendor / bank layers above 25
 *  and Mount (visual only, not a slot the user interacts with). */
export const WORN_LAYERS = Object.freeze([
  LAYER_ONE_HANDED, LAYER_TWO_HANDED, LAYER_SHOES, LAYER_PANTS,
  LAYER_SHIRT, LAYER_HELM, LAYER_GLOVES, LAYER_RING, LAYER_TALISMAN,
  LAYER_NECK, LAYER_HAIR, LAYER_WAIST, LAYER_TORSO, LAYER_BRACELET,
  LAYER_FACE, LAYER_BEARD, LAYER_TUNIC, LAYER_EARRINGS, LAYER_ARMS,
  LAYER_CLOAK, LAYER_ROBE, LAYER_SKIRT, LAYER_LEGS,
]);

/** Equipment plates draw in this order over the body. The cloak's alpha
 *  mask leaves the anatomy visible and later equipment can cover its folds. */
export const PAPERDOLL_DRAW_ORDER = Object.freeze([
  LAYER_CLOAK,        // 20 — behind the other equipment plates
  LAYER_SHIRT,        //  5
  LAYER_PANTS,        //  4
  LAYER_SHOES,        //  3
  LAYER_LEGS,         // 24
  LAYER_ARMS,         // 19
  LAYER_TORSO,        // 13
  LAYER_TUNIC,        // 17
  LAYER_RING,         //  8
  LAYER_BRACELET,     // 14
  LAYER_FACE,         // 15
  LAYER_GLOVES,       //  7
  LAYER_SKIRT,        // 23
  LAYER_ROBE,         // 22
  LAYER_WAIST,        // 12
  LAYER_NECK,         // 10
  LAYER_HAIR,         // 11
  LAYER_BEARD,        // 16
  LAYER_EARRINGS,     // 18
  LAYER_HELM,         //  6
  LAYER_ONE_HANDED,   //  1 — over body, hand
  LAYER_TWO_HANDED,   //  2 — over body, two hands
]);

function movePaperdollLayer(order, layer, anchor, after = false) {
  const index = order.indexOf(layer);
  const destination = order.indexOf(anchor);
  if (index === destination) return;
  order.splice(index, 1);
  order.splice(destination + Number(after && index > destination), 0, layer);
}

/** Back-to-front order keyed on TileData animation IDs, as in ClassicUO's PaperdollOrder. */
export function paperdollLayerOrder(graphic, altTorso) {
  const order = [...PAPERDOLL_DRAW_ORDER, LAYER_TALISMAN];
  const arms = graphic(LAYER_ARMS);
  const torso = graphic(LAYER_TORSO);
  const armsLate = [0x210, 0x3b3, 0x3cf, 0x3dd].includes(arms) || torso === 0x21a;
  const torsoEarly = !armsLate && altTorso && torso >= 0x399 && torso <= 0x39d;
  if (armsLate || torsoEarly) movePaperdollLayer(order, LAYER_ARMS, LAYER_FACE, true);
  if (torsoEarly) movePaperdollLayer(order, LAYER_TORSO, LAYER_CLOAK, true);

  const pants = graphic(LAYER_PANTS);
  const shoes = graphic(LAYER_SHOES);
  if (pants === 0x398 && graphic(LAYER_SHIRT)) movePaperdollLayer(order, LAYER_PANTS, LAYER_SHIRT);
  if ([0x1eb, 0x1fa, 0x200].includes(pants) || (shoes && [0x3e4, 0x513, 0x514].includes(pants))) {
    movePaperdollLayer(order, LAYER_PANTS, LAYER_SHOES);
  }
  const robe = graphic(LAYER_ROBE);
  if (graphic(LAYER_TUNIC) === 0x238) {
    movePaperdollLayer(order, LAYER_TUNIC, LAYER_WAIST, true);
    if ((robe >= 0x4e8 && robe <= 0x4eb) || (robe >= 0x5e2 && robe <= 0x5e5)) {
      movePaperdollLayer(order, LAYER_ROBE, LAYER_NECK);
    }
  }
  if ([0x380, 0x5f3].includes(graphic(LAYER_CLOAK))) movePaperdollLayer(order, LAYER_CLOAK, LAYER_ROBE, true);

  const helm = graphic(LAYER_HELM);
  const neck = graphic(LAYER_NECK);
  if ([0x1a9, 0x201].includes(helm) && [0x1c8, 0x1d7, 0x1d8].includes(neck)) {
    movePaperdollLayer(order, LAYER_NECK, LAYER_HELM, true);
  } else if ((helm === 0x5e9 || helm === 0x5ea) && robe >= 0x5e2 && robe <= 0x5e5) {
    movePaperdollLayer(order, LAYER_ROBE, LAYER_HELM);
  }
  return order;
}
