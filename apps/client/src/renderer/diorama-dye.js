// Hues are one-based 32-sample ramps. The range in hues.mul is metadata,
// not a substitute for the painted samples (notably for special hues).
// Read Pixi's already-loaded source once, only when 3D needs a dyed item.
const ramps = new WeakMap();
function lookup(texture) {
  const image = texture?.source?.resource;
  if (!image || typeof image !== 'object') return;
  if (ramps.has(image)) return ramps.get(image);
  let palette;
  try {
    if (image.width !== 32 || !image.height || image.height > 16384) return;
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, 32, image.height).data;
    palette = new Uint32Array(image.height);
    for (let i = 0; i < image.height; i++) {
      const p = (i * 32 + 24) * 4;
      palette[i] = (pixels[p] << 16) | (pixels[p + 1] << 8) | pixels[p + 2];
    }
  } catch {
    // A worker, an unavailable canvas or a restricted texture can still
    // use the metadata supplied by the shard.
  }
  ramps.set(image, palette);
  return palette;
}

export function swatch(assets, hue) {
  const i = (hue & 0x3fff) - 1;
  if (i < 0) return;
  const sampled = lookup(assets?.huesTexture)?.[i];
  if (sampled != null) return sampled;
  const table = assets?.huesMeta?.hues?.[i];
  if (!table?.tableEnd) return;
  const channel = (shift) => {
    const low = ((table.tableStart ?? 0) >> shift) & 31,
      high = (table.tableEnd >> shift) & 31;
    return Math.round(((low * 0.2 + high * 0.8) * 255) / 31);
  };
  return (channel(10) << 16) | (channel(5) << 8) | channel(0);
}

// A published hue-specific override is an explicit exception. All other
// mappings inherit the actual item's or creature's dye, including black.
export function liveDye(record, subject) {
  if (record.variant === 'hue' || !(subject.hue & 0x3fff)) return;
  return subject.color;
}
export function multiplyColor(base, tint) {
  const c = (k) => Math.round((((base >> k) & 255) * ((tint >> k) & 255)) / 255);
  return (c(16) << 16) | (c(8) << 8) | c(0);
}

const unit = (x) => Math.max(0, Math.min(1, x));
const dominant = new WeakMap();
// A metal clasp normally keeps its colour. A metal elemental is itself
// made of metal. Classify the full mesh once, then reuse it at both LODs.
export function bodyFinish(mesh) {
  if (!mesh.rig.surfaces) return -2;
  if (dominant.has(mesh)) return dominant.get(mesh);
  const surfaces = mesh.rig.surfaces,
    counts = new Uint32Array(28);
  for (const id of surfaces) counts[id]++;
  let main = -2,
    limit = surfaces.length * 0.36;
  for (const id of [26, 27, 16, 18, 3, 1])
    if (counts[id] > limit) {
      main = id;
      limit = counts[id];
    }
  dominant.set(mesh, main);
  return main;
}

// Mirrors the shader's luminance dye in diorama-shaders. Dark outlines,
// catchlights and undyed fittings keep their value as the color changes.
export function dyePaint(rgb, dye, partial = false, surface = -1, main = -2) {
  if (dye == null) return rgb;
  if (main !== surface && (surface === 1 || surface === 18 || surface === 16 || surface === 3)) return rgb;
  if ((main === 26 || main === 27) && (surface === 0 || surface === 17)) return rgb;
  const r = rgb >> 16,
    g = (rgb >> 8) & 255,
    b = rgb & 255;
  const peak = Math.max(r, g, b);
  if (partial && peak - Math.min(r, g, b) > 10) return rgb;
  const value = (peak * 0.44 + r * 0.15 + g * 0.32 + b * 0.09) / 255;
  const strength = unit((value - 0.035) * 12) * (surface === 0 ? unit((1 - value) * 6) : 1);
  const c = (k) => {
    const a = (rgb >> k) & 255;
    const paint = ((dye >> k) & 255) * (0.26 + value * 1.12) + value * value * 18;
    return Math.min(255, Math.round(a + (paint - a) * strength));
  };
  return (c(16) << 16) | (c(8) << 8) | c(0);
}
