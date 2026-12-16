import { Graphics } from 'pixi.js';
import { Control } from '../control.js';
import { ItemPic } from '../controls/item-pic.js';
import { assets } from '../../assets/asset-manager.js';
import { dragDrop } from '../../managers/drag-drop.js';
import { tooltips } from '../../managers/tooltip-manager.js';
import {
  BRASS,
  GOLD,
  JADE,
  MUTED,
  SERIF,
  caption,
  drawFolio,
  FolioButton,
  FolioInput,
} from './folio-controls.js';

const ROW = 32;
const HEADER = 82;
const FOOT = 44;
const nameOrder = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

function itemName(item) {
  const tile = assets.tiledata?.statics?.[item.itemId];
  return (item.name?.trim() || tile?.name || `Item 0x${item.itemId.toString(16)}`).replace(
    /%([^%/]*)\/?([^%]*)%/g,
    (_, many, one) => (item.amount > 1 ? many : one),
  );
}

// Use a fixed number of rows even for a very full bank. Reuse the native
// entry actions and drop coordinates, including targeting and stack splits.
class ListRow extends Control {
  constructor(owner, entry, name, width, alt) {
    super();
    this.setSize(width, ROW);
    this.item = entry.item;
    this.gridX = entry.gridX ?? entry.item.gridX;
    this.gridY = entry.gridY ?? entry.item.gridY;
    owner._wireEntry(this);
    this._bg = this.node.addChild(new Graphics());
    const paint = (hover) =>
      this._bg
        .clear()
        .roundRect(0, 1, width, ROW - 2, 3)
        .fill(hover ? 0x29413f : alt ? 0x172b30 : 0x112125);
    paint(false);
    this.onMouseEnter = (e) => {
      paint(true);
      entry.onMouseEnter(e);
    };
    this.onMouseLeave = () => {
      if (!this.node.destroyed) paint(false);
      entry.onMouseLeave();
    };
    const icon = this.add(
      new ItemPic(entry.item.itemId, {
        hue: entry.item.hue,
        amount: entry.item.amount,
        maxWidth: 24,
        maxHeight: 24,
      }),
    );
    icon.setPosition(6, 4);
    const title = this.add(caption(name, 13));
    if (title.width > width - 116) title.node.scale.x = (width - 116) / title.width;
    title.setPosition(38, (ROW - title.height) / 2);
    const count = this.add(caption((entry.item.amount || 1).toLocaleString('en-US'), 13, JADE));
    count.setPosition(width - count.width - 8, (ROW - count.height) / 2);
    for (const child of this.children) child.acceptMouseInput = false;
  }
}

export class ContainerList extends Control {
  constructor(owner, name, back) {
    super();
    this.owner = owner;
    const scale = owner.contentScale * (owner._uiManager?.scale || 1);
    this.rows = Math.max(3, Math.min(8, Math.floor((innerHeight / scale - HEADER - FOOT - 12) / ROW)));
    this.setSize(Math.max(owner.width, 320), Math.max(owner.height, HEADER + FOOT + this.rows * ROW));
    this.offset = 0;
    this.byCount = false;
    this.isDragHandle = true;
    this._rows = [];
    this.node.addChild(new Graphics().rect(0, 0, this.width, this.height).fill(0x0b161b));
    drawFolio(this.node.addChild(new Graphics()), this.width, this.height, HEADER, FOOT);
    const title = this.add(caption(name, 16, GOLD, { font: SERIF, fontWeight: 600 }));
    title.setPosition(18, 15);
    title.isDragHandle = true;
    if (title.width > this.width - 128) title.node.scale.x = (this.width - 128) / title.width;
    this.add(new FolioButton(owner._gridMode ? 'Grid view' : 'Bag view', 86, back)).setPosition(
      this.width - 101,
      12,
    );
    this.search = this.add(new FolioInput(this.width - 126, 'Find an item'));
    this.search.setPosition(16, 45);
    this.search.onChange = () => {
      this.offset = 0;
      this.refresh();
    };
    this.sort = this.add(
      new FolioButton(
        'Name  ↑',
        86,
        () => {
          this.byCount = !this.byCount;
          this.sort.setLabel(this.byCount ? 'Amount  ↓' : 'Name  ↑');
          this.offset = 0;
          this.refresh();
        },
        { hue: GOLD },
      ),
    );
    this.sort.setPosition(this.width - 101, 46);
    this.status = this.add(caption('', 12, MUTED));
    this.status.setPosition(17, this.height - 32);
    this.empty = this.add(caption('', 13, MUTED));
    this.empty.setPosition(19, HEADER + 14);
    for (const [arrow, dir] of [
      ['‹', -1],
      ['›', 1],
    ]) {
      const step = this.add(
        new FolioButton(arrow, 32, () => this.scroll(dir * this.rows), { size: 18, hue: BRASS }),
      );
      step.setPosition(this.width - (dir < 0 ? 85 : 47), this.height - 38);
    }
  }

  refresh() {
    const term = this.search.value.trim().toLowerCase();
    this.items = [];
    for (const entry of this.owner._byItem.values()) {
      const name = itemName(entry.item);
      if (name.toLowerCase().includes(term)) this.items.push({ entry, name });
    }
    this.items.sort(
      (a, b) =>
        (this.byCount && (b.entry.item.amount || 1) - (a.entry.item.amount || 1)) ||
        nameOrder.compare(a.name, b.name) ||
        a.entry.item.serial - b.entry.item.serial,
    );
    this.offset = Math.min(this.offset, Math.max(0, this.items.length - this.rows));
    this.empty.setText(this.items.length ? '' : term ? 'No matching items' : 'Empty container');
    this.drawRows();
  }

  drawRows() {
    for (const row of this._rows) row.dispose();
    this._rows.length = 0;
    const end = Math.min(this.items.length, this.offset + this.rows);
    for (let i = this.offset; i < end; i++) {
      const { entry, name } = this.items[i];
      const row = this.add(new ListRow(this.owner, entry, name, this.width - 28, i % 2));
      row.setPosition(14, HEADER + ROW * (i - this.offset));
      this._rows.push(row);
    }
    const visible = end ? `${this.offset + 1}–${end} of ${this.items.length}` : '0 items';
    this.status.setText(`${visible}  ·  ${this.owner._totalWeight || 0} stones`);
  }

  scroll(delta) {
    const offset = Math.max(0, Math.min(this.items.length - this.rows, this.offset + delta));
    if (offset === this.offset) return;
    tooltips.hide();
    this.offset = offset;
    this.drawRows();
  }
  onWheel(delta) {
    this.scroll(Math.sign(delta));
  }
  onDrop(btn) {
    if (btn === 0 && dragDrop.isHolding()) this.owner._dropAtPixel(0xffff, 0xffff);
  }
}
