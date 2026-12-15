// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assets } from '../src/assets/asset-manager.js';
import { world } from '../src/world/world.js';
import { bus } from '../src/core/event-bus.js';
import { AdminPanelLink } from '../src/managers/admin-panel-link.js';
import { CommandPanel } from '../src/managers/command-panel.js';
import { ownsGumpKey, uiManagerInstance } from '../src/ui/ui-manager-singleton.js';
import { packCanvasColor } from '../src/shared/radar-color.js';
import { MinimapGump } from '../src/ui/gumps/minimap-gump.js';
import { minimapPosition } from '../src/ui/gumps/minimap-layout.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe('minimap layout', () => {
  it.each([.75, 1, 1.25, 1.5, 2])('uncovers a saved position behind Commands at %sx', scale => {
    const viewport = { width: 1280 / scale, height: 740 / scale };
    const panel = { left: 972 / scale, right: 1272 / scale, top: 8 / scale, bottom: 396 / scale };
    const radar = { x: viewport.width - 166, y: 64, width: 156, height: 187 };
    const p = minimapPosition(radar, viewport, [panel]);
    expect(p.scale).toBe(1);
    expect(p.x + radar.width <= panel.left || p.y >= panel.bottom).toBe(true);
    expect(p.x).toBeGreaterThanOrEqual(0);
    expect(p.y + radar.height).toBeLessThanOrEqual(viewport.height);
    expect(minimapPosition(radar, viewport, [])).toMatchObject({ x: radar.x, y: radar.y });
  });

  it('shrinks between the command list and the journal on a narrow display', () => {
    const p = minimapPosition({ x: 30, y: 64, width: 156, height: 187 },
      { width: 195, height: 392 }, [
        { left: 41, right: 191, top: 4, bottom: 209 },
        { left: 4, right: 154, top: 336, bottom: 392 },
      ]);
    expect(p.y).toBeGreaterThanOrEqual(209);
    expect(p.y + 187 * p.scale).toBeLessThanOrEqual(336);
    expect(p.scale).toBeGreaterThanOrEqual(.6);
  });
});

it('keeps Commands clear of the zoom strip, including after opening and closing its list', () => {
  vi.stubGlobal('innerWidth', 1280);
  localStorage.removeItem('uo.cmdPanel.collapsed');
  const commands = new CommandPanel({ domMount: el => {
    document.body.append(el);
    return () => el.remove();
  } });
  try {
    const panel = document.getElementById('uo-cmd-panel');
    const header = document.getElementById('uo-cmd-head');
    commands.fitGameFrame(1265, 65);
    expect(panel.style.top).toBe('73px');
    commands.fitGameFrame(1150, 98);
    expect(panel.style.top).toBe('8px');
    header.click();
    expect(panel.style.top).toBe('106px');
    header.click();
    expect(panel.style.top).toBe('8px');
  } finally {
    commands.destroy();
    localStorage.removeItem('uo.cmdPanel.collapsed');
  }
});

it('reserves typing, movement keys and Enter for focused text fields while preserving Escape', () => {
  const previous = uiManagerInstance.get();
  const ui = { focused: { acceptKeyboardInput: true } };
  uiManagerInstance.set(ui);
  try {
    for (const key of ['o', 'g', 'r', 'e', '1', 'ArrowLeft', 'Enter']) {
      expect(ownsGumpKey({ key })).toBe(true);
    }
    expect(ownsGumpKey({ key: 'Escape' })).toBe(false);
    ui.focused = null;
    expect(ownsGumpKey({ key: 'o' })).toBe(false);
  } finally { uiManagerInstance.set(previous); }
});

describe('minimap radar', () => {
  it('draws Green Acres at full facet coordinates, refreshes items, and switches facets', () => {
    const radar = Object.create(MinimapGump.prototype);
    const data = new Uint8ClampedArray(128 * 128 * 4);
    const update = vi.fn();
    Object.assign(radar, {
      _ctx: { createImageData: () => ({ data }), putImageData: vi.fn() },
      _texture: { source: { update } },
      _scenery: new Uint32Array(128 * 128),
      _heights: new Int16Array(64 * 64),
    });
    const previous = { player: world.player, radarcol: assets.radarcol };
    const player = { x: 5760, y: 1152, map: 1, serial: 1 };
    const house = { x: 5761, y: 1153, z: 0, multiId: 0 };
    const items = [house, { x: 5764, y: 1155, z: 3, itemId: 1, parent: 42 }];
    const pixel = (dx, dy) => radar._pixelsU32[(64 + dy * 2) * 128 + 64 + dx * 2];
    const packed = id => packCanvasColor(id) >>> 0;
    vi.spyOn(assets, 'landAt').mockImplementation((x, y, facet) => facet === 1 ? null : { id: 3 });
    vi.spyOn(assets, 'staticsAt').mockImplementation((bx, by, facet) =>
      facet === 1 && bx === 720 && by === 144 ? [{ x: 3, y: 3, z: 1, id: 1 }] : []);
    vi.spyOn(assets, 'isMapRegionLoaded').mockReturnValue(true);
    vi.spyOn(assets, 'multiTiles').mockReturnValue([
      { x: 2, y: 2, z: 10, id: 2, visible: true },
      { x: 2, y: 2, z: 12, id: 1, visible: false },
    ]);
    vi.spyOn(world, 'forEachItemNear').mockImplementation((x, y, facet, radius, visit) => items.forEach(visit));
    vi.spyOn(world, 'forEachMobileNear').mockImplementation(() => {});
    try {
      world.player = player;
      assets.radarcol = { land: [0, 0, 0, 0x27562d], statics: [0, 0x908478, 0xaf8862] };
      radar._render();
      expect(pixel(3, 3)).toBe(packed(0xaf8862));
      expect(pixel(4, 3)).not.toBe(packed(0x908478));
      expect(pixel(4, 3)).not.toBe(packed(0));
      radar._render();
      expect(update).toHaveBeenCalledOnce();
      items.shift();
      radar._lastItemRev--;
      radar._render();
      expect(pixel(3, 3)).toBe(packed(0x908478));
      Object.assign(player, { map: 0, x: 1497, y: 1620 });
      radar._render();
      expect(pixel(3, 3)).toBe(packed(0x27562d));
    } finally {
      world.player = previous.player;
      assets.radarcol = previous.radarcol;
    }
  });
});

it('keeps the GM Land link beside Debug and removes it on disconnect', () => {
  vi.stubGlobal('location', { search: '?gmLand=16001&gmAdmin=16002' });
  document.body.innerHTML = '<div id="dom-ui"><div class="uo-hud-title"><button>Debug</button></div></div>';
  const link = new AdminPanelLink();
  try {
    bus.emit('shard:commands', { accessLevel: 'GM' });
    const action = document.querySelector('.uo-hud-title > button + a');
    expect(action.textContent).toBe('GM Land ↗');
    expect(action.href).toBe('http://127.0.0.1:16002/#gmland');
    bus.emit('net:close');
    expect(action.isConnected).toBe(false);
  } finally {
    link.destroy();
  }
});
