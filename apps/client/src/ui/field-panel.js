// A purely visual replacement for the nine-patch under a window. The
// native control stays in place for hit testing, paging, focus and drags.
// No sprites from the UI pool are recoloured or reused as decorations.
import { Graphics } from 'pixi.js';

const palettes = {
  night: [0x0b161b, 0x122831, 0x1d4147, 0x765d36, 0xe6be76, 0x65dbca],
  amber: [0x21161b, 0x352125, 0x563034, 0x99623d, 0xf5c580, 0xff9f64],
};
const backgrounds = new Set([0x0a28, 2600, 2620, 3000, 3500, 5054, 5120, 9200, 9250, 9270, 9300, 9350]);

export function panelStyle(gump, control, mode) {
  if (!Object.hasOwn(palettes, mode) || !control?.setFieldPanel) return null;
  if (control.width < 140 || control.height < 80 || control.width > 2048 || control.height > 1536)
    return null;
  if (gump.isServerLayout) {
    // Leave custom art, inset text fields and secondary frames alone.
    if (
      !backgrounds.has(control.gumpId) ||
      control.width < gump.width * 0.78 ||
      control.height < gump.height * 0.78
    )
      return null;
  } else if (control !== gump._bg && control.layoutId !== 'window-background') return null;
  return mode;
}

export function paintFieldPanel(panel, mode, w, h) {
  const [ink, body, band, bronze, gold, gem] = palettes[mode];
  const g = panel ?? new Graphics();
  g.eventMode = 'none';
  g.clear();
  const outline = (d, r, color, alpha = 1) =>
    g.roundRect(d, d, w - 2 * d, h - 2 * d, r).stroke({ color, width: 1, alpha });
  g.roundRect(0.5, 0.5, w - 1, h - 1, 8).fill(ink);
  g.roundRect(4, 4, w - 8, h - 8, 5).fill(body);
  const height = Math.min(54, h * 0.38);
  // A subtle burnished head and foot. Fixed band count keeps the
  // geometry budget independent of a shard's requested panel size.
  for (let i = 0; i < 8; i++) {
    const a = 1 - i / 8;
    g.rect(5, 5 + (i * height) / 8, w - 10, height / 8).fill({ color: band, alpha: 0.82 * a });
    g.rect(5, h - 5 - ((i + 1) * height) / 12, w - 10, height / 12).fill({ color: ink, alpha: 0.64 * a });
  }
  outline(0.5, 8, ink);
  outline(1.5, 7, bronze);
  outline(2.5, 6, gold, 0.57);
  outline(5.5, 4, bronze, 0.54);
  for (const x of [6, w - 6]) {
    const u = x === 6 ? 1 : -1;
    for (const y of [6, h - 6]) {
      const v = y === 6 ? 1 : -1;
      g.moveTo(x, y + 21 * v)
        .lineTo(x, y + 7 * v)
        .lineTo(x + 7 * u, y)
        .lineTo(x + 26 * u, y)
        .stroke({ color: gold, width: 1.15 });
      g.circle(x, y, 1.5).fill(gem);
      g.moveTo(x + 16 * u, y)
        .lineTo(x + 20 * u, y + 2 * v)
        .lineTo(x + 24 * u, y)
        .fill(bronze);
    }
    const y = h / 2;
    g.moveTo(x, y - 14)
      .lineTo(x + 1.6 * u, y - 4)
      .lineTo(x + 1.6 * u, y + 4)
      .lineTo(x, y + 14)
      .stroke({ color: gold, width: 0.9 });
    g.poly([x - 2, y, x, y - 4, x + 2, y, x, y + 4]).fill(gem);
  }
  const x = w / 2,
    y = h - 5;
  g.moveTo(x - 40, y)
    .lineTo(x + 40, y)
    .stroke({ color: gold, width: 1 });
  g.poly([x - 7, y, x, y - 4, x + 7, y, x, y + 4])
    .fill(ink)
    .stroke({ color: gold, width: 1 });
  g.circle(x, y, 1.6).fill(gem);
  return g;
}
