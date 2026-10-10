import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import sharp from '../../../packages/extractor/safe-sharp.js';

const root = resolve(import.meta.dirname, '../../..'), publicRoot = resolve(root, 'apps/client/public');
const rows = [];
for (const [kind, manifest] of [['static', 'gfxv2-art.json'], ['gump', 'gfxv2-paperdoll-art.json']]) {
  const art = JSON.parse(await readFile(resolve(root, 'apps/client/src/assets', manifest), 'utf8'));
  for (const [id, spec] of Object.entries(art)) {
    const selected = spec.variant4x ?? spec;
    const source = await sharp(resolve(publicRoot, 'assets/gfxv2/original', kind, `${Number(id).toString(16).padStart(4, '0')}.png`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const custom = await sharp(resolve(publicRoot, selected.file.replace(/^\//, ''))).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const { width: w, height: h } = source.info;
    assert.equal(custom.info.width, w * 4); assert.equal(custom.info.height, h * 4);
    let outside = 0, outsideOpaque = 0, maxOutsideAlpha = 0, neutralSkinPixels = 0, nonneutralSkinPixels = 0;
    for (let y = 0; y < h * 4; y++) for (let x = 0; x < w * 4; x++) {
      const alpha = custom.data[(y * w * 4 + x) * 4 + 3];
      const s = ((y >> 2) * w + (x >> 2)) * 4, p = (y * w * 4 + x) * 4;
      if (kind === 'gump' && [12, 13].includes(Number(id)) && alpha && source.data[s + 3]
        && Math.max(source.data[s], source.data[s + 1], source.data[s + 2]) - Math.min(source.data[s], source.data[s + 1], source.data[s + 2]) <= 10) {
        neutralSkinPixels++;
        if (custom.data[p] !== custom.data[p + 1] || custom.data[p] !== custom.data[p + 2]) nonneutralSkinPixels++;
      }
      if (!source.data[((y >> 2) * w + (x >> 2)) * 4 + 3] && alpha) {
        outside++; if (alpha > 127) outsideOpaque++; maxOutsideAlpha = Math.max(maxOutsideAlpha, alpha);
      }
    }
    const small = await sharp(custom.data, { raw: custom.info }).resize(w, h, { kernel: 'linear' }).raw().toBuffer();
    let intersection = 0, union = 0;
    for (let p = 3; p < source.data.length; p += 4) {
      const a = source.data[p] > 127, b = small[p] > 127;
      if (a && b) intersection++; if (a || b) union++;
    }
    assert.equal(outside, 0, `${kind}/${id}: custom art left the source footprint`);
    assert.equal(nonneutralSkinPixels, 0, `${kind}/${id}: source grayscale skin must remain dyeable`);
    rows.push({ kind, id: Number(id), file: selected.file, width: custom.info.width, height: custom.info.height,
      outsideNativeMask: outside, outsideNativeMaskOpaque: outsideOpaque, maxOutsideAlpha,
      neutralSkinPixels, nonneutralSkinPixels,
      originalMaskOverlap: intersection / union });
  }
}
await writeFile(resolve(root, 'artifacts/gfxv2-custom-quality.json'), JSON.stringify({ generatedAt: new Date().toISOString(), rows }, null, 2));
console.log(JSON.stringify(rows.map(({ kind, id, originalMaskOverlap, outsideNativeMaskOpaque, maxOutsideAlpha, nonneutralSkinPixels }) =>
  ({ kind, id, originalMaskOverlap, outsideNativeMaskOpaque, maxOutsideAlpha, nonneutralSkinPixels })), null, 2));
