import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeOriginalsDye, originalsDyeTarget, originalsFitDyeTargets } from '../nodeuo-originals-dye.mjs';
import sharp from '../safe-sharp.js';

function raster(width, height, pixel) {
  return {
    info: { width, height, channels: 4 },
    data: Buffer.from(Array.from({ length: width * height }, (_, i) => pixel(i % width, Math.floor(i / width))).flat()),
  };
}

const png = image => sharp(image.data, { raw: image.info }).png().toBuffer();
const pixelAt = (pixels, width, x, y) => [...pixels.subarray((y * width + x) * 4, (y * width + x + 1) * 4)];

test('fully neutral original material keeps authored shading and transparency', async () => {
  const reference = raster(3, 3, () => [99, 99, 99, 255]);
  const art = raster(12, 12, (x, y) => [120, x * 8, 24, y > 0 ? 255 : 128]);
  const input = await png(art);
  const output = await normalizeOriginalsDye(input, reference);
  const { data, info } = await sharp(output.bytes).raw().toBuffer({ resolveWithObject: true });
  assert.equal(output.dyeMode, 'full');
  assert.equal(info.width, art.info.width);
  assert.equal(info.height, art.info.height);
  assert.deepEqual(pixelAt(data, 12, 4, 0), [50, 50, 50, 128]);
  assert.deepEqual(pixelAt(data, 12, 8, 2), [73, 73, 73, 255]);
});

test('partially neutral Original preserves material accents under a local mask', async () => {
  const reference = raster(8, 4, x => x < 4 ? [107, 107, 99, 255] : [104, 49, 16, 255]);
  const art = raster(32, 16, x => x < 16 ? [150, 75, 30, 255] : [168, 126, 22, 200]);
  const input = await png(art);
  const output = await normalizeOriginalsDye(input, reference, { mixed: true });
  const pixels = await sharp(output.bytes).raw().toBuffer();
  assert.equal(output.dyeMode, 'partial');
  assert.deepEqual(pixelAt(pixels, 32, 4, 4), [88, 88, 88, 255]);
  assert.deepEqual(pixelAt(pixels, 32, 26, 4), [168, 126, 22, 200]);
  assert.equal(await normalizeOriginalsDye(input, reference), null);
  const colored = raster(8, 4, () => [104, 49, 16, 255]);
  assert.equal(await normalizeOriginalsDye(input, colored, { mixed: true }), null);
});

test('equipment aliases use native Gump banks and avoid interface gumps', () => {
  assert.equal(originalsDyeTarget('gfxv2/ai4x/hd/gump/003c.png'), null);
  assert.equal(originalsDyeTarget('gfxv2/ai4x/hd/gump/000c.png').skin, true);
  const fit = { wearer: 401, itemOverrides: { 23: { gumpId: 65004 } } };
  const targets = originalsFitDyeTargets(fit, 65004, { 23: { animId: 250 } });
  assert.deepEqual(targets.map(target => target.file), ['fdec', 'eb5a', 'c44a']
    .map(id => `nodeuo-originals-support/original/gump/${id}.png`));
});
