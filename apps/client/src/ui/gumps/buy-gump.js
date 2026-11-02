// BuyShopGump / SellShopGump — native two-pane vendor UI, using the
// canonical shop parchment and column/footer bounds from CUO ShopGump:
//
//   • 0x0870 — buy left pane (vendor stock)          283 × 307
//   • 0x0871 — buy right pane (basket + total)        283 × 248
//   • 0x0872 — sell left pane                         283 × 307
//   • 0x0873 — sell right pane                        283 × 248
//
// Titles, column headings, arrows, totals and action captions are baked
// into the artwork. Extra filtering/quantity tools sit above the frames.
//
// Mouse interactions:
//   • Left click on a left-pane row     → +1 to basket (shift = +5)
//   • Left click on a right-pane row    → select quantity to edit
//   • Right click on a right-pane row   → remove all
//
// Accept sends standard 0x3B BuyRequest or 0x9F SellRequest packets.
// Inventory, gold and transaction results remain server-authoritative.

import { Graphics } from 'pixi.js';
import { Gump } from '../gump.js';
import { GumpPic } from '../controls/gump-pic.js';
import { Label } from '../controls/label.js';
import { ItemPic } from '../controls/item-pic.js';
import { ScrollArea } from '../controls/scroll-area.js';
import { Button, ButtonAction } from '../controls/button.js';
import { Control } from '../control.js';
import { TextInput } from '../controls/text-input.js';
import { HitBox } from '../controls/hit-box.js';
import { net } from '../../net/net-client.js';
import { buildBuyRequest, buildSellRequest } from '../../net/outgoing.js';
import { bus } from '../../core/event-bus.js';
import { world } from '../../world/world.js';
import { calculateVirtualWindow } from '../../shared/virtual-list.js';
import { tooltips } from '../../managers/tooltip-manager.js';

// CUO ShopGump frame dimensions. Both panes are 283 wide but the right
// (basket) pane is 248 tall vs the left's 307 — the difference accounts
// for the basket's compact size + total row at the bottom.
const LEFT_W  = 283;
const LEFT_H  = 307;
const RIGHT_W = 283;
const RIGHT_H = 248;
const GAP     = 8;
const FRAME_Y = 32;

// The native artwork has separate list and scrollbar extents (CUO
// ShopGump): stock rows occupy 177px, but its track ends at the down
// arrow after 127px. Header tools sit above the artwork, not over its ink.
const LEFT_INNER_X  = 32;
const LEFT_INNER_Y  = FRAME_Y + 64;
const LEFT_INNER_W  = 215;
const LEFT_INNER_H  = 170; // leave the native floral divider clear of partial row text
const LEFT_TRACK_H  = 127;

const RIGHT_INNER_X = 24;
const RIGHT_INNER_Y = FRAME_Y + 64;
const RIGHT_INNER_W = RIGHT_W - 60;
const RIGHT_INNER_H = 91;

const ROW_H = 36;
const VENDOR_FAVORITES_KEY = 'uo.vendor.favorites.v1';
const VENDOR_HISTORY_KEY = 'uo.vendor.price-history.v1';

function readStored(key, fallback) {
  try { return JSON.parse(globalThis.localStorage?.getItem?.(key) ?? 'null') ?? fallback; }
  catch { return fallback; }
}
function writeStored(key, value) {
  try { globalThis.localStorage?.setItem?.(key, JSON.stringify(value)); } catch { /* advisory */ }
}

function fitLabel(label, value, width) {
  const text = String(value ?? '');
  label.setText(text);
  if (label.width <= width) return;
  let low = 0, high = text.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    label.setText(`${text.slice(0, middle)}…`);
    if (label.width <= width) low = middle;
    else high = middle - 1;
  }
  label.setText(`${text.slice(0, low)}…`);
}

// The parchment already contains Accept/Clear artwork. Make that artwork
// interactive instead of painting a second pair of stretched buttons below it.
class ShopAction extends HitBox {
  constructor(width, height, onClick) {
    super({ width, height });
    this.enabled = true;
    this._activate = onClick;
    this.keyboardFocusable = true;
    this._hover = new Graphics().roundRect(0, 0, width, height, 4)
      .fill({ color: 0xd9b25e, alpha: 0.18 });
    this._hover.visible = false;
    this.node.addChild(this._hover);
  }
  onMouseEnter() { this._hover.visible = this.enabled; }
  onMouseLeave() { this._hover.visible = false; }
  onClick(button = 0) { if (button === 0 && this.enabled) this._activate?.(); }
}

