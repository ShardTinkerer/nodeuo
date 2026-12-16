// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Texture } from 'pixi.js';
import { OptionsGump, optionsCatalog } from '../src/ui/gumps/options-gump.js';
import { JournalGump } from '../src/ui/gumps/journal-gump.js';
import { messageManager, TextType } from '../src/managers/message-manager.js';
import { profile } from '../src/managers/profile-manager.js';
import { bus } from '../src/core/event-bus.js';
import { assets } from '../src/assets/asset-manager.js';

// The browser audit uses real font metrics. Keep Pixi controls and clipping
// here with deterministic metrics for the headless canvas.
vi.mock('pixi.js', async importOriginal => {
  const pixi = await importOriginal();
  class Text extends pixi.Container {
    constructor({ text, style }) {
      super();
      this.text = text;
      this.style = style;
      this.anchor = new pixi.Point();
    }
    get width() { return String(this.text).length * 7; }
    get height() { return 16; }
  }
  const CanvasTextMetrics = {
    measureText(text, style) {
      return { lines: new Array(Math.max(1, Math.ceil(text.length * 7 / style.wordWrapWidth))) };
    },
  };
  return { ...pixi, Text, CanvasTextMetrics };
});

let active;
const values = new Map();
beforeEach(() => {
  values.clear();
  vi.spyOn(assets, 'gumpTexture').mockResolvedValue(Texture.WHITE);
  vi.spyOn(profile, 'get').mockImplementation(path => values.get(path));
  vi.spyOn(profile, 'set').mockImplementation((path, value) => {
    values.set(path, value);
    bus.emit('profile:changed', { path, value });
  });
});
afterEach(() => {
  active?.dispose();
  active = null;
  vi.restoreAllMocks();
});

describe('Settings', () => {
  it('finds controls across categories, supports undo and restores native check faces after a tab switch', () => {
    values.set('audio.master', .7);
    values.set('audio.combatMusic', false);
    const panel = active = new OptionsGump();
    const options = optionsCatalog().flatMap(tab => tab.rows);
    expect(options).toHaveLength(253);
    expect(options.filter(row => row.path === 'video.enhanced2D').map(row => row.kind))
      .toEqual(['toggle']);
    expect(options.find(row => row.path === 'input.viewHotkey').options)
      .toEqual(['F8', 'Shift+F8', 'Ctrl+F8', 'F7', 'F9', 'Off']);
    expect(options.find(row => row.path === 'graphics.atmosphereProfile').options.map(o => o.value))
      .toEqual(['auto', 'classic', 'enhanced', 'cinematic']);
    expect(options.filter(row => row.path === 'graphics.blackWhiteOnDeath')).toHaveLength(1);
    expect(options.some(row => row.path === 'graphics.enableDeathScreen')).toBe(true);
    panel._search.setValue('master volume');
    const slider = panel._tabContent.find(c => typeof c.value === 'number');
    slider.onMouseDown(0, 0);
    expect(profile.get('audio.master')).toBe(0);
    panel._undo.onClick();
    expect(profile.get('audio.master')).toBe(.7);
    panel._search.setValue('combat music');
    const check = panel._tabContent.find(c => c._checkedPic);
    expect(check._checkedPic.node.visible).toBe(false);
    check.onClick();
    expect(profile.get('audio.combatMusic')).toBe(true);
    panel._showTab('graphics');
    panel._showTab('audio');
    expect(panel._search.value).toBe('');
    expect(panel._tabContent.find(c => c._checkedPic)._checkedPic.node.visible).toBe(true);
  });

  it('keeps content in one column on a compact screen and cancels drag listeners on tab changes', () => {
    vi.stubGlobal('innerWidth', 636);
    try {
      const panel = active = new OptionsGump();
      const slider = panel._tabContent.find(c => typeof c.value === 'number');
      slider.onMouseDown(0, 20, 0, { clientX: 43 });
    const previous = [...panel._tabContent];
      panel._showTab('graphics');
      expect(slider._stop).toBeNull();
    expect(previous.every(c => c.node.destroyed && c.parent == null)).toBe(true);
      const sliders = panel._tabContent.filter(c => typeof c.value === 'number');
      expect(sliders.length).toBeGreaterThan(3);
      expect(new Set(sliders.map(c => c.x)).size).toBe(1);
      expect(panel._contentScroll.contentHeight).toBeGreaterThan(panel._contentScroll.height);
    panel._contentScroll.scrollTo(120);
    panel._showTab('combat');
    expect(panel._contentScroll.scrollY).toBe(0);
    expect(panel._contentScroll.children).toEqual(panel._tabContent);
    } finally { vi.unstubAllGlobals(); }
  });
});

