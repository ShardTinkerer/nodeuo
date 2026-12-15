import { Button } from './button.js';
import { paperdollSymbol } from './paperdoll-symbols.js';
import { tooltips } from '../../managers/tooltip-manager.js';

/** Reuse the standard button's keyboard, press and hover events. */
export class PaperdollAction extends Button {
  constructor({ symbol, tooltip, quiet = false, captionSize, ...options }) {
    super({ ...options, appearance: 'originals', flat: true });
    if (captionSize) {
      this._label.style = this._label.style.clone();
      this._label.style.fontSize = captionSize;
    }
    this.quiet = quiet;
    this.tooltip = tooltip;
    this.symbol = symbol;
    this._draw();
  }

  _draw() {
    super._draw();
    if (!this.symbol) return;
    const active = this.selected;
    const hover = this._hovered && this.enabled;
    const war = this.symbol === 'peace' && active;
    const key = war ? 'blade' : this.symbol;
    const size = key === 'virtue' ? 22 : 16;
    if (this._currentSymbol !== key) {
      this._currentSymbol = key;
      this._mark?.destroy();
      this._mark = paperdollSymbol(key, size);
      this._wrap.addChild(this._mark);
    }
    const w = this.width, h = this.height;
    const accent = war || key === 'logout' ? 0xdf9281 : active || key === 'peace' ? 0x65c5ae : 0xd3ad75;
    const edge = active || hover ? accent : 0x6d5e43;
    const g = this._flatFace.clear();
    if (!this.quiet || hover || active) {
      g.roundRect(.5, .5, w - 1, h - 1, 4)
        .fill(this._pressed ? 0x0d1518 : war ? 0x482623 : hover ? 0x28413e : active ? 0x173b38 : 0x1b2b2e)
        .stroke({ width: 1, color: edge });
      g.moveTo(4, 2).lineTo(w - 4, 2).stroke({ width: 1, color: 0xf3ddad, alpha: this._pressed ? 0 : .12 });
    }
    const offset = this._pressed ? 1 : 0;
    const text = this._label;
    if (text.text && text.width > w - size - 13) text.scale.set((w - size - 13) / text.width);
    const left = Math.round((w - size - (text.text ? 5 + text.width : 0)) / 2);
    this._mark.position.set(left + offset, Math.round((h - size) / 2) + offset);
    this._mark.tint = hover ? 0xffe6b2 : accent;
    this._mark.alpha = this.enabled ? 1 : .4;
    text.x = Math.round(left + size + 5 + text.width / 2) + offset;
  }

  onMouseEnter(event) {
    super.onMouseEnter();
    if (this.tooltip && event) tooltips.showText(event.clientX, event.clientY, this.tooltip);
  }
  onMouseLeave() {
    super.onMouseLeave();
    if (this.tooltip) tooltips.scheduleHide(80);
  }

  dispose() {
    if (this.tooltip && this._hovered) tooltips.scheduleHide(0);
    super.dispose();
  }
}
