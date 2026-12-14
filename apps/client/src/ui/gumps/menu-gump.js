// MenuGump — server-driven question or item list. Mirrors ClassicUO
// `Game/UI/Gumps/MenuGump.cs`. Triggered by 0x7C OpenMenu and replied
// to with 0x7D MenuResponse via outgoing.buildMenuResponse.
//
// Replies are keyed by both the server's serial and the menu ID.

import { Graphics } from 'pixi.js';
import { WindowGump } from './window-gump.js';
import { Label } from '../controls/label.js';
import { ItemPic } from '../controls/item-pic.js';
import { ScrollArea } from '../controls/scroll-area.js';
import { Button, ButtonAction } from '../controls/button.js';
import { Control } from '../control.js';
import { uiManagerInstance } from '../ui-manager-singleton.js';
import { net } from '../../net/net-client.js';
import { bus } from '../../core/event-bus.js';
import { buildMenuResponse } from '../../net/outgoing.js';

class MenuRow extends Control {
  constructor({ label, itemId, hue }, onClick) {
    super();
    this.width = 318;
    this._gfx = new Graphics();
    this.node.addChild(this._gfx);
    const inset = itemId ? 48 : 10;
    this._txt = new Label(label || (itemId ? 'Item ' + itemId : '(blank)'), {
      fontSize: 13, hue: 0xfff0c0, serverText: true, maxWidth: this.width - inset - 10,
    });
    this.height = Math.max(itemId ? 40 : 26, this._txt.height + 10);
    this._txt.setPosition(inset, Math.floor((this.height - this._txt.height) / 2));
    if (itemId) {
      const pic = new ItemPic(itemId, { hue, maxWidth: 32, maxHeight: 32 });
      pic.acceptMouseInput = false;
      pic.setPosition(7, Math.floor((this.height - 32) / 2));
      this.add(pic);
    }
    this.add(this._txt);
    this.acceptMouseInput = true;
    this._onClick = onClick;
    this._draw();
  }
  _draw(hover = false) {
    this._gfx.clear();
    this._gfx.rect(0, 0, this.width, this.height)
             .fill({ color: hover ? 0x40342a : 0x261a14 })
             .stroke({ width: 1, color: 0x4a3818 });
  }
  onMouseEnter() { this._draw(true); }
  onMouseLeave() { this._draw(false); }
  onClick(button = 0) { if (button === 0) this._onClick?.(); }
}

export class MenuGump extends WindowGump {
  constructor({ dialogId, menuId, title, items }) {
    const question = new Label(title, { fontSize: 14, hue: 0xffde86, serverText: true, maxWidth: 314 });
    const rows = items.map((item, idx) => new MenuRow(item, () => this._pick(idx + 1, item.itemId, item.hue)));
    const contentHeight = rows.reduce((total, row) => total + row.height + 3, title ? question.height + 10 : 0);
    const view = Math.min(contentHeight, 280);
    const h = view + 74;
    super({
      title: 'Choose an option', originalsChrome: true,
      width: 360, height: h,
      x: Math.max(0, ((globalThis.innerWidth || 800) - 360) / 2),
      y: Math.max(0, ((globalThis.innerHeight || 600) - h) / 2),
    });
    this._skipCloseHistory = true;
    this.dialogId = dialogId;
    this.menuId   = menuId;
    this._scroll = this.addContent(new ScrollArea({ width: 336, height: view, autoHideScrollbar: true }), 12, 28);
    this._scroll.beginBulkUpdate();
    let y = 0;
    if (title) {
      question.setPosition(2, 0);
      this._scroll.add(question);
      y = question.height + 10;
    } else question.dispose();
    for (const row of rows) {
      row.setPosition(0, y);
      this._scroll.add(row);
      y += row.height + 3;
    }
    this._scroll.endBulkUpdate();
    const cancel = new Button({ width: 90, height: 24, label: 'Cancel', action: ButtonAction.Activate });
    cancel.onClick = () => this.close();
    this.addContent(cancel, 135, h - 36);
  }

  get type() { return 'menu'; }

  _pick(index, itemGfx, itemHue) {
    if (this._answered) return;
    this._answered = true;
    try { net.send(buildMenuResponse(this.dialogId, this.menuId, index, itemGfx, itemHue)); }
    catch (e) { console.warn('[menu] response failed', e); }
    super.close();
  }

  close() { this._pick(0, 0, 0); }
}

export function installMenuGumpListener() {
  return bus.on('menu:open', (data) => {
    if (!data) return;
    const ui = uiManagerInstance.get();
    if (!ui) return;
    const menus = ui.gumps.filter(g => g instanceof MenuGump);
    const old = menus.find(g => g.dialogId === data.dialogId && g.menuId === data.menuId);
    if (old) ui.removeGump(old);
    if (!data.items?.length) return;
    if (!old && menus.length >= 16) ui.removeGump(menus[0]);
    ui.addGump(new MenuGump(data));
  });
}