class ShopRow extends Control {
  constructor(line, paneWidth, onClick, onRightClick, onMax = null, basket = false) {
    super();
    this.line = line;
    this.width = paneWidth;
    this.height = ROW_H;
    this.acceptMouseInput = true;
    this.contextMenuOnRightClick = true;
    this._isBasket = basket;
    // Single-pixel divider so adjacent rows read as separate entries
    // against the wooden inner panel. Modest alpha so it doesn't fight
    // with the carved-wood texture of the frame.
    this._sep = new Graphics();
    this._sep.rect(0, ROW_H - 1, this.width, 1).fill({ color: 0x4a3818, alpha: 0.65 });
    this.node.addChild(this._sep);
    // Hover tint — same warm parchment glow CUO uses on hover.
    this._hoverTint = new Graphics();
    this._hoverTint
      .roundRect(0, 0, this.width, this.height - 1, 2)
      .fill({ color: 0xc89060, alpha: 0.18 });
    this._hoverTint.visible = false;
    this.node.addChild(this._hoverTint);
    this._pic = new ItemPic(line.itemId ?? 0, { hue: line.hue || 0, maxWidth: 30, maxHeight: 30 });
    this._pic.setPosition(basket ? 34 : 0, 2);
    this._pic.acceptMouseInput = false;
    this.add(this._pic);
    // Dark ink and measured ellipsis keep descriptions on the parchment.
    this._desc = new Label('', {
      fontSize: 11, hue: 0x2d2114,
    });
    this._desc.setPosition(basket ? 68 : 34, 3);
    this._desc.acceptMouseInput = false;
    this.add(this._desc);
    // Price in gold-coin yellow to stand out next to the description.
    this._price = new Label('', {
      fontSize: 10, hue: 0x644719,
    });
    this._price.setPosition(basket ? 68 : 34, 19);
    this._price.acceptMouseInput = false;
    this.add(this._price);
    this._quantity = new Label('', { fontSize: 10, hue: 0x382914 });
    this._quantity.setPosition(basket ? 6 : this.width - 38, 4);
    this.add(this._quantity);
    this.update(line, onClick, onRightClick, onMax);
  }
  update(line, onClick, onRightClick, onMax = null) {
    this.line = line;
    if (line.itemId !== undefined) {
      this._pic.node.visible = true;
      this._pic.setItemId(line.itemId);
      this._pic.setHue(line.hue || 0);
    } else {
      this._pic.node.visible = false;
    }
    fitLabel(this._desc, line.description ?? line.name ?? '?', this.width - this._desc.x - (this._isBasket ? 2 : 42));
    const history = Array.isArray(line.priceHistory) ? line.priceHistory : [];
    const prices = history.map((entry) => entry.price | 0);
    const range = prices.length > 1 ? ` · ${Math.min(...prices)}–${Math.max(...prices)}` : '';
    fitLabel(this._price, `${line.price | 0}gp${range}`, this.width - this._price.x - 2);
    this._quantity.setText(this._isBasket ? '' : String(line.amount ?? 1));
    this._onClick = onClick;
    this._onRightClick = onRightClick;
    this._onMax = onMax;
    this._hoverTint.visible = false;
    this.visible = true;
    this.node.visible = true;
  }
  setQty(qty) {
    fitLabel(this._quantity, String(qty), 28);
  }
  onMouseEnter(e) {
    this._hoverTint.visible = true;
    if (this.line?.serial) {
      tooltips.showImmediate?.(
        this.line.serial,
        e?.global?.x ?? 0,
        e?.global?.y ?? 0,
        this.line.description ?? this.line.name ?? 'item',
      );
    }
  }
  onMouseLeave() { this._hoverTint.visible = false; tooltips.scheduleHide?.(280); }
  onMouseDown(button, _lx, _ly, event) {
    if (button === 2) this._onRightClick?.(event);
    else              this._onClick?.(event);
  }
  onDoubleClick() { this._onMax?.(); }
}

