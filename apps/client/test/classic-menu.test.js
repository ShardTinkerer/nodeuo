// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Container } from 'pixi.js';
import { displayMenu, readMahjongPacket, readMenuResponse, tipWindow } from '@uo/protocol';
import { bus } from '../src/core/event-bus.js';
import { net } from '../src/net/net-client.js';
import { decodeOpenMenu, decodeTipWindow } from '../src/net/incoming.js';
import { UIManager } from '../src/ui/ui-manager.js';
import { uiManagerInstance } from '../src/ui/ui-manager-singleton.js';
import { installMenuGumpListener } from '../src/ui/gumps/menu-gump.js';
import { installTipNoticeListener } from '../src/ui/gumps/tip-notice-gump.js';
import { MahjongGump } from '../src/ui/gumps/mahjong-gump.js';

vi.mock('pixi.js', async importOriginal => {
  const pixi = await importOriginal();
  class MeasuredText extends pixi.Container {
    anchor = new pixi.Point();
    constructor({ text, style }) { super(); this.text = text; this.style = style; }
    get width() { return Array.from(this.text).length * 7; }
    get height() { return 14; }
  }
  return { ...pixi, Text: MeasuredText };
});
vi.mock('../src/assets/asset-manager.js', () => ({ assets: {
  gumpTexture: async () => null, staticTexture: async () => (await import('pixi.js')).Texture.WHITE,
} }));
vi.mock('../src/managers/profile-manager.js', () => ({ profile: { get: () => undefined, set: vi.fn() } }));
vi.mock('../src/managers/drag-drop.js', () => ({ dragDrop: { isHolding: () => false } }));
vi.mock('../src/world/world.js', () => ({ world: { player: { serial: 123 } } }));
vi.mock('../src/net/net-client.js', () => ({ net: { send: vi.fn() } }));

let ui, offMenu, offTip;
beforeEach(() => {
  localStorage.setItem('uo.reduced-motion', '1');
  ui = new UIManager(new Container());
  ui.setScale(1.25);
  uiManagerInstance.set(ui);
  offMenu = installMenuGumpListener();
  offTip = installTipNoticeListener();
});
afterEach(() => {
  offMenu();
  offTip();
  uiManagerInstance.set(null);
  ui.destroy();
  localStorage.clear();
  vi.clearAllMocks();
});

function click(panel, x, y, button = 0) {
  for (const type of ['mousedown', 'mouseup']) {
    window.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button,
      clientX: (panel.x + x) * ui.scale, clientY: (panel.y + y) * ui.scale }));
  }
}

describe('classic menu and tip controls', () => {
  it('uses the serial-first DA header for draws, discards, dice and exit', () => {
    const panel = ui.addGump(new MahjongGump(0x40000002));
    panel.updateTable({ players: [{ name: 'Scribe', serial: 123, seat: 0, score: 30000 }] });
    const tile = { number: 5, direction: 3, x: 115, y: 170, flipped: false };
    panel.updateTable({ sub: 4, tiles: [tile] });
    click(panel, 35, 348);
    panel.updateTable({ sub: 3, tiles: [{ ...tile, direction: 0, x: 165, y: 5, flipped: true, value: 31 }] });
    click(panel, 27, 254);
    click(panel, 143, 348);
    click(panel, 407, 348);
    expect(net.send.mock.calls.map(([packet]) => readMahjongPacket(packet).sub)).toEqual([0x17, 0x17, 0x0B, 6]);
    expect([...net.send.mock.calls.at(-1)[0]]).toEqual([0xDA, 0, 9, 0x40, 0, 0, 2, 0, 6]);
    expect(ui.gumps).toHaveLength(0);
  });

  it('picks an item with its 1-based position, graphic and hue', () => {
    const entries = [{ itemId: 0xF0E, hue: 0, label: 'A' }, { itemId: 0xF09, hue: 0x234, label: 'B' }];
    bus.emit('menu:open', decodeOpenMenu(displayMenu(0x80000001, 4, 'Pick one', entries)));
    const [panel] = ui.gumps;
    const row = panel._scroll.children.at(-1);
    click(panel, panel._scroll.x + 14, panel._scroll.y + row.y + 12);
    expect(ui.gumps).toHaveLength(0);
    expect(net.send).toHaveBeenCalledOnce();
    expect(readMenuResponse(net.send.mock.calls[0][0])).toEqual({
      dialogId: 0x80000001, menuId: 4, index: 2, itemId: 0xF09, hue: 0x234,
    });
  });
  it('keeps independent questions, clips long lists and cancels exactly once on right click', () => {
    const open = id => bus.emit('menu:open', decodeOpenMenu(displayMenu(id, 0, 'Choose', Array(60).fill('Answer'))));
    open(1); open(2); open(2);
    expect(ui.gumps).toHaveLength(2);
    const panel = ui.gumps.at(-1);
    expect(panel._scroll.contentHeight).toBeGreaterThan(panel._scroll.height);
    click(panel, 12, 9, 2);
    panel.close();
    expect(net.send).toHaveBeenCalledOnce();
    expect([...net.send.mock.calls[0][0]]).toEqual([0x7D, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(ui.gumps).toHaveLength(1);
  });
  it('navigates A6 tips with A7 and never shows navigation on notices', () => {
    for (const [direction, x] of [34, 270].entries()) {
      bus.emit('tip:window', decodeTipWindow(tipWindow(0x1203, 'One\nTwo')));
      click(ui.gumps.at(-1), x, 190);
      expect([...net.send.mock.calls.at(-1)[0]]).toEqual([0xA7, 0x12, 3, direction]);
      expect(ui.gumps).toHaveLength(0);
    }
    bus.emit('tip:window', decodeTipWindow(tipWindow(1, 'Notice', 2)));
    expect(ui.gumps[0].children.some(c => c._captionText === 'Next')).toBe(false);
    bus.emit('tip:cancel');
    expect(ui.gumps).toHaveLength(0);
  });
  it('rejects truncated fields and oversized classic menus', () => {
    const menu = displayMenu(1, 0, '', ['Yes']);
    menu[15] = 100;
    expect(decodeOpenMenu(menu)).toBeNull();
    const tip = tipWindow(1, 'Hello');
    tip[9]++;
    expect(decodeTipWindow(tip)).toBeNull();
    expect(() => displayMenu(1, 0, 'A'.repeat(256), ['B'])).toThrow(RangeError);
    expect(() => displayMenu(1, 0, 'A', Array(255).fill('B'.repeat(255)))).toThrow(RangeError);
  });
});
