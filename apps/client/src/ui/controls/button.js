// Local text actions use scalable chrome; native UO buttons retain their art
// and wire response IDs. Small checkmarks/party icons are not text backgrounds.
import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import { Control } from '../control.js';
import { assets } from '../../assets/asset-manager.js';
import { createShimmer } from '../loading-shimmer.js';
import { acquireUiSprite, releaseUiSprite } from '../../renderer/sprite-pool.js';
import { UI_FONT_FAMILY, GUMP_TEXT_RESOLUTION } from '../text-quality.js';
import { drawOriginalsAction, ORIGINALS_INK } from '../originals-chrome.js';

export const ButtonAction = Object.freeze({ SwitchPage: 0, Activate: 1 });
const BUTTON_LABEL_STYLE = new TextStyle({
  fill: 0xfff0c0, fontSize: 12, fontFamily: UI_FONT_FAMILY, fontWeight: 600,
  stroke: { color: 0x080a0c, width: 1, join: 'round' },
});
const ORIGINALS_LABEL_STYLE = new TextStyle({
  fill: ORIGINALS_INK, fontSize: 13, fontFamily: UI_FONT_FAMILY, fontWeight: 600,
});

export class Button extends Control {
  constructor(options = {}) {
    super();
    const { normalGumpId = 0, pressedGumpId = 0, overGumpId = 0,
      width = 50, height = 22, buttonId = 0, pageNo = 0,
      action = ButtonAction.Activate, label = '', flat = false,
      artMode = 'auto', backgroundColor = null, selected = false, appearance = 'default' } = options;
    this.keyboardFocusable = true;
    this.activateOnLeftClick = true;
    this.normalGumpId = normalGumpId | 0;
    this.pressedGumpId = pressedGumpId | 0;
    this.overGumpId = overGumpId | 0;
    this.buttonId = buttonId | 0;
    this.pageNo = pageNo | 0;
    this.action = action | 0;
    this.flat = !!flat;
    this.artMode = artMode;
    this.backgroundColor = backgroundColor;
    this.appearance = appearance;
    this._captionText = String(label ?? '');
    this._explicitSize = this.flat || Object.hasOwn(options, 'width') || Object.hasOwn(options, 'height');
    const size = !this._explicitSize ? assets.gumpSize?.(this.normalGumpId) : null;
    this.width = size?.w ?? width;
    this.height = size?.h ?? height;
    this._enabled = true;
    this._selected = !!selected;
    this._pressed = this._hovered = false;
    this._faceToken = 0;
    this._requestedFaceId = 0;
    this._pendingFaceId = 0;
    this._pendingFaceToken = 0;
    this._sprite = this._shimmer = null;
    this._wrap = new Container();
    this._flatFace = this.flat ? new Graphics() : null;
    this._captionFace = this._wantsCaptionFace() ? new Graphics() : null;
    if (this._flatFace) this._wrap.addChild(this._flatFace);
    if (this._captionFace) this._wrap.addChild(this._captionFace);
    this._label = new Text({ text: this._captionText,
      style: appearance === 'originals' ? ORIGINALS_LABEL_STYLE : BUTTON_LABEL_STYLE,
      resolution: GUMP_TEXT_RESOLUTION, roundPixels: true });
    this._label.anchor.set(0.5);
    this._wrap.addChild(this._label);
    this.node.addChild(this._wrap);
    if (!this.flat && !this._captionFace) this._startNativeFace();
    this._draw();
  }

  get enabled() { return this._enabled !== false; }
  set enabled(value) {
    const next = value !== false;
    if (this._enabled === next) return;
    this._enabled = next;
    this._pressed = false;
    if (this._wrap) { this._draw(); this._invalidateUiPickCache(); }
  }
  get selected() { return !!this._selected; }
  set selected(value) {
    this._selected = !!value;
    if (this._wrap) this._draw();
  }

