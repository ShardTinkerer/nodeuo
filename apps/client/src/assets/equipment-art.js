import { BODY_ELF_FEMALE, BODY_GARGOYLE_FEMALE, BODY_HUMAN_FEMALE,
  livingPaperdollBody, paperdollBodyGump } from '../shared/bodies.js';
import { LAYER_BACKPACK } from '../shared/layers.js';
import { resolvedMobileBody } from './mobile-atlas.js';

const originalsAnimationConversions = {
  [BODY_HUMAN_FEMALE]: new Set([1249]),
  [BODY_ELF_FEMALE]: new Set([1249]),
  [BODY_GARGOYLE_FEMALE]: new Set([1049, 1051, 1058, 1251]),
};

// Both ground facings of Fur Boots use animation 482, but their paperdoll
// plates are installed in the same bank as the regular Boots.
const legacyPaperdollBanks = { 0x2307: 477, 0x2308: 477 };

const gargishFemaleDollItems = new Set([
  0x41d8,0x41d9,0x42de,0x42df,0x457e,0x457f,0x4b9f,0x4ba0,
  0x450d,0x450e,0x45b1,0x45b3,0x46aa,0x46ab,0x50d8,0x50d9,0xa1c0,0xa1c1,0xa1c2,0xa1c3,
  0xaea8,0xaea9,0xaeaa,0xaeab,0xb2b8,0xb2ba,
  0x48b0,0x48b1,0x48b2,0x48b3,0x48b4,0x48b5,0x48b6,0x48b7,0x48b8,0x48b9,
  0x48bc,0x48bd,0x48be,0x48bf,0x48c0,0x48c1,0x48c2,0x48c3,0x48c4,0x48c5,
  0x48c8,0x48c9,0x48cc,0x48cd,0x48ce,0x48cf,0x48d0,0x48d1,0x0901,0x406c,
  0x0902,0x0903,0x0904,0x0905,0x0906,0x0907,0x0908,0x090a,0x090c,
  0x406a,0x406b,0x406d,0x406e,0x406f,0x4070,0x4073,0x4075,0x4076,
  0x08fd,0x08fe,0x08ff,0x0900,0x090b,0x4067,0x4068,0x4071,0x4072,0x4074,
  0x48ae,0x48af,0x48ba,0x48bb,0x48c6,0x48c7,0x48ca,0x48cb,
]);

export function resolveEquipmentConversion(atlas, tiledata, graphicsVersion, bodyType, itemId) {
  const renderBody = resolvedMobileBody(atlas, bodyType | 0);
  const conversions = atlas?.equipConv;
  const direct = conversions?.[renderBody]?.[itemId] ?? conversions?.[bodyType]?.[itemId];
  if (direct) return direct;
  const animation = tiledata?.statics?.[itemId]?.animId;
  // The separately authored female layers follow their native animation IDs.
  if (graphicsVersion === 'originals' && originalsAnimationConversions[renderBody]?.has(animation)) {
    return conversions?.[renderBody]?.[animation];
  }
  return undefined;
}

export function equipmentAnimationBody(tiledata, itemId, conversion) {
  if (conversion) return conversion.animBody;
  const animId = tiledata?.statics?.[itemId]?.animId | 0;
  return animId > 0 ? animId : itemId;
}

export function equipmentPaperdollGump(assets, body, itemOrId) {
  const equipment = itemOrId && typeof itemOrId === 'object' ? itemOrId : null;
  const itemId = equipment ? equipment.itemId | 0 : itemOrId | 0;
  const paperdollBody = paperdollBodyGump(body);
  const gargishFemale = paperdollBody === 0x0299 && assets.graphicsVersion === 'originals' && gargishFemaleDollItems.has(itemId);
  const isFemale = paperdollBody === 0x000D || paperdollBody === 0x000F || gargishFemale;
  // A definition can supply its own gump independently of its ground art.
  const explicit = Number(isFemale
    ? (equipment?.paperdollFemaleGumpId ?? equipment?.paperdollGumpId ?? equipment?.paperdollMaleGumpId)
    : (equipment?.paperdollMaleGumpId ?? equipment?.paperdollGumpId ?? equipment?.paperdollFemaleGumpId));
  if (Number.isInteger(explicit) && explicit > 0) return explicit;
  const tile = assets.tiledata?.statics?.[itemId];
  const tiles = assets.gumpAtlas?.tiles;
  const hasPlate = id => Boolean(tiles?.[id] || assets._assetOverrides?.gump?.has(id));
  let animation = tile?.animId | 0;
  if ((equipment?.layer ?? tile?.layer) === LAYER_BACKPACK && animation > 0) {
    return hasPlate(animation + 50000) ? animation + 50000 : 0;
  }
  if (animation === 0x03ca && (body === 0x02b6 || body === 0x02b7)) animation = 0x0223;
  const atlas = assets.mobilesAtlas;
  const convertedBody = resolvedMobileBody(atlas, livingPaperdollBody(body));
  const conversion = atlas?.equipConv?.[convertedBody]?.[animation]
    ?? atlas?.equipConv?.[body]?.[animation] ?? assets.equipmentConversion(body, itemId);
  let animId = conversion?.gump | 0;
  // Equipconv may store the base ID or a complete gump ID in either bank.
  if (animId > 50000) animId -= animId >= 60000 ? 60000 : 50000;
  if (animId <= 0) animId = animation;
  const legacyBank = legacyPaperdollBanks[itemId];
  if (legacyBank && !hasPlate(animId + 50000) && !hasPlate(animId + 60000)) animId = legacyBank;
  if (animId > 0) {
    const femaleId = animId + 60000;
    const maleId = animId + 50000;
    if (isFemale && hasPlate(femaleId)) return femaleId;
    if (hasPlate(maleId)) return maleId;
    return hasPlate(femaleId) ? femaleId : 0;
  }
  const legacyId = itemId + 50000;
  return hasPlate(legacyId) ? legacyId : 0;
}
