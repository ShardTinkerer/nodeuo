import { describe, expect, it } from 'vitest';
import { BODY_GARGOYLE_FEMALE, BODY_GARGOYLE_MALE } from '../src/shared/bodies.js';
import { LAYER_BEARD, LAYER_HAIR, LAYER_SHIRT } from '../src/shared/layers.js';
import { FEMALE_GARGOYLE_HORN_STYLES, femaleGargoyleHornGump } from '../src/shared/gargoyle-horn-styles.js';

const publishedHorns = [
  [0x4261, 769], [0x4262, 541], [0x4273, 795], [0x4274, 707], [0x4275, 708],
];
const tiles = Object.fromEntries([...publishedHorns.map(([, animId]) => animId), 434, 647]
  .map(animId => [animId + 60000, {}]));

describe('female Gargoyle horn paperdoll fallback', () => {
  it('finds the exact female-only plates for native horn choices', () => {
    for (const [itemId, animId] of publishedHorns) {
      expect(FEMALE_GARGOYLE_HORN_STYLES.some(style => style.id === itemId)).toBe(true);
      expect(femaleGargoyleHornGump(BODY_GARGOYLE_FEMALE, itemId, LAYER_HAIR, animId, tiles)).toBe(animId + 60000);
    }
    expect(femaleGargoyleHornGump(BODY_GARGOYLE_FEMALE, 0x4261, undefined, 769, tiles)).toBe(60769);
  });

  it('keeps non-horn and non-hair equipment on the normal lookup', () => {
    expect(femaleGargoyleHornGump(BODY_GARGOYLE_MALE, 0x4261, LAYER_HAIR, 769, tiles)).toBe(0);
    expect(femaleGargoyleHornGump(BODY_GARGOYLE_FEMALE, 0x1517, LAYER_SHIRT, 434, tiles)).toBe(0);
    expect(femaleGargoyleHornGump(BODY_GARGOYLE_FEMALE, 0x42B0, LAYER_BEARD, 647, tiles)).toBe(0);
    expect(femaleGargoyleHornGump(BODY_GARGOYLE_FEMALE, 0x4261, LAYER_HAIR, 769, {})).toBe(0);
  });
});
