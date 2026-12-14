import { describe, expect, it } from 'vitest';
import { resolveContainerInterior } from '../src/ui/gumps/container-interior.js';

describe('archival backpack cargo bounds', () => {
  it.each([0x775e, 0x7760, 0x7762])('uses the standard cargo well for open graphic %i', (id) => {
    for (const originals of [false, true]) {
      expect(resolveContainerInterior(id, 230, 204, originals))
        .toEqual(resolveContainerInterior(0x003c, 230, 204, originals));
    }
  });

  it.each([0x775f, 0x7761, 0x7763])('leaves compact graphics %i without a cargo well', (id) => {
    expect(resolveContainerInterior(id, 56, 50, true)).toEqual({ x: 16, y: 16, w: 24, h: 18 });
  });
});

describe('archival estate tray cargo bounds', () => {
  it.each([0x9cdb, 0x9cdd, 0x9cdf, 0x9ce3])('uses the native tray interior for graphic %i', (id) => {
    for (const originals of [false, true]) {
      expect(resolveContainerInterior(id, 601, 373, originals)).toEqual({ x: 50, y: 60, w: 498, h: 248 });
    }
  });

  it('keeps the generic fallback for unregistered neighboring graphics', () => {
    expect(resolveContainerInterior(0x9cdc, 601, 373, true)).toEqual({ x: 16, y: 16, w: 569, h: 341 });
  });
});

describe('archival compact chest cargo bounds', () => {
  it.each([
    [0x266a, 206, 166, { x: 16, y: 51, w: 168, h: 73 }],
    [0x266b, 206, 166, { x: 16, y: 51, w: 168, h: 73 }],
    [0x4d0c, 258, 211, { x: 25, y: 65, w: 195, h: 90 }],
    [0x9cd9, 168, 138, { x: 10, y: 10, w: 150, h: 95 }],
  ])('matches the native chest interior for graphic %i', (id, w, h, bounds) => {
    for (const originals of [false, true]) {
      expect(resolveContainerInterior(id, w, h, originals)).toEqual(bounds);
    }
  });
});

describe('archival tall storage hopper cargo bounds', () => {
  it.each([0x06d3, 0x06d4, 0x06d5, 0x06d6])('uses the narrow opening for graphic %i', (id) => {
    for (const originals of [false, true]) {
      expect(resolveContainerInterior(id, 136, 225, originals)).toEqual({ x: 10, y: 65, w: 115, h: 95 });
    }
  });
});

describe('archival specialty container cargo bounds', () => {
  it.each([
    [0x2a63, 500, 375, { x: 60, y: 33, w: 400, h: 315 }],
    [0x777a, 220, 220, { x: 32, y: 40, w: 152, h: 76 }],
    [0x9ce4, 230, 204, { x: 44, y: 65, w: 142, h: 94 }],
    [0x9ce5, 230, 204, { x: 44, y: 65, w: 142, h: 94 }],
  ])('keeps items within the specialty cargo well for graphic %i', (id, w, h, bounds) => {
    for (const originals of [false, true]) {
      expect(resolveContainerInterior(id, w, h, originals)).toEqual(bounds);
    }
  });
});