class BaseShopGump extends Gump {
  constructor({ title, vendor, items, isSell }) {
    super();
    this.title = title;
    this.vendor = vendor >>> 0;
    this.items = items;
    this.isSell = isSell;
    this._basket = new Map();
    this._basketRows = new Map();
    this._basketRowPool = [];
    this._basketSeen = new Set();
    this._stockRows = [];
    this._stockRowPool = [];
    this._unsubs = [];
    this._favoriteIds = new Set(readStored(VENDOR_FAVORITES_KEY, []).map(Number));
    this._priceHistory = readStored(VENDOR_HISTORY_KEY, {});
    this._favoritesOnly = false;
    for (const line of items) {
      const id = line.itemId | 0;
      if (!id || !Number.isFinite(line.price)) continue;
      const history = Array.isArray(this._priceHistory[id]) ? this._priceHistory[id] : [];
      this._priceHistory[id] = [...history, { price: line.price | 0, at: Date.now() }].slice(-20);
      line.priceHistory = this._priceHistory[id];
    }
    writeStored(VENDOR_HISTORY_KEY, this._priceHistory);

    this.canMove = true;
    this.canClose = true;
    this.canCloseWithEsc = true;
    this.canCloseWithRMB = true;
    this.setSize(LEFT_W + GAP + RIGHT_W, FRAME_Y + LEFT_H);
    this.setPosition(80, 80);

    this._buildFrames();
    this._buildHeader();
    this._buildPanes();
    this._buildButtons();
    this._unsubs.push(bus.on('shop:close', ({ serial } = {}) => {
      if (!serial || (serial >>> 0) === this.vendor) this.close();
    }));
    this._unsubs.push(bus.on('message:journal', ({ text } = {}) => this._onTransactionMessage(text)));
  }

  get type() { return this.isSell ? 'sell-shop' : 'buy-shop'; }
  get positionKey() { return this.type; }

  /** Mount the canonical CUO frame sprites. Sell variant uses 0x0872 /
   *  0x0873 instead — the art is the same wooden chrome with subtle
   *  hue / title-strip differences. Both panes are draggable via their
   *  top borders. */
  _buildFrames() {
    const leftBg  = this.isSell ? 0x0872 : 0x0870;
    const rightBg = this.isSell ? 0x0873 : 0x0871;
    this._leftFrame = new GumpPic(leftBg, { width: LEFT_W, height: LEFT_H });
    this._leftFrame.acceptMouseInput = true;
    this._leftFrame.isDragHandle = true;
    this._leftFrame.setPosition(0, FRAME_Y);
    this.add(this._leftFrame);
    this._rightFrame = new GumpPic(rightBg, { width: RIGHT_W, height: RIGHT_H });
    this._rightFrame.acceptMouseInput = true;
    this._rightFrame.isDragHandle = true;
    // Right pane sits at the right of the left pane, vertically aligned
    // to the top so the title strips line up.
    this._rightFrame.setPosition(LEFT_W + GAP, FRAME_Y);
    this.add(this._rightFrame);
  }

  /** Keep auxiliary controls above the native titles and column headings. */
  _buildHeader() {
    this._search = new TextInput({
      width: 163, height: 24, placeholder: 'Filter items…', fontSize: 11,
    });
    this._search.setPosition(32, 0);
    this._search.onChange = () => this._renderStock();
    this.add(this._search);

    const favorites = new Button({
      normalGumpId: 0, pressedGumpId: 0, width: 48, height: 24,
      label: '★ All', flat: true, action: ButtonAction.Activate,
    });
    favorites.setPosition(199, 0);
    favorites.onClick = () => {
      this._favoritesOnly = !this._favoritesOnly;
      favorites.setLabel(this._favoritesOnly ? '★ Only' : '★ All');
      this._renderStock();
    };
    this.add(favorites);
    this._favoritesButton = favorites;

    const qtyLabel = new Label('Qty', { fontSize: 11 });
    qtyLabel.setPosition(LEFT_W + GAP + 24, 5);
    this.add(qtyLabel);
    this._qtyInput = new TextInput({ width: 58, height: 24, value: '1', maxLength: 5, fontSize: 11 });
    this._qtyInput.setPosition(LEFT_W + GAP + 60, 0);
    this._qtyInput.onSubmit = () => this._applySelectedQuantity();
    this.add(this._qtyInput);
    this._quantityButton = new Button({
      normalGumpId: 0, pressedGumpId: 0, width: 48, height: 24,
      label: 'Set', flat: true, action: ButtonAction.Activate,
    });
    this._quantityButton.setPosition(LEFT_W + GAP + 122, 0);
    this._quantityButton.onClick = () => this._applySelectedQuantity();
    this.add(this._quantityButton);
    const max = new Button({
      normalGumpId: 0, pressedGumpId: 0, width: 48, height: 24,
      label: 'Max', flat: true, action: ButtonAction.Activate,
    });
    max.setPosition(LEFT_W + GAP + 174, 0);
    max.onClick = () => this._applySelectedQuantity(true);
    this.add(max);
    this._maxButton = max;
  }

