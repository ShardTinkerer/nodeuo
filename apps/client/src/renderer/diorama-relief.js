// Last resort for unrecognised shard art. Reconstruct a bevelled solid
// from bands of the cached sprite without a second atlas download, GPU
// readback or a copy of the user's graphics in the project.
import { FLAG_INTERNAL } from '../shared/tiledata-flags.js';
import { staticArtEntry } from '../shared/tiledata.js';
import { rig, tint } from './diorama-craft.js';

const cache = new WeakMap();
const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));
export function silhouette(pixels, width, height) {
  const bands = [];
  for (let y = height - 1; y >= 0; y--) {
    let l = width,
      r = -1,
      red = 0,
      green = 0,
      blue = 0,
      n = 0;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (pixels[i + 3] < 64) continue;
      l = Math.min(l, x);
      r = x;
      red += pixels[i];
      green += pixels[i + 1];
      blue += pixels[i + 2];
      n++;
    }
    if (!n) continue;
    bands.push({
      u: ((l + r + 1 - width) / width) * 0.5,
      w: (r + 1 - l) / width,
      c: (Math.round(red / n) << 16) | (Math.round(green / n) << 8) | Math.round(blue / n),
    });
  }
  return bands;
}
let context;
function profile(tex) {
  if (!tex?.frame || typeof document === 'undefined') return null;
  if (cache.has(tex)) return cache.get(tex);
  const { x, y, width, height } = tex.frame,
    d = tex.source?.resolution || 1;
  let bands = null;
  try {
    if (!context) {
      const canvas = document.createElement('canvas');
      canvas.width = 16;
      canvas.height = 10;
      context = canvas.getContext('2d', { willReadFrequently: true });
    }
    context.clearRect(0, 0, 16, 10);
    context.drawImage(tex.source.resource, x * d, y * d, width * d, height * d, 0, 0, 16, 10);
    bands = silhouette(context.getImageData(0, 0, 16, 10).data, 16, 10);
  } catch {
    /* KTX-only pages have no CPU surface. Use the tile's bounds. */
  }
  cache.set(tex, bands);
  return bands;
}
export function unnamedArt(assets, id) {
  const meta = staticArtEntry(assets.staticAtlas, id);
  return meta?.w > 1 && meta?.h > 1;
}
export function eligible(o) {
  return (
    !!(o.serial || o.name || o.unnamed) &&
    !(o.flags & FLAG_INTERNAL) &&
    !/^no\s*draw|^invisible|^unused|^blank$|^light$|^marker$|^sparkle|^effect|^teleport location|^hover over/.test(
      o.name,
    )
  );
}

export function prepareReliefs(items, assets) {
  if (!items?.length) return [];
  const styles = new Map(),
    output = [];
  for (const o of items) {
    if (!styles.has(o.id)) {
      const tex = assets?.staticTextureSync?.(o.id);
      const meta = staticArtEntry(assets?.staticAtlas, o.id);
      const width = tex?.frame?.width || meta?.w || 23,
        height = tex?.frame?.height || meta?.h || 22;
      const bands = profile(tex);
      styles.set(o.id, {
        w: clamp(width / 55, 0.125, 0.926),
        h: clamp(o.height > 1 ? o.height / 7 : height / 96, 0.065, 2.88),
        bands,
      });
    }
    const style = styles.get(o.id);
    if (style.bands?.length === 0 && !o.serial) continue;
    output.push({ o, style });
  }
  return output;
}
export function drawRelief(g, { o, style: { w, h, bands } }) {
  const pos = o.display ?? o;
  const { taper, block, oval } = rig(g, pos.x, pos.y + 0.009, pos.z, o.id % 2 ? Math.PI / 2 : 0);
  const name = o.name ?? '';
  if (!bands?.length) {
    const c =
      o.color ??
      (/iron|metal|silver|steel/.test(name)
        ? 0x858b88
        : /gold|treasure|brass/.test(name)
          ? 0xdeae57
          : /stone|block|statue/.test(name)
            ? 0x786e62
            : 0x986842);
    if (/tile|design|floor|patch|stain|water|edge/.test(name)) block(0, 0.005, 0, 0.996, 0.016, 0.996, c, 11);
    else if (/wood|block|plank|stone|bench|bar |timber|plaster|slab/.test(name))
      block(0, 0, 0, w, h, w * 0.66, c, /wood|timber|plank/.test(name) ? 3 : 4);
    else {
      oval(0, h * 0.5, 0, w * 0.5, h * 0.5, w * 0.331, c, 15, 6);
      if (o.serial)
        taper(0, h * 0.29, 0, w * 0.507, w * 0.341, w * 0.497, w * 0.334, h * 0.086, tint(c, 1.42), 16, 6);
    }
    return;
  }
  for (let i = 0; i < bands.length; i++) {
    const a = bands[i],
      b = bands[i + 1] ?? a;
    const c = o.color == null ? a.c : tint(o.color, 0.44 + ((a.c >> 8) & 255) * 0.0046);
    const depth = clamp((w * 0.39) / h, 0.17, 0.73);
    taper(
      a.u * w,
      (i * h) / bands.length,
      0,
      a.w * w * 0.5,
      a.w * w * depth,
      b.w * w * 0.5,
      b.w * w * depth,
      h / bands.length,
      c,
      15,
      6,
      (b.u - a.u) * w,
      0,
      i === bands.length - 1 ? 1 : 0,
    );
  }
}
