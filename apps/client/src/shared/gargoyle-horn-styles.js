import { BODY_GARGOYLE_FEMALE } from './bodies.js';
import { LAYER_HAIR } from './layers.js';

export const FEMALE_GARGOYLE_HORN_STYLES = [
  { id: 0x0000, label: 'None' },
  { id: 0x4261, label: 'Short horns' },
  { id: 0x4262, label: 'Long horns' },
  { id: 0x4273, label: 'Curved' },
  { id: 0x4274, label: 'Twisted' },
  { id: 0x4275, label: 'Tall' },
  { id: 0x42B0, label: 'Crown' },
  { id: 0x42B1, label: 'Swept crown' },
  { id: 0x42AA, label: 'Frill' },
  { id: 0x42AB, label: 'Tall frill' },
];

export function femaleGargoyleHornGump(body, itemId, layer, animId, tiles) {
  if (body !== BODY_GARGOYLE_FEMALE || (layer !== undefined && layer !== LAYER_HAIR) || !itemId || animId <= 0) return 0;
  if (!FEMALE_GARGOYLE_HORN_STYLES.some(style => style.id === itemId)) return 0;
  const femaleId = animId + 60000;
  return tiles?.[femaleId] ? femaleId : 0;
}