  _buildPanes() {
    // ---- LEFT — vendor stock ------------------------------------------
    this._left = new ScrollArea({ width: LEFT_INNER_W, height: LEFT_INNER_H,
      scrollbarHeight: LEFT_TRACK_H, scrollbarBackground: false, autoHideScrollbar: true });
    this._left.setPosition(LEFT_INNER_X, LEFT_INNER_Y);
    this.add(this._left);
    this._left.onScroll = () => this._renderStock();
    this._renderStock();

    // ---- RIGHT — basket ----------------------------------------------
    this._right = new ScrollArea({ width: RIGHT_INNER_W, height: RIGHT_INNER_H,
      scrollbarBackground: false, autoHideScrollbar: true });
    this._right.setPosition(LEFT_W + GAP + RIGHT_INNER_X, RIGHT_INNER_Y);
    this.add(this._right);
    this._refreshBasket();
    for (const [area, origin, down] of [[this._left, 0, 191], [this._right, LEFT_W + GAP, 155]]) {
      for (const [y, direction] of [[46, -1], [down, 1]]) {
        const arrow = new ShopAction(18, 16, () => area.scrollBy(direction * (ROW_H + 2)));
        arrow.setPosition(origin + 233, FRAME_Y + y);
        this.add(arrow);
      }
    }
  }

  _lineKey(line) {
    return line.serial != null
      ? `s:${line.serial >>> 0}`
      : `i:${line.itemId ?? 0}:${line.hue ?? 0}:${line.description ?? line.name ?? ''}:${line.price ?? 0}`;
  }

  _renderStock() {
    if (!this._left || this._left.node?.destroyed) return;
    for (const row of this._stockRows) {
      row.node.visible = false;
      this._stockRowPool.push(row);
    }
    this._stockRows.length = 0;
    const query = this._search?.value?.trim().toLocaleLowerCase() ?? '';
    const items = this.items.filter((line) => {
      const name = String(line.description ?? line.name ?? '').toLocaleLowerCase();
      const validSell = !this.isSell || !!line.serial;
      const favorite = this._favoriteIds.has(line.itemId | 0);
      return validSell && (!this._favoritesOnly || favorite) && (!query || name.includes(query));
    }).sort((a, b) => Number(this._favoriteIds.has(b.itemId | 0)) - Number(this._favoriteIds.has(a.itemId | 0)));
    const window = calculateVirtualWindow({
      scrollY: this._left.scrollY,
      viewportSize: LEFT_INNER_H,
      itemSize: ROW_H + 2,
      itemCount: items.length,
      overscan: 2,
    });
    this._left.beginBulkUpdate();
    for (let index = window.start; index < window.end; index++) {
      const it = items[index];
      const row = this._stockRowPool.pop() ?? new ShopRow(it, this._left.contentWidth);
      row.update(it,
        (e) => this._addToBasket(it, e?.shiftKey || e?.shift ? 5 : 1),
        () => this._toggleFavorite(it),
        () => this._setBasketQuantity(it, it.amount ?? 1));
      row.setPosition(0, index * (ROW_H + 2));
      if (!row.parent) this._left.add(row);
      this._stockRows.push(row);
    }
    this._left.endBulkUpdate();
    this._left.setContentHeight(items.length * (ROW_H + 2));
  }

  _toggleFavorite(line) {
    const id = line.itemId | 0;
    if (!id) return;
    if (this._favoriteIds.has(id)) this._favoriteIds.delete(id);
    else this._favoriteIds.add(id);
    writeStored(VENDOR_FAVORITES_KEY, [...this._favoriteIds]);
    this._renderStock();
  }

