// The menu lives at the front of the owning gump. A popup inside the
// 22px head would be clipped by its hit test and by later sibling controls.
import { Graphics, Text } from 'pixi.js';
import { Control } from '../control.js';
import { CroppedText } from './cropped-text.js';
import { ScrollArea } from './scroll-area.js';
import { UI_FONT_FAMILY, UI_TEXT_RESOLUTION } from '../text-quality.js';

export class Combobox extends Control {
  /** Accept plain values or labelled items with stable numeric/string ids. */
  constructor({ values = [], items, value, width = 160, height = 22, onChange = null } = {}) {
    super();
    this._labels = new Map(items?.map(item => [item.id, item.label]));
    this._values = items ? items.map(item => item.id) : values.slice();
    this._value = value == null || value === '' ? this._values[0] ?? '' : value;
    this.onChange = onChange;
    this.width = width;
    this.height = height;
    this.keyboardFocusable = this.activateOnLeftClick = true;

    this._head = new Graphics();
    this.node.addChild(this._head);
    this._headText = this.add(new CroppedText(this._caption(this._value), {
      width: width - 25, height, fontSize: 12, hue: 0xfff0c0,
    }));
    this._alignText();
    this._arrow = new Text({
      text: '▼',
      style: { fill: 0xfff0c0, fontSize: 10, fontFamily: UI_FONT_FAMILY, fontWeight: 700 },
      resolution: UI_TEXT_RESOLUTION, roundPixels: true,
    });
    this._arrow.position.set(width - 16, Math.floor((height - this._arrow.height) / 2));
    this.node.addChild(this._arrow);

    this._popup = null;
    this._draw(false);
  }

  get value() { return this._value; }
  _caption(value) { return String(this._labels.get(value) ?? value); }
  _alignText() {
    this._headText.setPosition(7, Math.max(0, Math.floor((this.height - this._headText._label.height) / 2)));
  }

  _draw(open) {
    this._head.clear();
    this._head.roundRect(.5, .5, this.width - 1, this.height - 1, 2)
      .fill(open ? 0x21413f : 0x142633)
      .stroke({ width: 1, color: open ? 0x79c6ae : 0x887148 });
  }

  setValue(v, { silent = false } = {}) {
    if (this._value === v) return;
    this._value = v;
    this._headText.setText(this._caption(v));
    this._alignText();
    if (!silent) this.onChange?.(v);
  }

  setValues(values) {
    this._closePopup();
    this._values = values.slice();
    if (!this._values.includes(this._value)) {
      this.setValue(this._values[0] ?? '', { silent: true });
    }
  }

  onClick(button = 0) {
    if (button !== 0 || !this._values.length) return;
    if (this._popup) this._closePopup();
    else this._openPopup();
  }

  onKeyDown(event) {
    if (!this._values.length) return;
    const index = this._values.indexOf(this._value);
    const last = this._values.length - 1;
    const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: last }[event.key];
    if (!Number.isInteger(next)) return;
    event.preventDefault();
    this._closePopup();
    this.setValue(this._values[Math.max(0, Math.min(last, next))]);
  }

  _openPopup() {
    let root = this, x = 0, y = 0;
    while (root.parent) {
      x += root.x;
      y += root.y;
      root = root.parent;
      if (root instanceof ScrollArea) y -= root.scrollY;
    }
    const below = root.height - y - this.height - 1;
    const wanted = Math.min(9, this._values.length) * this.height;
    const above = wanted > below && y - 1 > below;
    const room = above ? y - 1 : below;
    const height = Math.min(wanted, Math.max(1, Math.floor(room / this.height)) * this.height);
    const popup = new PopupList({ width: this.width, height, rowHeight: this.height,
      labels: this._values.map(value => this._caption(value)), selected: this._values.indexOf(this._value),
      onPick: index => {
        this._closePopup();
        this.setValue(this._values[index]);
      } });
    popup.setPosition(Math.max(0, Math.min(x, root.width - popup.width)),
      Math.max(0, Math.min(above ? y - height - 1 : y + this.height + 1, root.height - height)));
    this._popup = root.add(popup);
    this._draw(true);

    const outside = event => {
      let control = root._uiManager?.pickAtScreen(event.clientX, event.clientY)?.control;
      while (control) {
        if (control === this || control === popup) return;
        control = control.parent;
      }
      this._closePopup();
    };
    const dismiss = event => {
      if (event.key !== 'Escape' && event.key !== 'Tab') return;
      this._closePopup();
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    globalThis.window?.addEventListener('mousedown', outside, true);
    globalThis.window?.addEventListener('wheel', outside, true);
    globalThis.window?.addEventListener('keydown', dismiss, true);
    this._detach = () => {
      globalThis.window?.removeEventListener('mousedown', outside, true);
      globalThis.window?.removeEventListener('wheel', outside, true);
      globalThis.window?.removeEventListener('keydown', dismiss, true);
    };
  }

  _closePopup() {
    if (!this._popup) return;
    this._detach?.();
    this._detach = null;
    if (!this._popup.node.destroyed) this._popup.dispose();
    this._popup = null;
    this._draw(false);
  }

  dispose() { this._closePopup(); super.dispose(); }
}

class PopupList extends ScrollArea {
  constructor({ labels, selected, width, height, rowHeight, onPick }) {
    super({ width, height, contentHeight: labels.length * rowHeight, autoHideScrollbar: true });
    const panel = new Graphics().roundRect(0, 0, width, height, 2)
      .fill(0x0d191e).stroke({ width: 1, color: 0x887148 });
    this.node.addChildAt(panel, 0);
    this.beginBulkUpdate();
    labels.forEach((text, index) => {
      const row = new PopupRow(text, this.contentWidth, rowHeight, index === selected, () => onPick(index));
      row.setPosition(0, index * rowHeight);
      this.add(row);
    });
    this.endBulkUpdate();
    this.scrollTo((selected + 1) * rowHeight - height);
  }

  _viewportW() { return this._maxScroll() ? super._viewportW() : this.width; }
}

class PopupRow extends Control {
  constructor(text, width, height, selected, pick) {
    super();
    this.width = width;
    this.height = height;
    this.activateOnLeftClick = true;
    this._bg = new Graphics().rect(0, 0, width, height).fill(selected ? 0x21413f : 0x2a3450);
    this.node.addChild(this._bg);
    this._selected = selected;
    this.onMouseLeave();
    const label = this.add(new CroppedText(text, { width: width - 12, height, fontSize: 12,
      hue: selected ? 0x9fe5ca : 0xfff0c0 }));
    label.setPosition(6, Math.max(0, Math.floor((height - label._label.height) / 2)));
    this.onClick = pick;
  }

  onMouseEnter() { this._bg.visible = true; }
  onMouseLeave() { this._bg.visible = this._selected; }
}
