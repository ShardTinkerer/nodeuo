import { Graphics } from 'pixi.js';
import { Control } from '../control.js';
import { Label } from './label.js';
import { ItemPic } from './item-pic.js';
import { ScrollArea } from './scroll-area.js';
import { PaperdollAction } from './paperdoll-action.js';
import { EQUIPMENT_RACKS, paperdollSymbol } from './paperdoll-symbols.js';
import { bus } from '../../core/event-bus.js';
import { assets } from '../../assets/asset-manager.js';
import { tooltips } from '../../managers/tooltip-manager.js';
import { LAYER_BACKPACK } from '../../shared/layers.js';

// Keep an explicit order independent of the order in which the shard sends
// equipment. Hair, facial features, the pack and internal containers are not
// removable outfit slots.
const SLOTS = new Map(EQUIPMENT_RACKS.flat());
const ROW_HEIGHT = 41;

function centered(label, x, y, limit, height) {
  const scale = Math.min(1, limit / Math.max(1, label.width), height / Math.max(1, label.height));
  label.node.scale.set(scale);
  label.setPosition(Math.round(x - label.width * scale / 2), Math.round(y - label.height * scale / 2));
}

function itemTitle(item, fallback) {
  const raw = item?.name || assets.tiledata?.statics?.[item?.itemId]?.name || fallback;
  return raw.replace(/%([^/%]*)(?:\/([^%]*))?%/g, (_, plural, singular) => singular ?? '');
}

// Most inventory art is tiny (rings, weapons in perspective). Enlarge only
// the local preview inside the slot, preserving its aspect and texture.
class GearIcon extends ItemPic {
  async _mountTexture() {
    const generation = this.captureAsyncGeneration();
    await super._mountTexture();
    if (!this.asyncGenerationValid(generation) || !this._sprite) return;
    const sprite = this._sprite;
    const { width, height } = sprite.texture;
    const scale = Math.min(this.maxWidth / Math.max(1, width), this.maxHeight / Math.max(1, height), 2);
    sprite.scale.set(scale);
    sprite.position.set(Math.round((this.maxWidth - width * scale) / 2),
      Math.round((this.maxHeight - height * scale) / 2));
  }
}

class GearSocket extends Control {
  constructor([id, label, symbol], size, hooks) {
    super();
    this.layer = id;
    this.hooks = hooks;
    this.slotName = label;
    this.isBackpackSlot = id === LAYER_BACKPACK;
    this.setLayoutId(this.isBackpackSlot ? 'backpack' : 'gear-slot-' + id);
    this.keyboardFocusable = this.isBackpackSlot;
    this.setSize(this.isBackpackSlot ? 151 : size, size);
    this.bg = new Graphics();
    this.empty = paperdollSymbol(symbol, 24);
    this.empty.position.set((size - 24) / 2, (size - 24) / 2);
    this.node.addChild(this.bg, this.empty);
    if (this.isBackpackSlot) {
      this.caption = this.add(new Label('Backpack', { fontSize: 12, fontWeight: 600, hue: 0xf1dfbf }));
      this.load = this.add(new Label('', { fontSize: 11, hue: 0x65c5ae }));
      this.caption.setLayoutId('backpack-caption');
      this.load.setLayoutId('backpack-weight');
    }
    this._paint();
  }

  update(item) {
    if (this._hovered && this.equipment?.serial !== item?.serial) tooltips.scheduleHide(0);
    const changed = Boolean(this.equipment) !== Boolean(item);
    this.equipment = item;
    if (!item) {
      this.icon?.dispose();
      this.icon = null;
    } else if (!this.icon) {
      const box = this.height - 6;
      this.icon = this.add(new GearIcon(item.itemId, { hue: item.hue, maxWidth: box, maxHeight: box }));
      this.icon.setLayoutId(this.layoutId + '-icon');
      this.icon.setPosition(3, 3);
      this.icon.acceptMouseInput = false;
    } else {
      this.icon.setItemId(item.itemId);
      if (this.icon.hue !== (item.hue | 0)) this.icon.setHue(item.hue);
    }
    if (changed) this._paint();
  }