  _setBasketQuantity(line, quantity) {
    if (this._submitting) return;
    const available = Math.max(0, Math.min(0xffff, Number(line.amount ?? 1) | 0));
    const qty = Math.max(0, Math.min(available, quantity | 0));
    const key = this._lineKey(line);
    if (qty <= 0) this._basket.delete(key);
    else this._basket.set(key, { line, qty });
    this._selectedBasketKey = key;
    this._qtyInput?.setValue?.(String(Math.max(1, qty)), { silent: true });
    this._refreshBasket();
  }

  _applySelectedQuantity(max = false) {
    const entry = this._basket.get(this._selectedBasketKey);
    if (!entry) return;
    const qty = max ? (entry.line.amount ?? 1) : Number.parseInt(this._qtyInput.value, 10);
    this._setBasketQuantity(entry.line, Number.isFinite(qty) ? qty : entry.qty);
  }

  _buildButtons() {
    const origin = LEFT_W + GAP;
    this._acceptButton = new ShopAction(84, 36, () => this._submit());
    this._acceptButton.setPosition(origin + 30, FRAME_Y + 198);
    this.add(this._acceptButton);
    this._clearButton = new ShopAction(45, 36, () => {
      if (this._submitting) return;
      this._basket.clear();
      this._selectedBasketKey = null;
      this._refreshBasket();
    });
    this._clearButton.setPosition(origin + 200, FRAME_Y + 198);
    this.add(this._clearButton);

    // Native Total/Gold headings are already printed on the parchment.
    // Put bounded values beneath them, clear of the seals and action line.
    this._totalLabel = new Label('0', { fontSize: 11, hue: 0x302040 });
    this._totalLabel.setPosition(origin + (this.isSell ? 148 : 32), FRAME_Y + 182);
    this.add(this._totalLabel);
    if (!this.isSell) {
      this._goldLabel = new Label('—', { fontSize: 11, hue: 0x302040 });
      this._goldLabel.setPosition(origin + 118, FRAME_Y + 182);
      this.add(this._goldLabel);
    }
    this._resultLabel = new Label('', { fontSize: 11, hue: 0xb8d7a8, maxWidth: RIGHT_INNER_W, wordWrap: true });
    this._resultLabel.setPosition(origin + 24, FRAME_Y + RIGHT_H + 8);
    this.add(this._resultLabel);
    this._refreshBasket();
  }

  _addToBasket(line, qty) {
    if (this._submitting) return;
    const key = this._lineKey(line);
    const available = Math.max(0, Math.min(0xffff, Number(line.amount ?? 1) | 0));
    if (available <= 0) return;
    const cur = this._basket.get(key);
    const next = Math.max(0, Math.min(available, (cur?.qty ?? 0) + Math.max(1, qty | 0)));
    if (cur) cur.qty = next;
    else     this._basket.set(key, { line, qty: next });
    this._selectedBasketKey = key;
    this._qtyInput?.setValue?.(String(next), { silent: true });
    this._refreshBasket();
  }

  _removeFromBasket(key, all) {
    if (this._submitting) return;
    const cur = this._basket.get(key);
    if (!cur) return;
    if (all || cur.qty <= 1) this._basket.delete(key);
    else                     cur.qty--;
    this._refreshBasket();
  }

  _refreshBasket() {
    const seen = this._basketSeen;
    seen.clear();
    let total = 0;
    let y = 0;
    for (const [key, entry] of this._basket) {
      seen.add(key);
      total += entry.qty * (entry.line.price | 0);
      let row = this._basketRows.get(key);
      if (!row) {
        row = this._basketRowPool.pop() ?? new ShopRow(entry.line, this._right.contentWidth, null, null, null, true);
        this._basketRows.set(key, row);
        if (!row.parent) this._right.add(row);
      }
      row.update(entry.line,
        () => {
          if (this._submitting) return;
          this._selectedBasketKey = key;
          this._qtyInput?.setValue?.(String(entry.qty), { silent: true });
        },
        () => this._removeFromBasket(key, true),
        () => this._setBasketQuantity(entry.line, entry.line.amount ?? 1));
      row.setQty(entry.qty);
      row.setPosition(0, y);
      y += ROW_H + 2;
    }
    for (const [key, row] of this._basketRows) {
      if (seen.has(key)) continue;
      row.visible = false;
      row.node.visible = false;
      this._basketRows.delete(key);
      this._basketRowPool.push(row);
    }
    seen.clear();
    this._right.setContentHeight(y);
    if (this._totalLabel) {
      const gold = world.player?.gold;
      fitLabel(this._totalLabel, total, this.isSell ? 95 : 80);
      this._totalLabel.setHue?.(!this.isSell && Number.isFinite(gold) && total > gold ? 0x9c2520 : 0x302040);
      if (this._goldLabel) fitLabel(this._goldLabel, Number.isFinite(gold) ? gold : '—', 118);
    }
  }

