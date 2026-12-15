import { fetchJsonOptional } from '../assets/asset-fetch.js';

// Standard texmaps.mul IDs, resolved through the installed atlas. The
// grouping keeps related variants together and works with repacked pages.
// The roof uses overlapping courses of the slate-coloured stone variant.
const materials = [
  { layer: 1, ids: [0x406, 0x407, 0x408, 0x409], cols: 2, rows: 2 },
  { layer: 2, ids: [0x436, 0x437, 0x438, 0x439], cols: 4, rows: 6, stagger: true },
  { layer: 3, ids: [0x47e, 0x47f, 0x484, 0x485], cols: 4, rows: 4 },
  { layer: 4, ids: [0x43a, 0x43b, 0x43c, 0x43d], cols: 6, rows: 9, stagger: true },
  { layer: 5, ids: [0x4eb, 0x4ed], cols: 3, rows: 3 },
  { layer: 6, ids: [3, 4, 5, 6], cols: 4, rows: 4 },
];

export function texmapPlan(atlas) {
  if (
    !atlas?.tiles ||
    ![atlas.pageCount, atlas.atlasW, atlas.atlasH].every((n) => Number.isSafeInteger(n) && n > 0)
  )
    return;
  const pages = new Map();
  for (const spec of materials) {
    for (const id of spec.ids) {
      const tile = atlas?.tiles?.[id];
      if (!tile) continue;
      const { u, v, w, h, page } = tile;
      if (
        ![u, v, w, h, page].every(Number.isInteger) ||
        page < 0 ||
        page >= atlas.pageCount ||
        u < 0 ||
        v < 0 ||
        u + w > atlas.atlasW ||
        v + h > atlas.atlasH ||
        w !== h ||
        (w !== 64 && w !== 128)
      )
        continue;
      if (!pages.has(page)) pages.set(page, new Map());
      const byLayer = pages.get(page);
      if (!byLayer.has(spec.layer)) byLayer.set(spec.layer, { ...spec, tiles: [] });
      byLayer.get(spec.layer).tiles.push(tile);
    }
  }
  // Only decode a single page. Prioritise coverage over variants. A
  // partial extraction still leaves all other layers usable immediately.
  let best;
  for (const [page, layers] of pages) {
    if (!best || layers.size > best.layers.size) best = { page, layers };
  }
  return best;
}

function swatch(ctx, page, n, { tiles, cols, rows, stagger }) {
  ctx.clearRect(0, 0, n, n);
  const w = n / cols,
    h = n / rows;
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++) {
      const tile = tiles[(col + row * 3 + row * col) % tiles.length];
      const x = (col - (stagger && row % 2 ? 0.5 : 0)) * w;
      const paint = (left) => {
        // Round both endpoints to avoid transparent cracks. Inset the
        // source rect to keep bilinear taps out of the next atlas entry.
        const x0 = Math.round(left),
          y0 = Math.round(row * h);
        ctx.drawImage(
          page,
          tile.u + 0.5,
          tile.v + 0.5,
          tile.w - 1,
          tile.h - 1,
          x0,
          y0,
          Math.round(left + w) - x0,
          Math.round((row + 1) * h) - y0,
        );
      };
      paint(x);
      if (x < 0) paint(x + n);
    }
  return ctx.getImageData(0, 0, n, n).data;
}

// Recover surface detail independently of the pre-baked palette and
// lighting. Hue, time of day and point lights stay under shader control.
export function reliefSheet(pixels, base, layer) {
  if (pixels.length !== base.length || !pixels.length) return null;
  const count = pixels.length / 4;
  let sum = 0,
    squares = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 240) return null;
    const value = (pixels[i] + 2 * pixels[i + 1] + pixels[i + 2]) * 0.25;
    sum += value;
    squares += value * value;
  }
  const mean = sum / count,
    sd = Math.sqrt(squares / count - mean * mean);
  if (sd < 3) return null;
  const data = new Uint8ClampedArray(pixels.length);
  const structured = layer === 1 || layer === 2 || layer === 4;
  const amount = (layer === 6 ? 28 : 40) / sd;
  for (let i = 0; i < pixels.length; i += 4) {
    const value = (pixels[i] + 2 * pixels[i + 1] + pixels[i + 2]) * 0.25;
    const grain = (value - mean) * amount;
    data[i] = 176 + grain + (base[i] - 175) * (structured ? 0.36 : 0.09);
    data[i + 1] = 160 + grain * 0.93 + (base[i + 1] - 160) * (structured ? 0.57 : 0.07);
    data[i + 2] = base[i + 2] * 0.8 + 25 + (pixels[i + 1] - pixels[i]) * 0.45;
    data[i + 3] = 255;
  }
  return new Uint8Array(data.buffer);
}

const cache = new WeakMap();
export async function localArtSheets(sheets, n, signal, atlas) {
  if (!sheets || signal?.aborted || typeof globalThis.createImageBitmap !== 'function') return [];
  if (cache.has(sheets)) return cache.get(sheets);
  let bitmap;
  const result = [];
  try {
    const plan = texmapPlan(
      atlas === undefined ? await fetchJsonOptional('/assets/texmap-atlas.json') : atlas,
    );
    if (!plan || signal?.aborted) return [];
    // Use the canonical PNG. Compressed GPU pages cannot be sampled
    // through Canvas2D. Never read or overwrite a Pixi texture.
    const url = '/assets/texmap-atlas-' + String(plan.page).padStart(2, '0') + '.png';
    const response = await fetch(url, { signal, mode: 'same-origin' });
    if (!response.ok || signal?.aborted || /^text\//i.test(response.headers.get('content-type'))) return [];
    const blob = await response.blob();
    if (signal?.aborted) return [];
    bitmap = await globalThis.createImageBitmap(blob);
    if (signal?.aborted) return [];
    const c = document.createElement('canvas');
    c.width = c.height = n;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    for (const [layer, spec] of plan.layers) {
      if (signal?.aborted) return [];
      const data = reliefSheet(swatch(ctx, bitmap, n, spec), sheets[layer], layer);
      if (data) result.push({ layer, data });
    }
    if (result.length) cache.set(sheets, result);
  } catch {
    // Missing atlas, incompatible decoder and cancelled views all keep
    // the already-bound procedural material array.
    return [];
  } finally {
    bitmap?.close();
  }
  return result;
}
