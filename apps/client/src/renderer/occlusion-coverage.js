// Tiny alpha thumbnails keep a tree's empty branches and a doorway's
// opening from dissolving the wall behind them. Only CPU-backed atlas
// pages are sampled. Compressed pages use the projection fallback.
const size = 24;
const masks = new WeakMap();
let ctx,
  budget = 4,
  refill = 0;

function coverageMask(texture) {
  const cached = masks.get(texture);
  if (cached !== undefined) return cached;
  const src = texture.source?.resource;
  const frame = texture.frame;
  if (
    !src?.width ||
    !frame?.width ||
    texture.rotate ||
    texture.trim ||
    !(src.close || src.tagName || src.getContext) ||
    typeof document === 'undefined'
  )
    return null;
  const now = performance.now();
  if (now >= refill) {
    refill = now + 16;
    budget = 4;
  }
  if (budget <= 0) return null;
  budget--;
  try {
    if (!ctx) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      ctx = canvas.getContext('2d', { willReadFrequently: true });
    }
    const scale = texture.source.resolution || 1;
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(
      src,
      frame.x * scale,
      frame.y * scale,
      frame.width * scale,
      frame.height * scale,
      0,
      0,
      size,
      size,
    );
    const rgba = ctx.getImageData(0, 0, size, size).data;
    const alpha = new Uint8Array(size * size);
    for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3];
    masks.set(texture, alpha);
    return alpha;
  } catch {
    // A cross-origin image can taint the canvas. Start fresh on the next page.
    ctx = null;
    masks.set(texture, null);
    return null;
  }
}

export function projectedCoverage(
  sprite,
  lateral,
  foot,
  mask = sprite.texture && coverageMask(sprite.texture),
) {
  if (!mask || !sprite.width || !sprite.height) return null;
  const sign = sprite.scale?.x < 0 ? -1 : 1;
  let covered = 0;
  // Central samples matter most. A trunk covering the head is a stronger
  // occluder than leaves over the boots.
  for (let row = 0; row < 5; row++) {
    const v = (sprite.anchor?.y ?? 1) - (foot + 8 + row * 13) / sprite.height;
    if (v < 0 || v >= 1) continue;
    for (let i = -1; i <= 1; i++) {
      const u = (sprite.anchor?.x ?? 0.5) + (sign * (i * 9 - lateral)) / sprite.width;
      if (u < 0 || u >= 1) continue;
      if (mask[Math.floor(v * size) * size + Math.floor(u * size)] >= 42) {
        covered += (i === 0 ? 2 : 1) * (row >= 2 ? 2 : 1);
      }
    }
  }
  return covered / 32;
}