  _submit() {
    if (this._submitting) return;
    const picks = [];
    for (const { line, qty } of this._basket.values()) {
      if (line.serial) picks.push({ serial: line.serial, amount: qty });
    }
    if (picks.length === 0) { this._resultLabel?.setText?.('Select at least one item.'); return; }
    try {
      const pkt = this.isSell
        ? buildSellRequest(this.vendor, picks)
        : buildBuyRequest (this.vendor, picks);
      if (net.send(pkt) === false) {
        this._resultLabel?.setText?.('Connection closed. Reconnect before trading.');
        return;
      }
      this._submittedBasket = [...this._basket.values()].map(({ line, qty }) => ({ line, qty }));
      this._setSubmitting(true);
      this._resultLabel?.setText?.('Waiting for the server…');
    } catch (e) { console.error('[shop] submit failed', e); }
  }

  _setSubmitting(value) {
    this._submitting = value;
    for (const control of [this._acceptButton, this._clearButton, this._quantityButton, this._maxButton, this._qtyInput]) {
      control.enabled = !value;
      control.acceptMouseInput = !value;
      control.node.alpha = value ? 0.55 : 1;
    }
  }

  _onTransactionMessage(text) {
    if (!this._submitting || typeof text !== 'string') return;
    const lower = text.toLowerCase();
    const relevant = lower.includes('goods are yours') || lower.includes('out of stock')
      || lower.includes('you need ') || lower.includes('you receive ')
      || lower.includes('granted free');
    if (!relevant) return;
    this._resultLabel?.setText?.(text.replace(/^\[system\]\s*/i, ''));
    const success = lower.includes('goods are yours') || lower.includes('granted free') || lower.includes('you receive ');
    if (success) {
      for (const { line, qty } of this._submittedBasket ?? []) {
        line.amount = Math.max(0, (line.amount ?? 1) - qty);
      }
      this.items = this.items.filter((line) => (line.amount ?? 1) > 0);
      this._basket.clear();
      this._refreshBasket();
      this._renderStock();
    }
    this._submittedBasket = null;
    this._setSubmitting(false);
  }

  dispose() {
    for (const u of this._unsubs ?? []) u?.();
    this._stockRows.length = 0;
    for (const row of this._stockRowPool) row.dispose?.();
    this._stockRowPool.length = 0;
    this._basketRows.clear();
    this._basketRowPool.length = 0;
    super.dispose();
  }
}

export class BuyShopGump extends BaseShopGump {
  constructor(info) { super({ title: 'Buy', isSell: false, ...info }); }
}
export class SellShopGump extends BaseShopGump {
  constructor(info) {
    super({ title: 'Sell', isSell: true, ...info });
    // Subscribe to the global drag-drop bus: when the held item gets
    // dropped over THIS sell-shop window, append it to the basket. The
    // CUO behaviour: drop a stack from your pack on the sell pane →
    // basket entry with the vendor's quoted buy-back price.
    const unsub = bus.on('drag:dropped-on-sell', ({ item, sellGump }) => {
      if (sellGump !== this) return;
      this._addToBasket({
        serial: item.serial, name: item.name ?? 'item',
        amount: item.amount ?? 1, price: item.sellPrice ?? 0,
      }, item.amount ?? 1);
    });
    if (typeof unsub === 'function') this._unsubs.push(unsub);
  }
  /** Test whether `(sx, sy)` falls inside the right (basket) pane. The
   *  drag-drop manager calls this to decide which gump owns the drop. */
  hitsSellPane(sx, sy) {
    const rx = (this.x | 0) + LEFT_W + GAP;
    const ry = (this.y | 0) + FRAME_Y;
    return sx >= rx && sx < rx + RIGHT_W && sy >= ry && sy < ry + RIGHT_H;
  }
}
