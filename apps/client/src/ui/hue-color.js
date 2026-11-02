import { assets } from '../assets/asset-manager.js';

/** Context-menu replacement colours are A1-R5-G5-B5 values, not hue IDs. */
export function color16ToRgb(color) {
  const r5 = (color >>> 10) & 0x1f;
  const g5 = (color >>> 5) & 0x1f;
  const b5 = color & 0x1f;
  return (((r5 << 3) | (r5 >>> 2)) << 16)
    | (((g5 << 3) | (g5 >>> 2)) << 8)
    | ((b5 << 3) | (b5 >>> 2));
}

/** Classic UO text uses the bright end of the indexed hues.mul palette. */
export function paletteHueToRgb(hue) {
  if (hue <= 0) return 0xfff0c0;
  if ((hue | 0) === 0x7fff) return 0xffffff;
  const index = ((hue | 0) & 0x3fff) - 1;
  const entry = assets.huesMeta?.hues?.[index];
  const color16 = entry?.tableEnd || entry?.tableStart;
  if (Number.isFinite(color16) && color16 > 0) {
    return color16ToRgb(color16);
  }
  return 0xfff0c0;
}