  updateWeight(player) {
    const max = player?.weightMax ?? player?.maxWeight;
    const current = player?.weight;
    const text = current == null ? '' : max ? current + '/' + max : String(current);
    if (this._weightText === text) return;
    this._weightText = text;
    this.load.setText(text);
    this.load.setHue(max && current > max ? 0xff947f : 0x65c5ae);
    centered(this.caption, text ? 65 : 90, 17, text ? 57 : 90, 20);
    centered(this.load, 121, 17, 47, 17);
  }

  _paint() {
    const g = this.bg.clear();
    const w = this.width, h = this.height;
    const active = this._hovered || this._highlight;
    this.empty.visible = !this.equipment;
    this.empty.tint = active ? 0x8cdfc9 : 0xa6977b;
    g.roundRect(.5, .5, w - 1, h - 1, 5)
      .fill(active ? 0x254942 : this.equipment ? 0x1d3434 : 0x0b141a)
      .stroke({ width: 1, color: active ? 0x76d7bd : this.equipment ? 0xbc9b62 : 0x504b3f });
    if (this.equipment) {
      g.roundRect(2.5, 2.5, w - 5, h - 5, 3).stroke({ width: 1, color: 0x345054 });
      if (!this.isBackpackSlot) {
        g.moveTo(3, 10).lineTo(3, 3).lineTo(10, 3).stroke({ width: 1, color: 0xead6a1 });
        g.moveTo(w - 10, h - 3).lineTo(w - 3, h - 3).lineTo(w - 3, h - 10)
          .stroke({ width: 1, color: 0x997850 });
      }
    }
  }

  highlight(active) {
    if (!!this._highlight === active) return;
    this._highlight = active;
    this._paint();
  }
  onMouseEnter(event) {
    this._hovered = true;
    this._paint();
    if (this.equipment) tooltips.showImmediate(this.equipment.serial, event.clientX, event.clientY,
      this.slotName + ' · ' + itemTitle(this.equipment, this.slotName));
    else tooltips.showText(event.clientX, event.clientY, this.slotName + ' · Empty');
    if (!this.isBackpackSlot) this.hooks.onPreviewEnter();
  }
  onMouseLeave() {
    this._hovered = false;
    this._paint();
    tooltips.scheduleHide(120);
    this.hooks.onPreviewLeave();
  }
  onClick(button) {
    if (button || (this.equipment && this.hooks.onTarget(this))) return;
    if (this.isBackpackSlot && this.equipment) {
      // UIManager sends held item clicks to onDrop. For an empty cursor,
      // the inventory shortcut opens on the first click of a double-click.
      const now = performance.now();
      if (now - (this._usedAt ?? -Infinity) > 350) this.hooks.onUse(this);
      this._usedAt = now;
      return;
    }
    this.onDrop();
  }
  onDrop() {
    if (!this.isBackpackSlot || this.equipment) this.hooks.onDropHeld(this);
  }
  onDragStart(button) {
    if (!button && !this.isBackpackSlot && this.equipment) this.hooks.onLift(this);
  }
  onDoubleClick(button) {
    if (!button && !this.isBackpackSlot && this.equipment) this.hooks.onUse(this);
  }
  dispose() {
    if (this._hovered) tooltips.scheduleHide(0);
    super.dispose();
  }
}

class GearList extends ScrollArea {
  _viewportW() {
    return this.contentHeight > this.height ? super._viewportW() : this.width;
  }
}

class GearEntry extends Control {
  constructor(slot, hooks) {
    super();
    this.layer = slot;
    this.setLayoutId('gear-row-' + slot);
    this.hooks = hooks;
    this.setSize(160, ROW_HEIGHT);
    this.bg = new Graphics();
    this.node.addChild(this.bg);
    this.slot = new Label(SLOTS.get(slot), { hue: 0xcda569, fontSize: 11 });
    this.slot.setLayoutId(this.layoutId + '-slot');
    this.slot.setPosition(43, 4);
    this.add(this.slot);
    this.name = new Label('', { hue: 0xf1dfbc, fontSize: 12, fontWeight: 600 });
    this.name.setLayoutId(this.layoutId + '-name');
    this.add(this.name);
    this.paint(false);
  }

