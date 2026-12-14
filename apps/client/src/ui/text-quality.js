// World art remains pixel-perfect at renderer resolution=1. UI text gets a
// separate high-resolution backing texture because the interface is commonly
// scaled to 125–150%. Cap at 4x to keep glyph memory bounded on HiDPI screens.
const dpr = Number(globalThis.devicePixelRatio) || 1;
export const UI_TEXT_RESOLUTION = Math.max(3, Math.min(4, Math.ceil(dpr * 2.5)));

export const UI_FONT_FAMILY = '"Segoe UI Variable Text", "Segoe UI", Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif';
export const UI_MONO_FONT_FAMILY = '"Cascadia Mono", "SFMono-Regular", Consolas, monospace';

// At 1:1, bilinear filtering averages all four texels of a 2× glyph. A 3×
// texture instead samples its middle texel, losing thin strokes and curves.
export const GUMP_TEXT_RESOLUTION = dpr > 1 ? 4 : 2;

// Shards can combine arbitrary text hues and backgrounds. Retain the requested
// ink and put the contrast in a one-pixel outline, including on patterned art.
function linearChannel(byte) {
  const c = byte / 255;
  return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
}

export function gumpTextStroke(rgb) {
  const lightness = .2126 * linearChannel((rgb >> 16) & 255)
    + .7152 * linearChannel((rgb >> 8) & 255) + .0722 * linearChannel(rgb & 255);
  return lightness < .18
    ? { color: 0xfff6de, width: 2.4, join: 'round' }
    : { color: 0x101419, width: 2, join: 'round' };
}
