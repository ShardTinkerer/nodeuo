// TopBarGump — pinned compact toolbar of common gump shortcuts.
// Keeps ClassicUO's pinned shortcut strip, with vector icons and wrapping
// rows when the viewport or accessibility scale leaves less horizontal room.
//
// Each button toggles the corresponding gump via the macro:gump bus
// event the GameScene already listens to. Hover modulates the panel
// art alpha + label hue + shows a one-line hotkey tooltip.

import { Gump } from '../gump.js';
import { Control } from '../control.js';
import { Label } from '../controls/label.js';
import { Graphics } from 'pixi.js';
import { bus } from '../../core/event-bus.js';
import { tooltips } from '../../managers/tooltip-manager.js';
import { profile } from '../../managers/profile-manager.js';
import { drawMenuIcon } from '../menu-icons.js';

// `tip` exposes the full action name and its established keyboard shortcut.
const BUTTONS = [
  ['paperdoll', 'Paperdoll', 'Paperdoll  (P)'],
  ['journal',   'Journal',   'Journal    (J)'],
  ['skills',    'Skills',    'Skills     (K)'],
  ['status',    'Status',    'Status     (T)'],
  ['minimap',   'Map',       'Mini map   (M)'],
  ['party',     'Party',     'Party      (R)'],
  ['options',   'Options',   'Options    (O)'],
  ['worldmap',  'WMap',      'World map  (Ctrl+M)'],
  ['chat',      'Chat',      'Channel manager (Ctrl+C)'],
  ['macros',    'Macros',    'Macros     (Ctrl+Y)'],
  ['resources', 'Diag',      'Resource diagnostics (Ctrl+Shift+D)'],
  ['logout',    'Logout',    'Logout'],
];

// Each action keeps a readable caption beside a twelve-pixel pictogram.
const BTN_W = 66;
const BTN_H = 24;
const PAD   = 4;
const COLLAPSED_W = 22;
const TITLE_H = 0;          // no title strip — bar is a thin top stripe

/** A single bar button — Graphics-drawn so adjacent buttons read as
 *  one continuous strip without the 0x098D ribbon's end-cap curls
 *  showing up between every label. CUO's TopBarGump uses Graphics
 *  rects for the same reason. */
class TopBtn extends Control {
  constructor(kind, label, tip) {
    super();
    this.kind = kind;
    this.tip = tip;
    this.width = BTN_W;
    this.height = BTN_H;
    this.acceptMouseInput = true;
    this.keyboardFocusable = true;
    this._gfx = new Graphics();
    this.node.addChild(this._gfx);
    this._icon = drawMenuIcon(new Graphics(), kind);
    this._icon.position.set(5, 6);
    this._icon.alpha = 0.85;
    this.node.addChild(this._icon);
    this._lbl = new Label(label, { fontSize: 11, hue: 0xfff0c0, stroke: true });
    this._lbl.acceptMouseInput = false;
    this.add(this._lbl);
    const textScale = Math.min(1, (BTN_W - 23) / Math.max(1, this._lbl.width),
      (BTN_H - 6) / Math.max(1, this._lbl.height));
    this._lbl.node.scale.set(textScale);
    this._lbl.setPosition(20, Math.round((BTN_H - this._lbl.height * textScale) / 2));
    this._draw(false);
  }
  _draw(hover) {
    this._gfx.clear();
    // Hover = warm brass fill + brighter border; idle = transparent so
    // the bar's 0x0BB9 ribbon shows through.
    if (hover) {
      this._gfx.roundRect(1, 1, BTN_W - 2, BTN_H - 2, 3)
        .fill({ color: 0x6a4a18, alpha: 0.85 })
        .stroke({ width: 1, color: 0xc59533, alpha: 1 });
    } else {
      this._gfx.roundRect(1, 1, BTN_W - 2, BTN_H - 2, 3)
        .fill({ color: 0x000000, alpha: 0 });
    }
  }
  onMouseEnter(e) {
    this._draw(true);
    this._lbl?.setHue?.(0xfff070);
    this._icon.alpha = 1;
    if (this.tip) tooltips.showText(e.global.x, e.global.y, this.tip);
  }
  onMouseLeave() {
    this._draw(false);
    this._lbl?.setHue?.(0xfff0c0);
    this._icon.alpha = 0.85;
    tooltips.hide();
  }
  onClick() { bus.emit('macro:gump', { kind: this.kind }); }
}

/** Minimise / maximise chevron — same Graphics styling as TopBtn so
 *  the leftmost cell blends with the button strip instead of looking
 *  like a separate ribbon. */
