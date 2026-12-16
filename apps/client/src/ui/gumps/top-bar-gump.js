// A collapsible strip of gump shortcuts. Commands go through the same
// macro bus as their keyboard equivalents, including on third-party shards.
import { Graphics } from 'pixi.js';
import { Gump, readGumpPosition } from '../gump.js';
import { Control } from '../control.js';
import { Label } from '../controls/label.js';
import { UI_FONT_FAMILY } from '../text-quality.js';
import { bus } from '../../core/event-bus.js';
import { camera } from '../../renderer/camera.js';
import { profile } from '../../managers/profile-manager.js';
import { clientGumpDefinitions } from '../../managers/client-gump-definitions.js';
import { tooltips } from '../../managers/tooltip-manager.js';
import { drawMenuIcon } from '../menu-icons.js';
import { BRASS, IVORY, JADE, paintHudFrame, fitHud, fitHudLabel, hudViewport, watchHudLayout } from './hud-frame.js';

const BUTTONS = [
  ['paperdoll', 'Paperdoll', 'Paperdoll (P)'],
  ['journal',   'Journal',   'Journal (J)'],
  ['skills',    'Skills',    'Skills (K)'],
  ['status',    'Status',    'Status (T)'],
  ['minimap',   'Map',       'Minimap (M)'],
  ['party',     'Party',     'Party (R)'],
  ['options',   'Options',   'Options (O)'],
  ['worldmap',  'Atlas',     'World map (Alt+M)'],
  ['folio',     'Folio',     'Traveler’s folio · gear, memories, reader and themes (Alt+Shift+F)'],
  ['field',     'Field',     '2D field kit · camera, pack, outfits and effects (Alt+Shift+2)'],
  ['chat',      'Chat',      'Channel manager (Ctrl+Shift+C)'],
  ['macros',    'Macros',    'Macro manager'],
  ['resources', 'System',    'Resource diagnostics (Ctrl+Shift+D)'],
  ['logout',    'Logout',    'Logout'],
];

const BTN_W = 74;
const FIRST_COL_EXTRA = 8; // Keep Paperdoll at the same text size as its neighbours.
const BTN_H = 25;
const PAD = 5;
const GRIP = 24;
// The viewport frame and zoom controls are in screen pixels. Gump positions
// and button widths are in scaled UI units.
export const TOP_INSET = 8;
export const ZOOM_STRIP = TOP_INSET + 26 * 2 + 6;

class TopBtn extends Control {
  constructor(kind, label, tip) {
    super();
    this.kind = kind;
    this.setLayoutId('action-' + kind);
    this.tip = tip;
    this.keyboardFocusable = true;
    this.activateOnLeftClick = true;
    this._gfx = new Graphics();
    this.node.addChild(this._gfx);
    this._icon = kind === 'resources'
      ? new Graphics().moveTo(0, 7).lineTo(3, 7).lineTo(5, 1).lineTo(8, 11)
        .lineTo(10, 7).lineTo(12, 7).stroke({ width: 1.3, color: 0xd1ad68, join: 'round' })
      : drawMenuIcon(new Graphics(), kind);
    this._icon.scale.set(1.13);
    this.node.addChild(this._icon);
    this._lbl = this.add(new Label(label, {
      font: UI_FONT_FAMILY, fontSize: 13, fontWeight: 600, hue: IVORY,
    }));
    this._lbl.setLayoutId('label-' + kind);
    this._hover = this._active = false;
  }
  layout(width) {
    if (this.width === width) return;
    this.setSize(width, BTN_H);
    fitHudLabel(this._lbl, 22, 3, width - 26, BTN_H - 6, 'left');
    const groupWidth = 18 + Math.min(this._lbl.width, width - 26);
    const left = Math.round((width - groupWidth) / 2);
    this._icon.position.set(left, 6);
    this._lbl.setPosition(left + 18, this._lbl.y);
    this._draw();
  }
  setActive(value) {
    if (this._active === value) return;
    this._active = value;
    this._draw();
  }
  _draw() {
    const g = this._gfx.clear();
    if (this._active || this._hover) {
      g.roundRect(2, 0, this.width - 4, BTN_H, 3)
        .fill(this._hover ? 0x254942 : 0x193631)
        .stroke({ width: 1, color: this._hover ? BRASS : 0x39685c });
    }
    if (this._active) g.rect(12, BTN_H - 1, this.width - 24, 1.5).fill(JADE);
    this._lbl.setHue(this._hover ? 0xfff1cf : this._active ? 0xa2e9cf : IVORY);
  }
  onMouseEnter(e) {
    this._hover = true;
    this._draw();
    tooltips.showText(e.global.x, e.global.y, this.tip);
  }
  onMouseLeave() {
    this._hover = false;
    this._draw();
    tooltips.hide();
  }
  onClick(btn = 0) {
    if (btn !== 0) return;
    tooltips.hide();
    bus.emit('macro:gump', { kind: this.kind });
  }
}

