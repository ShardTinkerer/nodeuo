import { describe, expect, it } from 'vitest';
import { isNoDrawStatic } from '../src/shared/tiledata.js';
import { FLAG_NO_DIAGONAL } from '../src/shared/tiledata-flags.js';

describe('world implementation markers', () => {
  it('hides the native flight height marker while keeping unrelated entries visible', () => {
    const tiledata = { statics: {
      0x5690: { name: 'Hover Over', flags: FLAG_NO_DIAGONAL },
      0x5691: { name: 'Iron plate', flags: FLAG_NO_DIAGONAL },
      0x21a3: { name: 'no draw_hover', flags: 0 },
    } };
    expect(isNoDrawStatic(tiledata, 0x5690)).toBe(true);
    expect(isNoDrawStatic(tiledata, 0x5691)).toBe(false);
    expect(isNoDrawStatic(tiledata, 0x21a3)).toBe(true);
    tiledata.statics[0x5690].name = 'Shard plate';
    expect(isNoDrawStatic(tiledata, 0x5690)).toBe(false);
  });
});
