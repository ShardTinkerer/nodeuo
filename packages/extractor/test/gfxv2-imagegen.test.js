import { describe, expect, it } from 'vitest';
import sharp from '../safe-sharp.js';
import { normalizeImagegenAsset } from '../gfxv2-imagegen-library.mjs';

describe('Imagegen library import', () => {
  it('preserves logical placement, original holes and dyeable neutral pixels', async () => {
    const rgba = Buffer.alloc(4 * 4 * 4);
    for (const pixel of [5, 6, 9]) rgba.set([100, 100, 100, 255], pixel * 4);
    const original = await sharp(rgba, { raw: { width: 4, height: 4, channels: 4 } }).png().toBuffer();
    const generated = await sharp({ create: { width: 80, height: 80, channels: 4,
      background: { r: 180, g: 90, b: 30, alpha: 1 } } }).png().toBuffer();
    const result = await normalizeImagegenAsset(original, generated, { kind: 'gump' });
    const image = await sharp(result.buffer).raw().toBuffer({ resolveWithObject: true });
    expect(image.info).toMatchObject({ width: 16, height: 16, channels: 4 });
    expect(result.quality.originalOpaqueCoverage).toBe(1);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const p = (y * 16 + x) * 4, sourcePixel = Math.floor(y / 4) * 4 + Math.floor(x / 4);
      if ([5, 6, 9].includes(sourcePixel)) {
        expect(image.data[p]).toBe(image.data[p + 1]);
        expect(image.data[p]).toBe(image.data[p + 2]);
        expect(image.data[p + 3]).toBe(255);
      } else expect([...image.data.subarray(p, p + 4)]).toEqual([0, 0, 0, 0]);
    }
  });
  it('rejects a generated animation that loses the source silhouette', async () => {
    const original = await sharp({ create: { width: 8, height: 8, channels: 4,
      background: { r: 100, g: 100, b: 100, alpha: 1 } } }).png().toBuffer();
    const rgba = Buffer.alloc(32 * 32 * 4);
    for (let x = 0; x < 32; x++) rgba.set([100, 100, 100, 255], (x * 32 + x) * 4);
    const generated = await sharp(rgba, { raw: { width: 32, height: 32, channels: 4 } }).png().toBuffer();
    await expect(normalizeImagegenAsset(original, generated, { kind: 'mobiles' })).rejects.toThrow(/coverage/);
  });
  it.each([3, 4])('rejects an opaque %i-channel animation backdrop before the source mask can conceal it', async channels => {
    const sourcePixels = Buffer.alloc(4 * 4 * 4);
    for (const p of [5, 6, 9, 10]) sourcePixels.set([120, 120, 120, 255], p * 4);
    const original = await sharp(sourcePixels, { raw: { width: 4, height: 4, channels: 4 } }).png().toBuffer();
    const backdrop = await sharp({ create: { width: 64, height: 64, channels,
      background: { r: 100, g: 100, b: 100, alpha: 1 } } }).png().toBuffer();
    await expect(normalizeImagegenAsset(original, backdrop, { kind: 'mobiles' }))
      .rejects.toThrow(/opaque backdrop/);
  });
  it('fits minor smooth contour recession within one source pixel without lowering animation validation', async () => {
    const original = await sharp({ create: { width: 32, height: 48, channels: 4,
      background: { r: 140, g: 100, b: 60, alpha: 1 } } }).png().toBuffer();
    const rgba = Buffer.alloc(128*192*4);
    for (let y=0; y<192; y++) for (let x=0; x<128; x++)
      if ((x>=8 && x<120) || y<12 || y>=180) rgba.set([170,120,70,255],(y*128+x)*4);
    const generated = await sharp(rgba,{raw:{width:128,height:192,channels:4}}).png().toBuffer();
    const normalized = await normalizeImagegenAsset(original,generated,{kind:'mobiles'});
    expect(normalized.quality.initialOpaqueCoverage).toBeLessThan(.9);
    expect(normalized.quality.originalOpaqueCoverage).toBeGreaterThanOrEqual(.9);
    expect(normalized.quality.alignmentScale).toBeGreaterThan(1);
    expect(normalized.quality.alignmentScale).toBeLessThanOrEqual(1.03);
    expect(normalized.quality.alignmentMaxPixelShift).toBeLessThanOrEqual(4);
    expect(normalized.quality).toMatchObject({width:128,height:192,outsideNativeMask:0});
  });
  it('registers a small limb offset while preserving canvas, gaps and the displacement bound', async () => {
    const sourcePixels = Buffer.alloc(32 * 48 * 4);
    for (let y = 1; y < 47; y++) for (let x = 15; x < 17; x++)
      sourcePixels.set([140, 100, 60, 255], (y * 32 + x) * 4);
    for (const pixel of [0, 32 * 48 - 1]) sourcePixels.set([140, 100, 60, 255], pixel * 4);
    const original = await sharp(sourcePixels, { raw: { width: 32, height: 48, channels: 4 } }).png().toBuffer();
    const pixels = Buffer.alloc(128 * 192 * 4);
    for (let y = 4; y < 188; y++) for (let x = 62; x < 70; x++)
      pixels.set([170, 120, 70, 255], (y * 128 + x) * 4);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      pixels.set([170, 120, 70, 255], (y * 128 + x) * 4);
      pixels.set([170, 120, 70, 255], ((191 - y) * 128 + 127 - x) * 4);
    }
    const generated = await sharp(pixels, { raw: { width: 128, height: 192, channels: 4 } }).png().toBuffer();
    const result = await normalizeImagegenAsset(original, generated, { kind: 'mobiles' });
    expect(result.quality.initialOpaqueCoverage).toBeLessThan(.9);
    expect(result.quality.originalOpaqueCoverage).toBeGreaterThanOrEqual(.9);
    expect(result.quality.alignmentOffsetX).toBeLessThan(0);
    expect(result.quality.alignmentMaxPixelShift).toBeLessThanOrEqual(4);
    expect(result.quality).toMatchObject({ width: 128, height: 192, outsideNativeMask: 0 });
  });
  it('keeps texture edges unchanged while actually repainting the interior', async () => {
    const original = await sharp({ create: { width: 8, height: 8, channels: 4,
      background: { r: 80, g: 120, b: 70, alpha: 1 } } }).png().toBuffer();
    const generated = await sharp({ create: { width: 32, height: 32, channels: 4,
      background: { r: 140, g: 190, b: 100, alpha: 1 } } }).png().toBuffer();
    const result = await normalizeImagegenAsset(original, generated, { kind: 'texmap' });
    const pixels = await sharp(result.buffer).raw().toBuffer();
    expect([...pixels.subarray(0, 4)]).toEqual([80, 120, 70, 255]);
    const center = (16 * 32 + 16) * 4;
    expect([...pixels.subarray(center, center + 4)]).toEqual([140, 190, 100, 255]);
  });
  it('repairs a thin receded animation boundary using generated color while retaining the source gap', async () => {
    const source = Buffer.alloc(24 * 40 * 4);
    for (let y = 0; y < 40; y++) for (let x = 0; x < 24; x++)
      if (x < 9 || x >= 15) source.set([30, 30, 30, 255], (y * 24 + x) * 4);
    const original = await sharp(source, { raw: { width: 24, height: 40, channels: 4 } }).png().toBuffer();
    const pixels = Buffer.alloc(96 * 160 * 4);
    for (let y = 0; y < 160; y++) for (let x = 0; x < 96; x++)
      if ((x >= 4 && x < 32) || (x >= 64 && x < 92)) pixels.set([180, 180, 180, 255], (y * 96 + x) * 4);
    // Retain the full outer bounding box, with locally receded limb edges.
    for (const p of [0, 95, 159 * 96, 160 * 96 - 1]) pixels.set([180, 180, 180, 255], p * 4);
    const generated = await sharp(pixels, { raw: { width: 96, height: 160, channels: 4 } }).png().toBuffer();
    const result = await normalizeImagegenAsset(original, generated, { kind: 'mobiles' });
    expect(result.quality.originalOpaqueCoverage).toBeGreaterThanOrEqual(.9);
    expect(result.quality.restoredMobileContourPixels).toBeGreaterThan(0);
    expect(result.quality.alignmentMaxPixelShift + result.quality.mobileContourRadius).toBeLessThanOrEqual(4);
    const normalized = await sharp(result.buffer).raw().toBuffer();
    for (let y = 0; y < 160; y++) for (let x = 0; x < 96; x++) {
      const p = (y * 96 + x) * 4;
      if (x >= 36 && x < 60) expect([...normalized.subarray(p, p + 4)]).toEqual([0, 0, 0, 0]);
      else if (normalized[p + 3]) {
        expect(normalized[p]).toBeGreaterThan(150);
        expect(normalized[p]).toBe(normalized[p + 1]);
        expect(normalized[p]).toBe(normalized[p + 2]);
      }
    }
  });
  it('restores canonical terrain edge alpha but rejects missing generated interiors', async () => {
    const original = await sharp({ create: { width: 16, height: 16, channels: 4,
      background: { r: 80, g: 120, b: 70, alpha: 1 } } }).png().toBuffer();
    const rgba = Buffer.alloc(64*64*4);
    for (let p = 0; p < rgba.length; p += 4) rgba.set([140,190,100,255], p);
    for (let y = 32; y < 36; y++) for (let x = 4; x < 8; x++) rgba[(y*64+x)*4+3]=0;
    const generated = await sharp(rgba, { raw: { width:64,height:64,channels:4 } }).png().toBuffer();
    const normalized = await normalizeImagegenAsset(original, generated, { kind: 'land' });
    expect(normalized.quality.originalOpaqueCoverage).toBe(1);
    expect(normalized.quality.preservedTerrainEdgePixels).toBe(16);
    for (let y = 16; y < 48; y++) for (let x = 16; x < 48; x++) rgba[(y*64+x)*4+3]=0;
    const broken = await sharp(rgba, { raw: { width:64,height:64,channels:4 } }).png().toBuffer();
    await expect(normalizeImagegenAsset(original, broken, { kind:'land' })).rejects.toThrow(/coverage/);
  });
  it('restores only an explicitly selected thin static contour using generated donors and preserving gaps', async () => {
    const source = Buffer.alloc(12 * 16 * 4), pixels = Buffer.alloc(48 * 64 * 4);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 12; x++)
      if (x < 4 || x >= 8) source.set([30, 30, 30, 255], (y * 12 + x) * 4);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 48; x++) {
      if ((x >= 3 && x < 13) || (x >= 35 && x < 45)) pixels.set([190, 190, 190, 255], (y * 48 + x) * 4);
      else if (x === 2 || x === 34) pixels.set([10, 10, 10, 64], (y * 48 + x) * 4);
    }
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++)
      for (const p of [y * 48 + x, y * 48 + 47 - x, (63 - y) * 48 + x, (63 - y) * 48 + 47 - x])
        pixels.set([190, 190, 190, 255], p * 4);
    const original = await sharp(source, { raw: { width: 12, height: 16, channels: 4 } }).png().toBuffer();
    const generated = await sharp(pixels, { raw: { width: 48, height: 64, channels: 4 } }).png().toBuffer();
    await expect(normalizeImagegenAsset(original, generated, { kind: 'static' })).rejects.toThrow(/coverage/);
    const result = await normalizeImagegenAsset(original, generated, { kind: 'static', restoreThinStaticContour: true });
    expect(result.quality.initialOpaqueCoverage).toBeLessThan(.75);
    expect(result.quality.originalOpaqueCoverage).toBeGreaterThanOrEqual(.75);
    expect(result.quality.restoredStaticContourPixels).toBeGreaterThan(0);
    expect(result.quality.staticContourRadius).toBeLessThanOrEqual(4);
    expect(result.quality.restoredMobileContourPixels).toBe(0);
    expect(result.quality.alignmentMaxPixelShift).toBe(0);
    const normalized = await sharp(result.buffer).raw().toBuffer();
    for (let y = 0; y < 64; y++) for (let x = 0; x < 48; x++) {
      const p = (y * 48 + x) * 4;
      if (x >= 16 && x < 32) expect([...normalized.subarray(p, p + 4)]).toEqual([0, 0, 0, 0]);
      else if (normalized[p + 3] > 127) {
        // Resampling can change intensity slightly; opaque donors must retain generated color.
        expect(normalized[p]).toBeGreaterThan(100);
        expect(normalized[p]).toBe(normalized[p + 1]);
        expect(normalized[p]).toBe(normalized[p + 2]);
      }
    }
    for (let y = 0; y < 64; y++) for (let x = 32; x < 48; x++) pixels.fill(0, (y * 48 + x) * 4, (y * 48 + x + 1) * 4);
    // Keep the bounding box fixed without inventing the absent second component.
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++)
      for (const p of [y * 48 + 47 - x, (63 - y) * 48 + 47 - x]) pixels.set([190, 190, 190, 255], p * 4);
    const missingPart = await sharp(pixels, { raw: { width: 48, height: 64, channels: 4 } }).png().toBuffer();
    await expect(normalizeImagegenAsset(original, missingPart, { kind: 'static', restoreThinStaticContour: true }))
      .rejects.toThrow(/coverage/);
  });
  it('rejects deep missing static interiors even when thin contour restoration is enabled', async () => {
    const original = await sharp({ create: { width: 32, height: 32, channels: 4,
      background: { r: 30, g: 30, b: 30, alpha: 1 } } }).png().toBuffer();
    const pixels = Buffer.alloc(128 * 128 * 4);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++)
      if (x < 2 || y < 2 || x >= 126 || y >= 126) pixels.set([190, 190, 190, 255], (y * 128 + x) * 4);
    const generated = await sharp(pixels, { raw: { width: 128, height: 128, channels: 4 } }).png().toBuffer();
    await expect(normalizeImagegenAsset(original, generated, { kind: 'static', restoreThinStaticContour: true }))
      .rejects.toThrow(/coverage/);
  });
});