class CollapseBtn extends Control {
  constructor(onToggle) {
    super();
    this.setSize(GRIP, BTN_H);
    this.keyboardFocusable = true;
    this.activateOnLeftClick = true;
    this._onToggle = onToggle;
    this._gfx = new Graphics();
    this.node.addChild(this._gfx);
    this._draw(false);
  }
  setCollapsed(yes) { this._collapsed = yes; this._draw(false); }
  _draw(hover) {
    const g = this._gfx.clear();
    const dir = this._collapsed ? 1 : -1;
    g.poly([12, 1, 23, 12.5, 12, 24, 1, 12.5])
      .fill(hover ? 0x295449 : 0x1b3733).stroke({ width: 1, color: hover ? IVORY : BRASS })
      .moveTo(12 - 2 * dir, 8).lineTo(12 + 2 * dir, 12.5).lineTo(12 - 2 * dir, 17)
      .stroke({ width: 1.8, color: JADE, join: 'round', cap: 'round' });
  }
  onMouseEnter() { this._draw(true); }
  onMouseLeave() { this._draw(false); }
  onClick(btn = 0) { if (btn === 0) this._onToggle(); }
}

export class TopBarGump extends Gump {
  constructor(x = null, y = null) {
    super();
    this.canCloseWithRMB = false;
    this._collapsed = false;
    this._docked = x == null && y == null;
    this.setPosition(x ?? 0, y ?? 0);
    this._chrome = new Graphics();
    this.node.addChild(this._chrome);
    this._dragHandle = this.add(new Control());
    this._dragHandle.setLayoutId('drag-handle');
    this._dragHandle.isDragHandle = true;
    this._collapse = this.add(new CollapseBtn(() => this._toggle()));
    this._collapse.setLayoutId('collapse-toggle');
    this._collapse.setPosition(PAD, PAD);
    this._btns = BUTTONS.map(args => this.add(new TopBtn(...args)));
    this._layoutButtons();
    const updateActive = () => {
      const open = this._uiManager?.gumps ?? [];
      for (const button of this._btns) {
        const key = button.kind === 'resources' ? 'resource-diagnostics' : button.kind;
        button.setActive(open.some(g => (g._toggleKey || g.type) === key));
      }
    };
    this._unsubs = [
      watchHudLayout(this, () => this._layoutButtons()),
      bus.on('gump:opened', updateActive),
      bus.on('gump:disposed', updateActive),
      bus.on('gump:dropped', ({ gump }) => {
        if (gump !== this) return;
        const wasDocked = this._docked;
        this._docked = false;
        this._layoutButtons();
        if (wasDocked) {
          this.persistPosition();
          profile.saveGumpState(this.positionKey, { manuallyPlaced: true });
        }
      }),
    ];
  }

  get type() { return 'topbar'; }

  restorePosition() {
    const saved = profile.loadGumpState(this.positionKey) ?? readGumpPosition(this.positionKey);
    if (!saved) return;
    const { scale } = hudViewport(this);
    // Older versions saved the initial +4 px inset as an absolute position
    // on every resize, sometimes before the camera had centered the frame.
    const oldCorner = (saved.x <= 16 && saved.y <= 16) ||
      (Math.abs(saved.x * scale - camera.viewX - 4) <= 8 &&
       Math.abs(saved.y * scale - camera.viewY - 4) <= 12);
    if (this._docked && oldCorner && !saved.manuallyPlaced) return;
    this._docked = false;
    super.restorePosition();
  }

