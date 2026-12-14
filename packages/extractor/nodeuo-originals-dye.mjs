import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { FLAG_PARTIAL_HUE, FLAG_WEARABLE } from '../../apps/client/src/shared/tiledata-flags.js';
import sharp from './safe-sharp.js';

const skinGumps = new Set([12, 13, 14, 15, 665, 666]);
const opaqueThreshold = 16;
// Match the partial-hue shader's tolerance, including a one-step change in 5-bit Classic RGB.
const chromaThreshold = 10;
const keyPattern = /^gfxv2\/ai4x\/hd\/(gump|static)\/([a-f0-9]+)\.png$/;
const referencePath = (kind, id) => `nodeuo-originals-support/original/${kind}/${id.toString(16).padStart(4, '0')}.png`;
const decode = input => sharp(input).toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true });

function pixelBounds({ data, info: { width, height } }) {
  let left = width, top = height, right = -1, bottom = -1, visible = 0, grey = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] < opaqueThreshold) continue;
      left = Math.min(left, x); top = Math.min(top, y);
      right = Math.max(right, x); bottom = Math.max(bottom, y);
      visible++;
      if (chroma(data, i) <= chromaThreshold) grey++;
    }
  }
  return { left, top, width: right - left + 1, height: bottom - top + 1, visible, grey };
}

function chroma(data, i) {
  return Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
}

function referenceMaterial(art) {
  const { data, info: { width, height } } = art;
  const integral = new Int32Array((width + 1) * (height + 1));
  const coverage = new Int32Array(integral.length);
  const stride = width + 1;
  for (let y = 0; y < height; y++) {
    let contrast = 0, visible = 0;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const j = (y + 1) * stride + x + 1;
      if (data[i + 3] >= opaqueThreshold) {
        visible++;
        contrast += chroma(data, i) <= chromaThreshold ? 1 : 0;
      }
      integral[j] = integral[j - stride] + contrast;
      coverage[j] = coverage[j - stride] + visible;
    }
  }
  return (x, y) => {
    const left = Math.max(0, x - 1), right = Math.min(width, x + 2);
    const top = Math.max(0, y - 1), bottom = Math.min(height, y + 2);
    if (left >= right || top >= bottom) return [0, 0];
    const at = table => table[bottom * stride + right] - table[top * stride + right]
      - table[bottom * stride + left] + table[top * stride + left];
    return [at(integral), at(coverage)];
  };
}

function registration(reference, source, from, to, material) {
  const sameCanvas = (x, y) => [Math.floor(x * reference.info.width / source.info.width),
    Math.floor(y * reference.info.height / source.info.height)];
  const fitted = (x, y) => [to.left + Math.floor((x - from.left) * to.width / from.width),
    to.top + Math.floor((y - from.top) * to.height / from.height)];
  const step = Math.max(1, Math.floor(Math.max(from.width, from.height) / 80));
  let samples = 0;
  let canvasMatches = 0, fittedMatches = 0;
  for (let y = from.top; y < from.top + from.height; y += step) {
    for (let x = from.left; x < from.left + from.width; x += step) {
      if (source.data[(y * source.info.width + x) * 4 + 3] < opaqueThreshold) continue;
      samples++;
      if (material(...sameCanvas(x, y))[1]) canvasMatches++;
      if (material(...fitted(x, y))[1]) fittedMatches++;
    }
  }
  return { map: fittedMatches > canvasMatches ? fitted : sameCanvas,
    support: Math.max(fittedMatches, canvasMatches) / Math.max(1, samples) };
}

export function originalsDyeProfile(reference, { skin = false, mixed = false } = {}) {
  const base = pixelBounds(reference);
  if (!base.visible || base.grey / base.visible < 0.06) return null;
  const full = !skin && base.grey / base.visible >= 0.985;
  if (!full && !mixed && !skin) return null;
  return { base, full, skin };
}

/** Use original material coverage while retaining the generated image's luminance and alpha. */
export async function normalizeOriginalsDye(bytes, reference, options = {}, profile = originalsDyeProfile(reference, options)) {
  if (!profile) return null;
  const { base, full, skin } = profile;
  const source = await decode(bytes);
  const bounds = pixelBounds(source);
  if (!bounds.visible) return null;
  const material = full ? null : referenceMaterial(reference);
  const alignment = material && registration(reference, source, bounds, base, material);
  if (!skin && alignment && alignment.support < 0.25) return null;
  let changed = false;
  for (let y = bounds.top; y < bounds.top + bounds.height; y++) {
    for (let x = bounds.left; x < bounds.left + bounds.width; x++) {
      const i = (y * source.info.width + x) * 4;
      const { data } = source;
      if (!data[i + 3] || chroma(data, i) === 0) continue;
      if (material) {
        const [grey, visible] = material(...alignment.map(x, y));
        // A newly drawn skin silhouette may extend beyond the old forearm/leg.
        // For all other mixed surfaces only convert a positively matched material.
        if (visible ? grey / visible < 0.70 : !skin) continue;
      }
      const luma = Math.round(data[i] * 0.2126 + data[i + 1] * 0.7152 + data[i + 2] * 0.0722);
      data[i] = data[i + 1] = data[i + 2] = luma;
      changed = true;
    }
  }
  return { bytes: changed ? await sharp(source.data, { raw: source.info }).png().toBuffer() : bytes,
    dyeMode: skin ? 'skin' : full ? 'full' : 'partial' };
}

export function originalsDyeTarget(key, statics, fullCatalog = false) {
  const match = keyPattern.exec(key);
  if (!match) return null;
  const kind = match[1];
  const id = Number.parseInt(match[2], 16);
  const skin = kind === 'gump' && skinGumps.has(id);
  // Ordinary gumps include interface panels and lettering. Equipment paperdolls use the 50k/60k banks.
  if (kind === 'gump' && !skin && id < 50000) return null;
  const tile = kind === 'static' && statics?.[id - 0x4000];
  const wearable = (tile?.flags & FLAG_WEARABLE) || (tile?.animId > 0 && tile.layer > 0 && tile.layer < 30);
  if (kind === 'static' && !fullCatalog && !wearable) return null;
  return { file: referencePath(kind, id), skin,
    mixed: kind === 'gump' || Boolean(wearable || (tile?.flags & FLAG_PARTIAL_HUE)) };
}

export function originalsFitDyeTargets(fit, id, statics) {
  const skinId = fit.wearer === 666 ? 666 : fit.wearer === 667 ? 665 : null;
  if (id === 12 && skinId) return [{ file: referencePath('gump', skinId), skin: true }];
  const direct = originalsDyeTarget(`gfxv2/ai4x/hd/gump/${id.toString(16)}.png`);
  if (skinGumps.has(id)) return [direct];
  const aliases = new Set();
  for (const [itemId, binding] of Object.entries(fit.itemOverrides ?? {})) {
    if (binding.gumpId !== id) continue;
    const animation = statics?.[itemId]?.animId;
    if (!animation) continue;
    const female = [401, 606, 667].includes(fit.wearer);
    if (female) aliases.add(animation + 60000);
    aliases.add(animation + 50000);
  }
  return [direct, ...[...aliases].map(alias => ({ file: referencePath('gump', alias), mixed: true }))].filter(Boolean);
}

export async function readOriginalsDyeReference(assets, target, cache) {
  if (!target) return null;
  if (!cache.has(target.file)) {
    cache.set(target.file, readFile(resolve(assets, target.file)).then(decode).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return null;
    }));
    while (cache.size > 256) cache.delete(cache.keys().next().value);
  }
  return cache.get(target.file);
}
