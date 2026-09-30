import { describe, expect, it } from 'vitest';
import { armedMobileForDoubleClick } from '../src/scenes/double-click-target.js';

describe('NPC double click target', () => {
  const mobiles = new Map([[123, {}], [456, {}]]);

  it('keeps the first mobile despite a changing animated hit area', () => {
    expect(armedMobileForDoubleClick(123, { x: 100, y: 100 }, 106, 102, 500, 200, mobiles)).toBe(123);
  });

  it('rejects distant, expired and removed targets', () => {
    expect(armedMobileForDoubleClick(123, { x: 100, y: 100 }, 120, 100, 500, 200, mobiles)).toBe(0);
    expect(armedMobileForDoubleClick(123, { x: 100, y: 100 }, 100, 100, 500, 500, mobiles)).toBe(0);
    expect(armedMobileForDoubleClick(999, { x: 100, y: 100 }, 100, 100, 500, 200, mobiles)).toBe(0);
  });
});
