import { paperdollBodyGump } from '../shared/bodies.js';
import { paperdollLayerOrder, LAYER_ARMS, LAYER_BRACELET, LAYER_CLOAK, LAYER_HELM, LAYER_HAIR,
  LAYER_LEGS, LAYER_NECK, LAYER_PANTS, LAYER_ROBE, LAYER_SHOES, LAYER_SKIRT,
  LAYER_TORSO, LAYER_TUNIC } from '../shared/layers.js';

// The world uses the paperdoll's item-dependent order, except the cloak
// depends on the original UO facing. North and west share animation bank 3
// but paint the cloak on opposite sides of the helmet.
export function worldLayerOrder(direction, body, equipment, statics) {
  const anatomy = paperdollBodyGump(body);
  const altTorso = anatomy === 0x000d || anatomy === 0x000f || anatomy === 0x0299 || anatomy === 0x029a;
  const order = paperdollLayerOrder(layer => statics?.[equipment?.get(layer)?.itemId]?.animId | 0, altTorso);
  order.splice(order.indexOf(LAYER_CLOAK), 1);
  const insert = direction === 0 ? order.length : direction === 3 ? 0 : order.indexOf(LAYER_HELM);
  order.splice(insert, 0, LAYER_CLOAK);
  return order;
}

// Unmirrored, item-independent order for preview and corpse callers.
const front = Object.freeze(worldLayerOrder(3));
const side = Object.freeze(worldLayerOrder(4));
export function pickLayerOrder(animDir) {
  return animDir === 0 ? front : side;
}

export function robeCoversHead(robe, body) {
  if (!robe) return false;
  if ([0x2042, 0x2043, 0x204e, 0x204f, 0x2050, 0x2fb9, 0x3173].includes(robe)
    || (robe >= 0x2683 && robe <= 0x2687)) return true;
  const gargoyle = [0x0299, 0x029a].includes(paperdollBodyGump(body));
  return !gargoyle && ([0x4b9d, 0x7816, 0xb2b7].includes(robe) || (robe >= 0xa0ab && robe <= 0xa0af));
}

/** A robe's raw graphic and an equipment animation ID belong to different banks. */
export function isLayerCovered(mob, layer, statics, available = -1) {
  const get = l => (available & (1 << l)) ? mob?.equipment?.get?.(l) : undefined;
  const graphic = l => get(l)?.itemId | 0;
  const animation = l => statics?.[get(l)?.itemId]?.animId | 0;
  const robe = graphic(LAYER_ROBE);
  const robeAnim = animation(LAYER_ROBE);
  const openRobe = [0x9985, 0x9986, 0xa2ca, 0xa2cb, 0xa412, 0xb1de].includes(robe);
  const fittedRobe = (robeAnim >= 0x4e8 && robeAnim <= 0x4eb) || (robeAnim >= 0x5e2 && robeAnim <= 0x5e5);
  const pantsAnim = animation(LAYER_PANTS);
  const shortPants = [0x1eb, 0x1fa, 0x200].includes(pantsAnim);
  const openSkirt = [0x1c7, 0x1e4].includes(animation(LAYER_SKIRT));
  switch (layer) {
    case LAYER_SHOES: {
      const pants = graphic(LAYER_PANTS);
      if (robeAnim === 0x504 || pantsAnim === 0x513 || pantsAnim === 0x514 || [0x1411, 0xaeb1, 0xaec0].includes(pants)) return true;
      return ![0xaea2, 0xaecf].includes(pants) && Boolean(get(LAYER_LEGS));
    }
    case LAYER_PANTS:
      return Boolean(get(LAYER_LEGS)) || robeAnim === 0x504
        || (shortPants && (Boolean(get(LAYER_SKIRT)) && !openSkirt || Boolean(robe) && robeAnim !== 0x229 && !fittedRobe));
    case LAYER_TUNIC:
      return animation(LAYER_TUNIC) === 0x238 && Boolean(robe) && !openRobe;
    case LAYER_TORSO: {
      const tunic = graphic(LAYER_TUNIC);
      return (Boolean(robe) && !openRobe)
        || (Boolean(tunic) && ![0x1541, 0x1542].includes(tunic) && [0x782a, 0x782b].includes(graphic(LAYER_TORSO)));
    }
    case LAYER_ARMS:
      return Boolean(robe) && !openRobe;
    case LAYER_NECK:
      return Boolean(robe) && !fittedRobe && ![0x5f2, 0x5f5].includes(robeAnim) && animation(LAYER_NECK) === 0x5ec;
    case LAYER_BRACELET:
      return graphic(LAYER_BRACELET) === 0xb1c0 && Boolean(get(LAYER_ARMS));
    case LAYER_HAIR:
    case LAYER_HELM: {
      if (layer === LAYER_HAIR && [0xa42b, 0xa42c].includes(graphic(LAYER_HELM))) return true;
      return robeCoversHead(robe, mob?.body);
    }
    case LAYER_SKIRT:
      return openSkirt && shortPants;
    default:
      return false;
  }
}