class CollapseBtn extends Control {
  constructor(onToggle) {
    super();
    this.width = COLLAPSED_W;
    this.height = BTN_H;
    this.acceptMouseInput = true;
    this.keyboardFocusable = true;
    this._onToggle = onToggle;
    this._gfx = new Graphics();
    this.node.addChild(this._gfx);
    this._lbl = new Label('«', { fontSize: 13, hue: 0xfff0c0, stroke: true });
    this._lbl.acceptMouseInput = false;
    this.add(this._lbl);
    this._centerLabel();
    this._draw(false);
  }
  setCollapsed(yes) {
    this._lbl.setText(yes ? '»' : '«');
    this._centerLabel();
  }
  _centerLabel() {
    this._lbl.setPosition(Math.round((this.width - this._lbl.width) / 2),
      Math.round((BTN_H - this._lbl.height) / 2));
  }
  _draw(hover) {
    this._gfx.clear();
    if (hover) {
      this._gfx.roundRect(1, 1, this.width - 2, BTN_H - 2, 3)
        .fill({ color: 0x6a4a18, alpha: 0.85 })
        .stroke({ width: 1, color: 0xc59533 });
    }
  }
  onMouseEnter() { this._draw(true); this._lbl?.setHue?.(0xfff070); }
  onMouseLeave() { this._draw(false); this._lbl?.setHue?.(0xfff0c0); }
  onClick() { this._onToggle?.(); }
}

export class TopBarGump extends Gump {
  constructor(x = 8, y = 4) {
    super();
    // The top bar is pinned-by-default — RMB on it should NOT close
    // it (that would be a footgun every time the user wanted to RMB
    // an entity behind it). Use the chevron to minimise instead.
    this.canCloseWithRMB = false;
    this._collapsed = false;
    this._fullW  = COLLAPSED_W + PAD + BUTTONS.length * (BTN_W + PAD) + PAD;
    this._fullH  = BTN_H + PAD * 2 + TITLE_H;
    this._narrowW = COLLAPSED_W + PAD * 2;
    this.setPosition(x, y);
    this.setSize(this._fullW, this._fullH);

    // Continuous bar background — Graphics rounded rect. We used to
    // stretch the 0x0BB9 UO ribbon over the full bar AND mount per-
    // button 0x098D ribbons on top, which produced ribbon end-cap
    // curls between every button label. Replacing them with a single dark-brass strip + per-
    // button hover-only highlight removes the visual fragmentation.
    this._chrome = new Graphics();
    this.node.addChild(this._chrome);
    this._paintChrome();
    // Drag handle: a transparent Control sitting on top of the strip
    // so the WHOLE bar is grabbable, not just a ribbon edge.
    const drag = new Control();
    drag.width = this._fullW;
    drag.height = this._fullH;
    drag.acceptMouseInput = true;
    drag.isDragHandle = true;
    this.add(drag);
    this._dragHandle = drag;

    // Collapse / expand chevron at the very left.
    this._collapse = new CollapseBtn(() => this._toggle());
    this._collapse.setPosition(PAD, PAD);
    this.add(this._collapse);

    // Icon button row.
    /** @type {TopBtn[]} */
    this._btns = [];
    let cx = COLLAPSED_W + PAD * 2;
    for (const [kind, label, tip] of BUTTONS) {
      const b = new TopBtn(kind, label, tip);
      b.setPosition(cx, PAD);
      this.add(b);
      this._btns.push(b);
      cx += BTN_W + PAD;
    }
    this._layoutButtons();
    this._layoutUnsubs = [
      bus.on('ui:viewport-resized', () => this._layoutButtons()),
      bus.on('profile:changed', ({ path } = {}) => { if (path === 'ui.scale') this._layoutButtons(); }),
      bus.on('profile:bound', () => this._layoutButtons()),
      bus.on('profile:reset', () => this._layoutButtons()),
    ];
  }

  get type() { return 'topbar'; }

  _layoutButtons() {
    const scale = this._uiManager?.scale || Number(profile.get('ui.scale')) || 1.25;
    const available = (globalThis.innerWidth || 1024) / scale - Math.max(0, this.x) - PAD * 2;
    const columns = Math.max(1, Math.min(BUTTONS.length,
      Math.floor((available - COLLAPSED_W - PAD * 2) / (BTN_W + PAD))));
    const rows = Math.ceil(BUTTONS.length / columns);
    this._fullW = COLLAPSED_W + PAD * 2 + columns * (BTN_W + PAD);
    this._fullH = rows * (BTN_H + PAD) + PAD;
    this._btns.forEach((button, i) => button.setPosition(
      COLLAPSED_W + PAD * 2 + (i % columns) * (BTN_W + PAD),
      PAD + Math.floor(i / columns) * (BTN_H + PAD),
    ));
    this._applyBarSize();
  }

  _applyBarSize() {
    const w = this._collapsed ? this._narrowW : this._fullW;
    const h = this._collapsed ? BTN_H + PAD * 2 : this._fullH;
    this.setSize(w, h);
    this._dragHandle?.setSize(w, h);
    this._paintChrome();
  }

  _paintChrome() {
    const w = this._collapsed ? this._narrowW : this._fullW;
    const h = this._collapsed ? BTN_H + PAD * 2 : this._fullH;
    this._chrome.clear();
    this._chrome
      .roundRect(0, 0, w, h, 3)
      .fill({ color: 0x261810, alpha: 0.92 })
      .stroke({ width: 1, color: 0x6a4a18, alpha: 0.95 });
  }

  _toggle() {
    this._collapsed = !this._collapsed;
    this._applyBarSize();
    for (const b of this._btns) b.node.visible = !this._collapsed;
    this._collapse.setCollapsed(this._collapsed);
  }

  dispose() {
    for (const unsubscribe of this._layoutUnsubs ?? []) unsubscribe();
    this._layoutUnsubs = [];
    super.dispose();
  }
}
