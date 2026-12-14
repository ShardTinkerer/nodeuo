// Private controls for the journal and preferences. Keep the native
// nine-slice edge, and use the same inset and keyline in both windows.
import { Graphics } from 'pixi.js';
import { Control } from '../control.js';
import { Label } from '../controls/label.js';
import { TextInput } from '../controls/text-input.js';

export const IVORY = 0xf1dfbf;
export const BRASS = 0xad8954;
export const GOLD = 0xe6bf80;
export const INK = 0x111c21;
export const JADE = 0x65c5ae;
export const MUTED = 0xabb7b5;
export const SERIF = 'Georgia, serif';

export function caption(text, fontSize = 13, hue = IVORY, extra = {}) {
  return new Label(text, { fontSize, hue, ...extra });
}

export function visible(control, value) {
  control.visible = control.node.visible = !!value;
}

export function diamond(g, x, y, r, color = BRASS) {
  g.poly([x, y - r, x + r, y, x, y + r, x - r, y]).fill(color);
}

export function rule(g, x, y, x2, color = BRASS, alpha = .5) {
  g.moveTo(x, y + .5).lineTo(x2, y + .5).stroke({ width: 1, color, alpha });
}

export function folio(window, title) {
  visible(window._title, false);
  const surface = new Graphics();
  window.node.addChildAt(surface, 1);
  const heading = caption(title, 23, IVORY, { font: SERIF, fontWeight: 600 });
  heading.isDragHandle = heading.acceptMouseInput = true;
  window.addContent(heading, 50, 16);
  return surface;
}

export function drawFolio(g, w, h, header, footer) {
  g.clear().roundRect(6, 6, w - 12, h - 12, 4)
    .fill({ color: INK, alpha: .96 }).stroke({ color: BRASS, width: 1 });
  g.rect(8, 8, w - 16, header - 8).fill({ color: 0x1d3436, alpha: .75 });
  g.rect(8, h - footer, w - 16, footer - 8).fill({ color: 0x080f12, alpha: .72 });
  for (const y of [header, h - footer]) {
    rule(g, 9, y, w - 9);
    diamond(g, 13, y, 2.5);
    diamond(g, w - 13, y, 2.5);
  }
  for (const x of [12, w - 12]) {
    for (const y of [12, h - 12]) g.circle(x, y, 1.4).fill(BRASS);
  }
}

export function drawQuill(g, x, y) {
  g.poly([x + 2, y + 18, x + 5, y + 9, x + 10, y + 4, x + 20, y, x + 17, y + 8,
    x + 13, y + 10, x + 16, y + 10, x + 10, y + 16]).fill(GOLD);
  g.moveTo(x + 2, y + 19).lineTo(x + 16, y + 4).stroke({ color: INK, width: 1.4 });
  g.moveTo(x, y + 21).lineTo(x + 6, y + 14).stroke({ color: GOLD, width: 1.6 });
  rule(g, x + 7, y + 20, x + 22, GOLD, .8);
}

export class FolioButton extends Control {
  constructor(label, width, onClick, { height = 26, plain = false, hue = IVORY, size = 12 } = {}) {
    super();
    this.keyboardFocusable = true;
    this.width = width;
    this.height = height;
    this._plain = plain;
    this._action = onClick;
    this._hue = hue;
    this._gfx = new Graphics();
    this.node.addChild(this._gfx);
    this._lbl = this.add(caption(label, size, hue, { fontWeight: 600 }));
    this.setLabel(label);
  }

  setLabel(text) {
    this._lbl.setText(text);
    this._lbl.node.scale.x = Math.min(1, (this.width - 6) / Math.max(1, this._lbl.width));
    this._lbl.setPosition(Math.round((this.width - this._lbl.width * this._lbl.node.scale.x) / 2),
      Math.round((this.height - this._lbl.height) / 2));
    this._paint();
  }

  setActive(value) { this._active = !!value; this._paint(); }
  onMouseEnter() { this._hover = true; this._paint(); }
  onMouseLeave() { this._hover = false; this._paint(); }
  onClick(button = 0) { if (button === 0) this._action?.(); }

  _paint() {
    if (this._gfx.destroyed) return;
    const g = this._gfx.clear();
    const active = this._active;
    const lit = active || this._hover;
    if (!this._plain || lit) {
      g.roundRect(.5, .5, this.width - 1, this.height - 1, 3)
        .fill(active ? 0x1f4742 : lit ? 0x304244 : 0x1c2a2d)
        .stroke({ color: active ? 0x528879 : BRASS, width: 1, alpha: lit ? .9 : .53 });
      rule(g, 4, 2, this.width - 4, IVORY, .11);
    }
    this._lbl.setHue(active ? 0x9ae6ce : this._hover ? GOLD : this._hue);
  }
}

// The standard input owns editing and focus. This variant synchronises the
// horizontal offset and caret with the actual proportional glyph widths.
export class FolioInput extends TextInput {
  constructor(width, placeholder, text = '', maxLength = 100) {
    super({ width, text, placeholder, height: 28, hue: IVORY, fontSize: 13,
      placeholderHue: 0x9ba9a5, maxLength });
  }

  resize(width) { this.setSize(width, this.height); this._draw(); }
  onFocus() { this._focused = true; this._drawCaret(); }
  onBlur() { this._focused = false; this._drawCaret(); }

  _drawCaret() {
    const prefix = this._value.slice(0, this._caretPos);
    const before = this._text.text;
    this._text.text = prefix;
    const caret = prefix ? this._text.width : 0;
    this._text.text = before;
    const offset = Math.max(0, Math.round(caret - this.width + 16));
    this._text.position.x = 7 - offset;
    this._placeholderTxt.position.x = 7;
    this._caret.clear();
    if (this._focused && this._caretVisible) {
      this._caret.rect(7 + caret - offset, 6, 1, 16).fill(IVORY);
    }
  }
}
