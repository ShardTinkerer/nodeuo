import { describe, expect, it } from 'vitest';
import { isHeadCoveredByRobe } from '../src/shared/layers.js';

describe('Outer-torso head coverage', () => {
  it('keeps hair visible in both orientations of the open Gilded Dress', () => {
    expect([0x230D, 0x230E].map(isHeadCoveredByRobe)).toEqual([false, false]);
  });

  it('covers hair and separate helms when the complete suit has its own headpiece', () => {
    expect([0x2042, 0x2043, 0x2050].map(isHeadCoveredByRobe)).toEqual([true, true, true]);
  });

  it('keeps the existing hooded shroud and regular shirt behavior', () => {
    expect(isHeadCoveredByRobe(0x204E)).toBe(true);
    expect(isHeadCoveredByRobe(0x1517)).toBe(false);
  });
});
