import sharp from './safe-sharp.js';
import { mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repository = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const art = resolve(repository, 'apps/client/art/custom/gfxv2');
const output = resolve(repository, 'apps/client/public/custom/gfxv2');
const scaleOption = process.argv.indexOf('--scale');
const scale = scaleOption < 0 ? 2 : Number(process.argv[scaleOption + 1]);
if (![2, 4].includes(scale)) throw new Error('Custom art scale must be 2 or 4');
await mkdir(output, { recursive: true });
const names = ['wooden-chest-east', 'wooden-chest-west'];
if (process.argv.includes('--paperdolls')) names.push('paperdoll-male', 'paperdoll-female');
if (process.argv.includes('--wearables')) names.push('robe-male', 'robe-female',
  'hair-short-male', 'hair-short-female', 'hair-long-male', 'hair-long-female');
for (const name of names) {
  const original = await sharp(resolve(art, `${name}-original.png`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = original.info;
  let left = width, top = height, right = 0, bottom = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (original.data[(y * width + x) * 4 + 3]) {
    left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y);
  }
  const w = (right - left + 1) * scale, h = (bottom - top + 1) * scale;
  const generated = await sharp(resolve(art, `${name}-v1.png`)).trim({ background: '#00000000' })
    .resize(w, h, { fit: 'fill' }).ensureAlpha().raw().toBuffer();
  const rgba = Buffer.alloc(width * height * scale * scale * 4);
  for (let y = 0; y < h; y++) generated.copy(rgba, (((top * scale + y) * width * scale) + left * scale) * 4, y * w * 4, (y + 1) * w * 4);
  const alpha = await sharp(original.data, { raw: { width, height, channels: 4 } })
    .extractChannel(3).resize(width * scale, height * scale, { kernel: 'cubic' }).raw().toBuffer();
  for (let i = 0; i < rgba.length; i += 4) {
    const px = (i / 4) % (width * scale), py = Math.floor(i / 4 / (width * scale));
    const inside = px >= left * scale && px < (right + 1) * scale && py >= top * scale && py < (bottom + 1) * scale;
    const sourceRow = Math.floor(py / scale), sourceColumn = Math.floor(px / scale);
    const sourcePixel = (sourceRow * width + sourceColumn) * 4;
    const sourceAlpha = original.data[sourcePixel + 3];
    rgba[i + 3] = inside ? Math.min(rgba[i + 3], alpha[i / 4], sourceAlpha) : 0;
    if (!rgba[i + 3]) { rgba[i] = rgba[i + 1] = rgba[i + 2] = 0; continue; }
    const sourceGray = Math.max(...original.data.subarray(sourcePixel, sourcePixel + 3))
      - Math.min(...original.data.subarray(sourcePixel, sourcePixel + 3)) <= 10;
    if ((name.startsWith('paperdoll') && sourceGray) || name.startsWith('robe-') || name.startsWith('hair-')) {
      const gray = Math.round(rgba[i] * .2126 + rgba[i + 1] * .7152 + rgba[i + 2] * .0722);
      rgba[i] = rgba[i + 1] = rgba[i + 2] = gray;
    }
  }
  const version = name.startsWith('paperdoll') && scale === 4 ? 'v2' : 'v1';
  const file = resolve(output, `${name}-${version}${scale === 2 ? '' : '-4x'}.png`);
  await sharp(rgba, { raw: { width: width * scale, height: height * scale, channels: 4 } }).png().toFile(file);
  console.log(`${file}: ${width * scale}x${height * scale}, original footprint ${width}x${height}`);
}