  _wantsCaptionFace() {
    return !this.flat && this.artMode !== 'native' && this._explicitSize && !!this._captionText.trim();
  }
  _startNativeFace() {
    this._shimmer = createShimmer(this.width, this.height, { radius: 3 });
    this._wrap.addChildAt(this._shimmer.gfx, 0);
    void this._mountSprite();
  }
  _syncFaceKind() {
    if (this.flat || this._wantsCaptionFace() === !!this._captionFace) return;
    this.beginAsyncGeneration();
    this._faceToken++;
    this._pendingFaceId = this._requestedFaceId = 0;
    if (this._sprite) releaseUiSprite(this._sprite);
    this._sprite = null;
    this._shimmer?.dispose(); this._shimmer = null;
    if (this._captionFace) { this._captionFace.destroy(); this._captionFace = null; }
    if (this._wantsCaptionFace()) {
      this._captionFace = new Graphics();
      this._wrap.addChildAt(this._captionFace, 0);
    } else this._startNativeFace();
  }

  async _mountSprite() {
    const generation = this.captureAsyncGeneration();
    let loaded = null;
    try { if (this.normalGumpId) loaded = await assets.gumpTexture(this.normalGumpId); }
    catch { /* normal missing-art diagnostics/fallback below */ }
    if (!this.asyncGenerationValid(generation) || this._captionFace || this._sprite) return;
    const tex = loaded ?? assets.placeholderTexture('gump', this.width || 22, this.height || 22);
    const sp = acquireUiSprite(tex);
    sp._uoMissingAsset = loaded ? null : { kind: 'gump', id: this.normalGumpId };
    sp._currentId = this.normalGumpId;
    this._sprite = sp;
    this._wrap.addChildAt(sp, 0);
    if (!this._explicitSize && loaded) { this.width = tex.width; this.height = tex.height; }
    this._shimmer?.dispose(); this._shimmer = null;
    this._draw();
    this._invalidateUiPickCache();
    this.onResize?.();
  }

  setLabel(value) {
    const next = String(value ?? '');
    if (next === this._captionText) return;
    this._captionText = next;
    this._syncFaceKind();
    this._draw();
  }
  setSize(w, h) {
    this._explicitSize = true;
    super.setSize(w, h);
    this._syncFaceKind();
    this._draw();
  }

  _draw() {
    const enabled = this.enabled;
    const pressed = enabled && this._pressed;
    const highlighted = enabled && (this._hovered || this.selected);
    const gfx = this._captionFace ?? this._flatFace;
    if (gfx && this.appearance === 'originals') {
      drawOriginalsAction(gfx, this.width, this.height, { enabled, pressed, highlighted, selected: this.selected });
    } else if (gfx) {
      const face = !enabled ? 0x24272a : pressed ? 0x171b20 : highlighted ? 0x3c3426 : 0x252b30;
      const edge = !enabled ? 0x68665e : highlighted ? 0xe2c17b : 0xa68a51;
      gfx.clear().roundRect(.5, .5, Math.max(0, this.width - 1), Math.max(0, this.height - 1), 3)
        .fill({ color: this.backgroundColor ?? face }).stroke({ width: 1, color: edge });
      if (this._captionFace && this.width > 6 && this.height > 6) {
        gfx.roundRect(2, 2, this.width - 4, this.height - 4, 2)
          .stroke({ width: 1, color: pressed ? 0x0e1115 : 0x62615a, alpha: enabled ? .65 : .3 });
        gfx.moveTo(4, 3).lineTo(this.width - 4, 3)
          .stroke({ width: 1, color: pressed ? 0x0e1115 : 0xd3c5a5, alpha: .22 });
      }
    } else if (this._sprite) {
      const id = pressed ? this.pressedGumpId || this.normalGumpId
        : this._hovered && this.overGumpId ? this.overGumpId : this.normalGumpId;
      void this._maybeSwapTexture(id);
      this._fitNativeSprite();
    } else this._shimmer?.resize(this.width, this.height);
    if (this._sprite) this._sprite.tint = enabled ? 0xffffff : 0x918c80;
    this._label.tint = enabled ? 0xffffff : 0xa9a59d;
    this._layout();
  }

