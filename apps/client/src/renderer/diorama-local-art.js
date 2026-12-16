import { fetchJsonOptional } from '../assets/asset-fetch.js';
import { ORIGINALS_FILE } from '../assets/original-art-index.js';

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
  { layer: 7, ids: [0x245, 0x246, 0x247, 0x248], cols: 2, rows: 2 },
  { layer: 8, ids: [0x71, 0x72, 0x73, 0x74], cols: 3, rows: 3 },
  { layer: 9, ids: [0x16, 0x17, 0x18, 0x19], cols: 3, rows: 3 },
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
          tile.bitmap ?? page,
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
  const structured = layer <= 5;
  const amount = (layer === 1 ? 14 : structured ? 21 : 30) / sd;
  const relief = layer === 4 ? 0.88 : structured ? 0.74 : 0.29;
  for (let i = 0; i < pixels.length; i += 4) {
    const value = (pixels[i] + 2 * pixels[i + 1] + pixels[i + 2]) * 0.25;
    const grain = (value - mean) * amount;
    // Keep pigment from local art, but derive mortar, bevels and board
    // edges from our physical map even for high resolution replacements.
    data[i] = 182 + grain * (layer === 4 ? 0.75 : 1) + (base[i] - 178) * relief;
    data[i + 1] = 165 + grain * (structured ? 0.42 : 0.64) + (base[i + 1] - 160) * (structured ? 0.91 : 0.33);
    // Chroma in BA. Neutral values keep procedural layers colourless.
    data[i + 2] = base[i + 2] + (pixels[i] - pixels[i + 2]) * 1.24;
    data[i + 3] = 255 - Math.max(0, pixels[i + 1] - pixels[i]) * 2.4;
  }
  return new Uint8Array(data.buffer);
}

async function decode(url, signal) {
  const response = await fetch(url, { signal, mode: 'same-origin' });
  if (!response.ok || signal?.aborted || /^text\//i.test(response.headers.get('content-type'))) return;
  const blob = await response.blob();
  if (signal?.aborted || blob.size > 32 * 1024 * 1024) return;
  return globalThis.createImageBitmap(blob);
}

// A replacement can cover several UO IDs. Decode once per distinct file,
// even when it supplies both roof slate and paving. Bad layers do not
// prevent neighbouring layers from using the selected art.
async function fromPack(pack, signal, paint) {
  const files = new Map();
  try {
    const specs = await Promise.all(
      materials.map(async (spec) => {
        const entries = await Promise.all(
          spec.ids.map(async (id) => {
            const path = 'gfxv2/ai4x/hd/texmap/' + id.toString(16).padStart(4, '0') + '.png';
            const entry = await pack.resolve(path).catch(() => null);
            if (
              !entry ||
              !ORIGINALS_FILE.test(entry.file) ||
              ![64, 128].includes(entry.w) ||
              entry.h !== entry.w ||
              entry.scale !== 4 ||
              signal?.aborted
            )
              return;
            if (!files.has(entry.file))
              files.set(
                entry.file,
                decode(entry.file, signal).catch(() => null),
              );
            const bitmap = await files.get(entry.file);
            if (bitmap && bitmap.width === entry.w * 4 && bitmap.height === entry.h * 4)
              return { bitmap, u: 0, v: 0, w: bitmap.width, h: bitmap.height };
          }),
        );
        const tiles = entries.filter(Boolean);
        return {
          ...spec,
          tiles,
          cols: spec.layer === 4 ? spec.cols : Math.min(2, spec.cols),
          rows: spec.layer === 4 ? spec.rows : Math.min(2, spec.rows),
        };
      }),
    );
    for (const spec of specs) if (spec.tiles.length && !signal?.aborted) paint(spec, null, true);
  } finally {
    for (const job of files.values()) (await job)?.close();
  }
}

const cache = new WeakMap();
export async function localArtSheets(sheets, n, signal, atlas, pack) {
  if (!sheets || signal?.aborted || typeof globalThis.createImageBitmap !== 'function') return [];
  const key = pack?.index ?? atlas ?? sheets;
  const prior = cache.get(key);
  if (prior?.sheets === sheets && prior.n === n && prior.revision === key.updatedAt && prior.atlas === atlas &&
      prior.atlasRevision === atlas?.updatedAt && (prior.layers.length === materials.length || prior.until > Date.now())) return prior.layers;
  let bitmap, ctx;
  const ready = new Map();
  function paint(spec, page, original) {
    try {
      if (!ctx) {
        const c = document.createElement('canvas');
        c.width = c.height = n;
        ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.imageSmoothingQuality = 'high';
      }
      const { layer } = spec;
      const data = reliefSheet(swatch(ctx, page, n, spec), sheets[layer], layer);
      if (data) ready.set(layer, { layer, data, original });
    } catch {
      /* decoder or Canvas2D unavailable for this source */
    }
  }
  if (pack?.index) await fromPack(pack, signal, paint).catch(() => {});
  if (ready.size < materials.length && !signal?.aborted)
    try {
      const plan = texmapPlan(
        atlas === undefined ? await fetchJsonOptional('/assets/texmap-atlas.json') : atlas,
      );
      if (plan && [...plan.layers.keys()].some((layer) => !ready.has(layer)) && !signal?.aborted) {
        bitmap = await decode('/assets/texmap-atlas-' + String(plan.page).padStart(2, '0') + '.png', signal);
        if (bitmap && !signal?.aborted)
          for (const [layer, spec] of plan.layers) if (!ready.has(layer)) paint(spec, bitmap, false);
      }
    } catch {
      // The bound procedural sheets remain available offline.
    } finally {
      bitmap?.close();
    }
  if (signal?.aborted) return [];
  const layers = [...ready.values()].sort((a, b) => a.layer - b.layer);
  if (layers.length) cache.set(key, { sheets, n, revision: key.updatedAt, atlas, atlasRevision:atlas?.updatedAt, until:Date.now()+15000, layers });
  return layers;
}