  update(item, width) {
    this.equipment = item;
    if (width !== this.width) {
      this.setSize(width, ROW_HEIGHT);
      this.paint(false);
    }
    if (!this.icon) {
      this.icon = new GearIcon(item.itemId, { hue: item.hue, maxWidth: 32, maxHeight: 32 });
      this.icon.setPosition(5, 4);
      this.icon.acceptMouseInput = false;
      this.icon.setLayoutId(this.layoutId + '-icon');
      this.add(this.icon);
    } else {
      this.icon.setItemId(item.itemId);
      if (this.icon.hue !== (item.hue | 0)) this.icon.setHue(item.hue);
    }
    this.title = itemTitle(item, SLOTS.get(this.layer));
    this.name.setText(this.title.charAt(0).toUpperCase() + this.title.slice(1));
    const scale = Math.min(1, (width - 48) / Math.max(1, this.name.width), 17 / Math.max(1, this.name.height));
    this.name.node.scale.set(scale);
    this.name.setPosition(43, Math.round(27 - this.name.height * scale * .5));
  }

  paint(hover) {
    this.bg.clear().roundRect(1, 1, this.width - 2, ROW_HEIGHT - 3, 3)
      .fill(hover ? 0x28413e : 0x192a2e).stroke({ width: 1, color: hover ? 0x65c5ae : 0x524535 })
      .roundRect(4, 3, 34, 34, 3).fill(0x101c21).stroke({ width: 1, color: 0x756149 });
  }

  onMouseEnter(event) {
    this._hovered = true;
    this.paint(true);
    tooltips.showImmediate(this.equipment.serial, event.clientX, event.clientY, this.title);
  }
  onMouseLeave() { this._hovered = false; this.paint(false); tooltips.scheduleHide(120); }
  dispose() {
    if (this._hovered) tooltips.scheduleHide(0);
    super.dispose();
  }
  onClick(button) { if (!button && !this.hooks.onTarget(this)) this.hooks.onDropHeld(this); }
  onDragStart(button) { if (!button) this.hooks.onLift(this); }
  onDoubleClick(button) { if (!button) this.hooks.onUse(this); }
}

class Vitals extends Control {
  constructor() {
    super();
    this.setSize(380, 35);
    this.setLayoutId('vitals');
    this.bars = new Graphics();
    this.node.addChild(this.bars);
    this.keyboardFocusable = true;
    this.values = ['Health', 'Mana', 'Stamina'].map((name, i) => {
      const label = this.add(new Label(name, { fontSize: 11, fontWeight: 600, hue: 0xf1dfbf }));
      const id = 'vitals-' + name.toLowerCase();
      label.setLayoutId(id + '-caption');
      centered(label, i * 130 + 26, 10, 52, 16);
      return this.add(new Label('', { fontSize: 12, fontWeight: 600 })).setLayoutId(id + '-value');
    });
  }
  update(player) {
    const values = [
      ['Health', player.hp ?? player.hits, player.hpMax ?? player.hitsMax, 0xed8773],
      ['Mana', player.mana ?? player.mp, player.manaMax ?? player.mpMax, 0x85b9eb],
      ['Stamina', player.stam ?? player.st, player.stamMax ?? player.stMax, 0x65c5ae],
    ];
    const text = values.map(([label, cur, max]) => label + ' ' + (max ? (cur ?? 0) + '/' + max : '–')).join('\n');
    if (text === this.text) return;
    this.text = text;
    const g = this.bars.clear();
    values.forEach(([, cur, max, color], i) => {
      const x = 130 * i, y = 22;
      const value = this.values[i];
      value.setText(max ? (cur ?? 0) + '/' + max : '–');
      value.setHue(color);
      centered(value, x + 91, 10, 56, 16);
      const w = Math.round(117 * Math.max(0, Math.min(1, max ? (cur || 0) / max : 0)));
      g.roundRect(x + .5, y, 119, 7, 2).fill(0x071013).stroke({ width: 1, color: 0x594c3e });
      if (w) {
        g.rect(x + 1.5, y + 1, w, 5).fill(color);
        g.rect(x + 1.5, y + 1, w, 1).fill({ color: 0xffffff, alpha: .42 });
        g.rect(x + 1.5, y + 4, w, 2).fill({ color: 0x000000, alpha: .24 });
      }
    });
  }
  onClick(button) { if (!button) bus.emit('macro:gump', { kind: 'status' }); }
  onMouseEnter(event) { tooltips.showText(event.clientX, event.clientY, this.text); }
  onMouseLeave() { tooltips.scheduleHide(120); }
}