  _fitNativeSprite() {
    const sp = this._sprite;
    if (!sp) return;
    const scale = Math.min(1, this.width / Math.max(1, sp.texture.width), this.height / Math.max(1, sp.texture.height));
    sp.scale.set(scale);
    sp.position.set(Math.round((this.width - sp.texture.width * scale) / 2),
      Math.round((this.height - sp.texture.height * scale) / 2));
  }

  async _maybeSwapTexture(id) {
    if (!id || !this._sprite) return;
    if (this._requestedFaceId !== id) { this._requestedFaceId = id; this._faceToken++; }
    if (this._sprite._currentId === id
      || this._pendingFaceId === id && this._pendingFaceToken === this._faceToken) return;
    const token = this._faceToken;
    const generation = this.captureAsyncGeneration();
    this._pendingFaceId = id;
    this._pendingFaceToken = token;
    try {
      const tex = await assets.gumpTexture(id);
      if (!this.asyncGenerationValid(generation) || token !== this._faceToken
        || !tex || !this._sprite || this._sprite.destroyed) return;
      // Pooled sprites track texture ownership in their texture setter.
      this._sprite.texture = tex;
      this._sprite._currentId = id;
      this._fitNativeSprite();
    } catch { /* retain the last complete native face */ }
    finally {
      if (this._pendingFaceId === id && this._pendingFaceToken === token) this._pendingFaceId = 0;
    }
  }

  _layout() {
    const text = this._label;
    text.scale.set(1);
    // Originals reuses a blank action plate for the native 4005 arrow.
    // Label just this plate, leaving the classic sprite and captions intact.
    const forward = this.normalGumpId === 4005 && this._sprite?.texture?._uoGfxV2File
      && !this._captionText && this.width >= 18 && this.height >= 14;
    text.text = forward ? '▶' : this._captionText;
    const maxW = Math.max(1, this.width - (this.width <= 32 ? 4 : 12));
    if (text.width > maxW) {
      const characters = Array.from(this._captionText);
      text.text = '…';
      if (text.width > maxW) text.text = '';
      else {
        let low = 0, high = characters.length;
        while (low < high) {
          const middle = Math.ceil((low + high) / 2);
          text.text = `${characters.slice(0, middle).join('')}…`;
          if (text.width <= maxW) low = middle;
          else high = middle - 1;
        }
        text.text = `${characters.slice(0, low).join('')}…`;
      }
    }
    const maxH = Math.max(1, this.height - 4);
    if (text.height > maxH) text.scale.set(maxH / Math.max(1, text.height));
    const offset = this._pressed && this.enabled ? 1 : 0;
    text.position.set(this.width / 2 + offset, this.height / 2 + offset);
  }

  onMouseDown(button) { if (button === 0 && this.enabled) { this._pressed = true; this._draw(); } }
  onMouseUp() { this._pressed = false; this._draw(); }
  onMouseEnter() { if (this.enabled) { this._hovered = true; this._draw(); } }
  onMouseLeave() { this._hovered = this._pressed = false; this._draw(); }
  onClick(button = 0) {
    if (!this.enabled || button !== 0) return;
    const gump = this._rootGump();
    if (!gump) return;
    if (this.action === ButtonAction.SwitchPage) {
      if (this.pageNo > 0) gump.setActivePage(this.pageNo);
    } else {
      gump.respond({ buttonId: this.buttonId });
      if (this.buttonId === 0) gump.close();
    }
  }
  _rootGump() { let n = this.parent; while (n?.parent) n = n.parent; return n; }
  dispose() {
    this._faceToken++;
    if (this._sprite) releaseUiSprite(this._sprite);
    this._sprite = null;
    this._shimmer?.dispose(); this._shimmer = null;
    super.dispose();
  }
}
