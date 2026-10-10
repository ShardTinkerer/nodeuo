import { Container, Sprite, Rectangle } from 'pixi.js';
import { assets } from '../assets/asset-manager.js';
import { applyHueTo } from '../renderer/hue-filter.js';
import { retainTexture, releaseTexture } from '../renderer/sprite-pool.js';
import { PAPERDOLL_DRAW_ORDER } from '../shared/layers.js';
import { isLayerCovered, resolveEquipGumpId } from './gumps/paperdoll-gump.js';

export function paperdollBodyGump(body) {
  switch (body | 0) {
    case 0x191: case 0x193: return 0x0D;
    case 0x25D: case 0x25F: return 0x0E;
    case 0x25E: case 0x260: return 0x0F;
    case 0x29A: case 0x2B6: return 0x29A;
    case 0x29B: case 0x2B7: return 0x299;
    default: return 0x0C;
  }
}

export function portraitLayers({ body = 0x190, hue = 0, equipment = [] } = {}) {
  const entries = Array.isArray(equipment) ? equipment.filter((item) => item && typeof item === 'object').slice(0, 32) : [];
  const mob = { body, equipment: new Map(entries.map((item) => [item.layer | 0, item])) };
  const layers = [{ gumpId: paperdollBodyGump(body), hue, mode: 2 }];
  for (const layer of PAPERDOLL_DRAW_ORDER) {
    // The backpack overlay belongs to the interactive inventory paperdoll.
    if (layer === 21 || isLayerCovered(mob, layer)) continue;
    const eq = mob.equipment.get(layer);
    if (!eq) continue;
    const gumpId = resolveEquipGumpId(body, eq);
    if (gumpId) layers.push({ gumpId, hue: eq.hue ?? 0, mode: (eq.hue & 0x4000) ? 2 : 1 });
  }
  return layers;
}

// Render the authoritative body + wearable paperdoll layers once. The DOM
// keeps a cropped canvas, so portraits add no animation ticker or per-frame
// hue filters. No network assets are downloaded beyond the normal art cache.
export async function renderPaperdollPortrait(renderer, appearance, valid = () => true) {
  const layers = portraitLayers(appearance);
  const textures = [];
  const stage = new Container();
  try {
    const loaded = await Promise.all(layers.map(async (layer) => {
      const texture = await assets.gumpTexture(layer.gumpId).catch(() => null);
      if (texture) { retainTexture(texture); textures.push(texture); }
      return { ...layer, texture };
    }));
    if (!valid() || !loaded[0].texture) return null;
    let width = 1, height = 1;
    for (const { texture, hue, mode } of loaded) {
      if (!texture) continue;
      const sprite = new Sprite(texture);
      // Hue filters default to a 1x render target, which would discard the
      // remaster's detail before the 4x portrait canvas is extracted.
      applyHueTo(sprite, hue, mode, assets.huesTexture, assets.huesMeta?.count,
        { resolution: texture.source?.resolution || 1 });
      stage.addChild(sprite);
      width = Math.max(width, texture.width);
      height = Math.max(height, texture.height);
    }
    if (!valid()) return null;
    const density = Math.max(1, ...textures.map((texture) => texture.source?.resolution || 1));
    const source = renderer.extract.canvas({ target: stage, frame: new Rectangle(0, 0, width, height), resolution: density });
    width = source.width; height = source.height;
    const raw = document.createElement('canvas');
    raw.width = width; raw.height = height;
    const ctx = raw.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(source, 0, 0);
    const pixels = ctx.getImageData(0, 0, width, height).data;
    let left = width, top = height, right = -1, bottom = -1;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3] < 16) continue;
      left = Math.min(left, x); top = Math.min(top, y);
      right = Math.max(right, x); bottom = Math.max(bottom, y);
    }
    if (right < left || bottom < top || !valid()) return null;
    const canvas = document.createElement('canvas');
    canvas.width = right - left + 1; canvas.height = bottom - top + 1;
    canvas.getContext('2d').drawImage(raw, left, top, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally {
    stage.destroy({ children: true });
    for (const texture of textures) releaseTexture(texture);
  }
}
