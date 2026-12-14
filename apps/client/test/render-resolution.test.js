import { describe, expect, it } from 'vitest';
import { clientRenderResolution } from '../src/shared/runtime-governor.js';

const display = { originals: true, scale: 1, dpr: 2, width: 1460, height: 840, tier: 'balanced' };

describe('Originals backbuffer density', () => {
  it('uses an integral backbuffer density to keep the tile grid aligned', () => {
    expect(clientRenderResolution(display)).toBe(2);
    expect(clientRenderResolution({ ...display, dpr: 1.25 })).toBe(1);
    expect(clientRenderResolution({ ...display, dpr: 1.5 })).toBe(1);
    expect(clientRenderResolution({ ...display, dpr: 3 })).toBe(2);
  });

  it('budgets the full canvas and leaves low-tier devices at 1×', () => {
    expect(clientRenderResolution({ ...display, width: 2560, height: 918 })).toBe(1);
    expect(clientRenderResolution({ ...display, tier: 'low' })).toBe(1);
  });

  it('keeps the existing absolute scale for Classic and under sustained render pressure', () => {
    expect(clientRenderResolution({ ...display, originals: false })).toBe(1);
    expect(clientRenderResolution({ ...display, scale: 0.8 })).toBe(0.8);
  });
});
