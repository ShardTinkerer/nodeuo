// Per-direction equipment draw order — mirrors CUO LayerOrder.UsedLayers
// (LayerOrder.cs:7-64). Same 23 layer ids per row, but the relative
// position of Cloak / Helmet / TwoHanded changes with the facing so
// the cloak hangs correctly behind the body when looking SE/NE/S etc.
//
// Layer enum ids (Layers.cs):
//   OneHanded=1 TwoHanded=2 Shoes=3 Pants=4 Shirt=5 Helmet=6 Gloves=7
//   Ring=8 Talisman=9 Necklace=10 Hair=11 Waist=12 Torso=13 Bracelet=14
//   Face=15 Beard=16 Tunic=17 Earrings=18 Arms=19 Cloak=20 Robe=22
//   Skirt=23 Legs=24
//
// Anim direction is the post-mapping value (0..4) computed by
// `MobileAnimation.setDirection`. We index by anim direction × mirror
// flag → 8 logical "facings" matching CUO.
const L = {
  Shirt: 5, Pants: 4, Shoes: 3, Legs: 24, Torso: 13, Ring: 8, Talisman: 9,
  Bracelet: 14, Face: 15, Arms: 19, Gloves: 7, Skirt: 23, Tunic: 17,
  Robe: 22, Necklace: 10, Hair: 11, Waist: 12, Beard: 16, Earrings: 18,
  OneHanded: 1, Helmet: 6, TwoHanded: 2, Cloak: 20,
};
const LAYER_ORDER_SE = Object.freeze([
  L.Cloak, L.Shirt, L.Pants, L.Shoes, L.Legs, L.Torso, L.Ring, L.Talisman,
  L.Bracelet, L.Face, L.Arms, L.Gloves, L.Skirt, L.Tunic, L.Robe, L.Waist,
  L.Necklace, L.Hair, L.Beard, L.Earrings, L.Helmet, L.OneHanded, L.TwoHanded,
]);
const LAYER_ORDER_DEFAULT = Object.freeze([
  L.Shirt, L.Pants, L.Shoes, L.Legs, L.Torso, L.Ring, L.Talisman, L.Bracelet,
  L.Face, L.Arms, L.Gloves, L.Skirt, L.Tunic, L.Robe, L.Necklace, L.Hair,
  L.Waist, L.Beard, L.Earrings, L.OneHanded, L.Cloak, L.Helmet, L.TwoHanded,
]);
// Indexes 1..4 share the same order in CUO LayerOrder.cs — single shared
// frozen array, no per-direction copies.
const LAYER_ORDER_BY_DIR = [
  LAYER_ORDER_SE,
  LAYER_ORDER_DEFAULT,
  LAYER_ORDER_DEFAULT,
  LAYER_ORDER_DEFAULT,
  LAYER_ORDER_DEFAULT,
];

export function pickLayerOrder(animDir) {
  return LAYER_ORDER_BY_DIR[animDir & 7] ?? LAYER_ORDER_BY_DIR[0];
}