describe('Journal', () => {
  it('resizes the window, frame and viewport on drag and restores the result after reopening', () => {
    const journal = active = new JournalGump();
    const original = [journal.width, journal.height, journal._scroll.width, journal._scroll.height];
    journal._resizeHandle.onMouseDown(0, 5, 5, { clientX: 300, clientY: 210 });
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 390, clientY: 250 }));
    window.dispatchEvent(new MouseEvent('mouseup'));
    expect([journal.width, journal.height]).toEqual([original[0] + 90, original[1] + 40]);
    expect([journal._bg.width, journal._bg.height]).toEqual([journal.width, journal.height]);
    expect([journal._scroll.width, journal._scroll.height]).toEqual([original[2] + 90, original[3] + 40]);
    journal.dispose();
    active = new JournalGump();
    expect([active.width, active.height]).toEqual([original[0] + 90, original[1] + 40]);
  });

  it('avoids replaying normalized or ignored messages and hides internal markers', () => {
    const journal = active = new JournalGump();
    const previous = messageManager._installed;
    try {
      messageManager._installed = true;
      journal._appendRaw({ text: 'ignored' });
      journal._appendFromManager({ text: '@@OPEN_SAMPLE_GUMP@@data' });
      journal._appendFromManager({ text: 'Welcome', ts: 1000 });
      expect(journal._lines).toHaveLength(1);
      expect(journal._lines[0].time).toBe(1000);
      messageManager._installed = false;
      journal._appendRaw({ text: 'legacy' });
      expect(journal._lines).toHaveLength(2);
    } finally { messageManager._installed = previous; }
  });

  it('keeps long messages readable and limits live Pixi rows when pausing, filtering and resizing', () => {
    const journal = active = new JournalGump();
    for (let i = 0; i < 525; i++) journal._appendFromManager({ name: 'Isolde', text: 'A new message ' + i });
    journal._appendFromManager({ name: 'Elara', text: 'North docks '.repeat(17), textType: TextType.Party });
    journal._redraw();
    expect(journal._lines).toHaveLength(512);
    expect(journal._rowPool.length).toBeLessThan(30);
    expect(journal._atBottom()).toBe(true);
    journal._lockBtn.onClick();
    const offset = journal._scroll.scrollY;
    journal._appendFromManager({ name: 'System', text: 'Return to town.' });
    journal._redraw();
    expect(journal._newMessages).toBe(1);
    expect(journal._scroll.scrollY).toBe(offset);
    journal._search.setValue('ELARA');
    expect(journal._counter._cachedText).toBe('1 entry');
    const wide = journal._scroll.contentHeight;
    journal._resizeTo(360, 240);
    expect(journal._scroll.contentHeight).toBeGreaterThan(wide);
    expect(journal._bg.width).toBe(journal.width);
    profile.set('journalPrefs.hideTimestamps', true);
    journal._jumpLatest();
    expect(journal._rowPool[0].time.node.visible).toBe(false);
    expect(journal._scrollLocked).toBe(false);
  });

  it('makes all eight saved filters reachable and activates explicit damage messages', () => {
    const journal = active = new JournalGump();
    journal._resizeTo(360, 240);
    for (let i = 0; i < 8; i++) journal._saveCustomFilter({ label: 'Filter ' + i, expr: 'type:chat' });
    expect(journal._newFilterBtn.visible).toBe(false);
    expect(journal._tabs.some(tab => tab.id === journal._activeTab)).toBe(true);
    journal._deleteCustomFilter(journal._activeTab);
    expect(journal._newFilterBtn.visible).toBe(true);
    journal._appendFromManager({ name: 'Raven', text: '15', textType: TextType.Damage });
    journal._setTab('combat');
    expect(journal._counter._cachedText).toBe('1');
    expect(profile.get('ui.journal').customFilters).toHaveLength(7);
  });
});
