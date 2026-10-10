import { parentPort } from 'node:worker_threads';
import { rename } from 'node:fs/promises';
import sharp from './safe-sharp.js';

sharp.concurrency(1);
sharp.cache(false);
parentPort.on('message', async ({ type, original, generatedFile, output, width, height, canvasWidth, canvasHeight, quality = false }) => {
  try {
    if (type === 'prepare') {
      await sharp(original).toColourspace('srgb').ensureAlpha()
        .extend({ left: 0, top: 0, right: canvasWidth - width, bottom: canvasHeight - height,
          background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png({ compressionLevel: 1 }).toFile(output);
      parentPort.postMessage({ type: 'done' });
      return;
    }
    const [source, generated] = await Promise.all([
      sharp(original).toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
      sharp(generatedFile ?? output).toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
    ]);
    const w = width * 4, h = height * 4;
    if (source.info.width !== width || source.info.height !== height || source.info.channels !== 4) throw new Error(`Incorrect source dimensions/channels: ${original}`);
    if (generated.info.width !== (canvasWidth ?? width) * 4 || generated.info.height !== (canvasHeight ?? height) * 4 || generated.info.channels !== 4) throw new Error(`Incorrect AI dimensions/channels: ${generatedFile ?? output}`);
    const pixels = Buffer.allocUnsafe(w * h * 4);
    for (let y = 0; y < h; y++) generated.data.copy(pixels, y * w * 4, y * generated.info.width * 4, y * generated.info.width * 4 + w * 4);
    let colorError = 0, alphaError = 0, opaque = 0, paletteRepair = false;
    const sourceMean = [0, 0, 0], generatedMean = [0, 0, 0];
    // Tiny isolated art can be darkened strongly by the transparent padding.
    // Keep the source palette's average while retaining the network's local
    // shading. A single image-wide offset introduces no source-pixel grid.
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const s = (y * width + x) * 4;
      if (source.data[s + 3] < 240) continue;
      for (let c = 0; c < 3; c++) sourceMean[c] += source.data[s + c];
      for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 4; dx++) {
        const p = ((y * 4 + dy) * w + x * 4 + dx) * 4;
        for (let c = 0; c < 3; c++) generatedMean[c] += pixels[p + c] / 16;
      }
      opaque++;
    }
    const paletteOffset = sourceMean.map((value, c) => (value - generatedMean[c]) / Math.max(1, opaque));
    for (let p = 0; p < pixels.length; p += 4) for (let c = 0; c < 3; c++) pixels[p + c] = Math.max(0, Math.min(255, Math.round(pixels[p + c] + paletteOffset[c])));
    opaque = 0;
    if (quality) {
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const s = (y * width + x) * 4;
        if (source.data[s + 3] < 240) continue;
        const sums = [0, 0, 0, 0];
        for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 4; dx++) {
          const p = ((y * 4 + dy) * w + x * 4 + dx) * 4;
          for (let c = 0; c < 4; c++) sums[c] += pixels[p + c];
        }
        for (let c = 0; c < 3; c++) colorError += Math.abs(sums[c] / 16 - source.data[s + c]);
        alphaError += Math.abs(sums[3] / 16 - source.data[s + 3]); opaque++;
      }
      colorError /= Math.max(1, opaque * 3); alphaError /= Math.max(1, opaque);
      if (alphaError > 85) {
        // Thin strokes legitimately fade in bicubic interpolation. Check
        // an independent upscale of the same padded source alpha first.
        const cw = canvasWidth ?? width, ch = canvasHeight ?? height;
        const padded = Buffer.alloc(cw * ch * 4);
        for (let y = 0; y < height; y++) source.data.copy(padded, y * cw * 4, y * width * 4, (y + 1) * width * 4);
        const expected = await sharp(padded, { raw: { width: cw, height: ch, channels: 4 } })
          .resize(cw * 4, ch * 4, { kernel: 'cubic' }).extract({ left: 0, top: 0, width: w, height: h }).raw().toBuffer();
        alphaError = 0;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const s = ((y >> 2) * width + (x >> 2)) * 4, p = (y * w + x) * 4;
          if (source.data[s + 3] >= 240) alphaError += Math.abs(pixels[p + 3] - expected[p + 3]) / 16;
        }
        alphaError /= Math.max(1, opaque);
        if (alphaError > 85) throw new Error(`AI content mismatch (RGB ${colorError.toFixed(1)}, alpha ${alphaError.toFixed(1)}): ${original}`);
      }
      if (colorError > 55) {
        // Preserve the source colour pattern if AI recolours a tiny icon.
        // Keep bounded neural detail without replacing magenta with blue.
        const base = await sharp(source.data, { raw: { width, height, channels: 4 } }).resize(w, h, { kernel: 'cubic' }).raw().toBuffer();
        const low = await sharp(pixels, { raw: { width: w, height: h, channels: 4 } }).resize(width, height, { kernel: 'linear' }).raw().toBuffer();
        const smooth = await sharp(low, { raw: { width, height, channels: 4 } }).resize(w, h, { kernel: 'cubic' }).raw().toBuffer();
        for (let p = 0; p < pixels.length; p += 4) for (let c = 0; c < 3; c++) {
          pixels[p + c] = Math.max(0, Math.min(255, base[p + c] + Math.max(-32, Math.min(32, pixels[p + c] - smooth[p + c]))));
        }
        paletteRepair = true;
      }
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const s = ((y >> 2) * width + (x >> 2)) * 4, p = (y * w + x) * 4;
      // Preserve each sprite's footprint; the network's bicubic alpha must
      // not paint outside it or shift the next equipped layer.
      pixels[p + 3] = Math.min(pixels[p + 3], source.data[s + 3]);
      if (!pixels[p + 3]) { pixels[p] = pixels[p + 1] = pixels[p + 2] = 0; continue; }
      // Neutral source regions remain neutral so the client's partial hue
      // shader can still dye armor, clothing and hair after the remaster.
      const r = source.data[s], g = source.data[s + 1], b = source.data[s + 2];
      if (Math.max(r, g, b) - Math.min(r, g, b) <= 10) {
        const gray = Math.round(pixels[p] * .2126 + pixels[p + 1] * .7152 + pixels[p + 2] * .0722);
        pixels[p] = pixels[p + 1] = pixels[p + 2] = gray;
      }
    }
    const next = `${output}.next`;
    await sharp(pixels, { raw: { width: w, height: h, channels: 4 } }).png({ compressionLevel: 3 }).toFile(next);
    await rename(next, output);
    parentPort.postMessage({ type: 'done', pixels: w * h, colorError, alphaError, paletteOffset, paletteRepair });
  } catch (error) { parentPort.postMessage({ type: 'error', error: error.stack }); }
});