  persistPosition() {
    // UIManager also saves on viewport recovery. Only a dragged toolbar
    // should restore absolute coordinates on the next login.
    if (!this._docked) super.persistPosition();
  }

  fitGameFrame() {
    if (this._docked && (this._frameX !== camera.viewX || this._frameY !== camera.viewY ||
        this._frameWidth !== camera.viewW)) this._layoutButtons();
  }

  _layoutButtons() {
    const viewport = hudViewport(this);
    const { width, height, scale } = viewport;
    this._frameX = camera.viewX;
    this._frameY = camera.viewY;
    this._frameWidth = camera.viewW;
    // Keep rows even, including on a compact window. Don't let a saved x
    // from a wider display degrade the whole strip to a single column.
    const fixedWidth = GRIP + PAD * 3 + FIRST_COL_EXTRA;
    const minWidth = fixedWidth + BTN_W * 3;
    const x = this._docked ? Math.max(0, Math.round((camera.viewX + TOP_INSET) / scale))
      : Math.max(0, Math.min(this.x, width - minWidth - 4));
    const y = this._docked ? Math.round((camera.viewY + TOP_INSET) / scale) : this.y;
    const available = this._docked
      ? Math.min(width - x - 4, (camera.viewX + camera.viewW - ZOOM_STRIP - TOP_INSET) / scale - x)
      : width - x - 4;
    const minButton = Math.max(68, Math.min(BTN_W, Math.floor((available - fixedWidth) / BUTTONS.length)));
    const fit = Math.max(3, Math.floor((available - fixedWidth) / minButton));
    const rows = Math.ceil(BUTTONS.length / fit);
    const cols = Math.ceil(BUTTONS.length / rows);
    // Distribute spare space after wrapping. Keep both outer margins and
    // the gap to the zoom controls equal, even at fractional UI scales.
    const natural = fixedWidth + cols * minButton;
    const w = this._collapsed ? GRIP + PAD * 2 : this._docked ? Math.max(natural,Math.floor(available)) : natural;
    const btnWidth = Math.min(132,(w - fixedWidth) / cols);
    const h = PAD * 2 + (this._collapsed ? BTN_H : rows * (BTN_H + 2) - 2);
    this.setPosition(x, Math.max(0, Math.min(y, height - h - 4)));
    this.setSize(w, h);
    this._dragHandle.setSize(w, h);
    const g = paintHudFrame(this._chrome, w, h);
    this._btns.forEach((button, i) => {
      button.visible = !this._collapsed;
      button._applyPageVisibility();
      if (this._collapsed) return;
      const col = i % cols;
      const count = Math.min(cols, BUTTONS.length - (i - col));
      const offset = Math.floor((w - fixedWidth - count * btnWidth) / 2);
      const left = Math.round(col * btnWidth);
      button.layout(Math.round((col+1)*btnWidth) - left + (col === 0 ? FIRST_COL_EXTRA : 0));
      const bx = offset + GRIP + PAD * 2 + left + (col ? FIRST_COL_EXTRA : 0);
      const by = PAD + Math.floor(i / cols) * (BTN_H + 2);
      button.setPosition(bx, by);
      if (col !== 0) g.moveTo(bx, by + 5).lineTo(bx, by + BTN_H - 5)
        .stroke({ width: 1, color: BRASS, alpha: .36 });
    });
    fitHud(this, viewport, Math.min(1, available / w));
    if (!this._collapsed && this._clientGumpDefinition) clientGumpDefinitions.applyControls(this);
  }

  _toggle() {
    this._collapsed = !this._collapsed;
    this._collapse.setCollapsed(this._collapsed);
    this._layoutButtons();
  }

  dispose() {
    for (const unsubscribe of this._unsubs) unsubscribe();
    super.dispose();
  }
}