// The transparent part of this control must let the portrait underneath
// receive pixel hits. Mount the actual list only on demand.
export class PaperdollGear extends Control {
  constructor(hooks, layout) {
    super();
    this.hooks = hooks;
    this.layout = layout;
    this.setLayoutId('gear');
    this.setSize(layout.width, layout.height);
    this.sockets = new Map();
    EQUIPMENT_RACKS.forEach((rack, side) => {
      const left = layout.racks[side];
      const heading = this.add(new Label(side ? 'APPAREL' : 'ARMOR', {
        fontSize: 11, fontWeight: 600, hue: 0xd7b378,
      }));
      heading.setLayoutId(side ? 'gear-apparel' : 'gear-armor');
      centered(heading, left + 44, 64, 87, 16);
      rack.forEach((entry, n) => {
        const socket = this.add(new GearSocket(entry, layout.slot, hooks));
        socket.setPosition(left + n % 2 * layout.slotSpacing, layout.slotTop + (n >> 1) * layout.slotSpacing);
        this.sockets.set(entry[0], socket);
      });
    });
    this.bag = this.add(new GearSocket([LAYER_BACKPACK, 'Backpack', 'bag'], 34, hooks));
    this.bag.setPosition(245, 316);
    this.toggle = new PaperdollAction({ width: 109, height: 34, label: 'Gear', symbol: 'list' });
    this.toggle.setLayoutId('action-gear');
    this.toggle.setPosition(16, 316);
    this.toggle.onClick = () => {
      this.toggle.selected = !this.toggle.selected;
      if (!this.area) this._mountList();
      this.area.visible = this.toggle.selected;
      this.area._applyPageVisibility();
      this.hooks.onPreviewLeave();
      this.update(this.player);
      this.hooks.onLayoutChanged?.();
    };
    this.add(this.toggle);
    this.vitals = new Vitals();
    this.vitals.setPosition(16, 359);
    this.add(this.vitals);
    this.entries = new Map();
  }

  hitTest(x, y) {
    return this.children.some(c => c.acceptMouseInput && c.visible && c.hitTest(x - c.x, y - c.y));
  }

  _mountList() {
    const { x, y, w, h } = this.layout.portrait;
    this.area = new GearList({ width: w - 4, height: h - 4, autoHideScrollbar: true });
    this.area.setLayoutId('gear-list');
    this.area.setPosition(x + 2, y + 2);
    this.area.node.addChildAt(new Graphics().rect(-1, -1, w - 2, h - 2).fill(0x10191e), 0);
    this.empty = new Label('No gear equipped', { hue: 0xe9d2a2, fontSize: 13 });
    this.empty.setLayoutId('gear-empty');
    centered(this.empty, (w - 4) / 2, (h - 4) / 2, w - 24, 24);
    this.area.add(this.empty);
    this.add(this.area);
  }

  update(player) {
    this.player = player;
    const worn = player?.equipment;
    this.updateStats(player);
    let count = 0;
    for (const [id, socket] of this.sockets) {
      const item = worn?.get(id);
      socket.update(item);
      if (item) count++;
    }
    this.bag.update(worn?.get(LAYER_BACKPACK));
    const label = this.toggle.selected ? 'Portrait' : 'Gear  ·  ' + count;
    if (this.toggle._captionText !== label) this.toggle.setLabel(label);
    if (!this.area?.visible) return;
    this.area.beginBulkUpdate();
    try {
      this.area.setContentHeight(count * ROW_HEIGHT + 6);
      let y = 3;
      for (const id of SLOTS.keys()) {
        const item = worn?.get(id);
        let row = this.entries.get(id);
        if (!item) {
          if (row) { row.dispose(); this.entries.delete(id); }
          continue;
        }
        if (!row) {
          row = new GearEntry(id, this.hooks);
          this.area.add(row);
          this.entries.set(id, row);
        }
        row.setPosition(3, y);
        row.update(item, this.area.contentWidth - 6);
        y += ROW_HEIGHT;
      }
      this.empty.visible = count === 0;
      this.empty._applyPageVisibility();
    } finally { this.area.endBulkUpdate(); }
  }

  updateStats(player) {
    this.vitals.update(player ?? {});
    this.bag.updateWeight(player);
  }

  highlight(layer) {
    if (this.highlighted === layer) return;
    this.sockets.get(this.highlighted)?.highlight(false);
    this.sockets.get(layer)?.highlight(true);
    this.highlighted = layer;
  }
}
