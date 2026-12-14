// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Texture } from 'pixi.js';
import { NodeUOJsonKind, NodeUOSpecializationMessage } from '@uo/nodeuo-protocol';
import { CraftGump, parseCraftPayload } from '../src/ui/gumps/craft-gump.js';
import { SpecializationGump } from '../src/ui/gumps/specialization-gump.js';
import { assets } from '../src/assets/asset-manager.js';
import { bus } from '../src/core/event-bus.js';
import { net } from '../src/net/net-client.js';

// Real control trees with predictable type metrics in the headless canvas.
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
  return { ...pixi, Text };
});

let active;
beforeEach(() => {
  vi.spyOn(assets, 'gumpTexture').mockResolvedValue(Texture.WHITE);
  vi.spyOn(assets, 'staticTexture').mockResolvedValue(Texture.WHITE);
  localStorage.clear();
});
afterEach(() => {
  active?.dispose();
  active = null;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function paths(available = 1) {
  const trees = [{ id: 'artisan', label: 'Artisan', nodes: [
    { id: 'first', label: 'Efficient Hands', description: 'Spend fewer resources.' },
    { id: 'second', label: 'Quality Focus', description: 'Improve quality.', requires: ['first'] },
  ] }];
  const state = { available, earned: available, spent: 0, allocations: {} };
  return active = new SpecializationGump({ requestId: 7, payload: { trees, state } });
}

function result(state, requestId = 7) {
  bus.emit('nodeuo:specializations', { kind: NodeUOSpecializationMessage.Result, requestId, payload: { state } });
}

describe('Specializations', () => {
  it('only enables affordable unlocked talents, awaits the matching server result and confirms refunds', () => {
    const send = vi.spyOn(net, 'sendNodeUOMessage').mockReturnValue(true);
    const panel = paths();
    const [first, second] = panel._rows;
    panel._reset.onClick();
    second.action.onClick();
    expect(send).not.toHaveBeenCalled();
    first.action.onClick();
    first.action.onClick();
    expect(send).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledWith(expect.objectContaining({
      kind: NodeUOJsonKind.Event, feature: 'character.specializations',
      payload: { operation: 'allocate', eventKind: NodeUOSpecializationMessage.Allocate, requestId: 7, data: { nodeId: 'first' } },
    }));
    const state = { available: 1, earned: 2, spent: 1, allocations: { first: 1 } };
    result(state, 77);
    expect(second.action.enabled).toBe(false);
    result(state);
    expect(first.action.enabled).toBe(false);
    expect(second.action.enabled).toBe(true);
    first.action.onClick();
    panel._reset.onClick();
    second.action.onClick();
    panel._close.onClick();
    expect(second.action.enabled).toBe(true);
    expect(send).toHaveBeenCalledOnce();
    panel._reset.onClick();
    panel._reset.onClick();
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.lastCall[0].payload.operation).toBe('reset');
    result({ available: 2, earned: 2, spent: 0, allocations: {} });
    expect(first.action.enabled).toBe(true);
    expect(second.action.enabled).toBe(false);
  });

  it('recovers from a refused or timed-out send and stale allocations cannot be spent', () => {
    vi.useFakeTimers();
    const send = vi.spyOn(net, 'sendNodeUOMessage').mockReturnValueOnce(false).mockReturnValue(true);
    const panel = paths(0);
    const action = panel._rows[0].action;
    action.onClick();
    expect(send).not.toHaveBeenCalled();
    result({ available: 1 });
    action.onClick();
    expect(panel._message._rawText).toContain('Connection closed');
    expect(action.enabled).toBe(true);
    action.onClick();
    expect(action.enabled).toBe(false);
    vi.advanceTimersByTime(11000);
    expect(action.enabled).toBe(true);
  });
});

const workshop = () => {
  const payload = 'Tailoring|75|1|Cap|34|40|90|Leather|7609|1|Sewing%20kit|1:3:Hide|0.9|0.3|Plain:0:0,Spined:16:50;'
    + '2|Gloves|34|55|100|Studded|5062|1|Sewing%20kit|2:2:Thread|0.8|0.2|Plain:0:0,Spined:16:50;'
    + '3|Tunic|34|85|105|Plate|5068|1';
  return active = new CraftGump({ ...parseCraftPayload(payload), net: { sendCommand: vi.fn(() => true) } });
};

describe('Craft workshop', () => {
  it('keeps bounded rows and scrolls to the final actionable item of a large catalogue', () => {
    const recipes = Array.from({ length: 1000 }, (_, i) => ({ id: i + 1, name: String(1000 + i) }));
    const panel = active = new CraftGump({ recipes });
    panel._scroll.scrollTo(999999);
    const rows = panel._rows.filter(row => row.visible);
    expect(rows.length).toBeLessThan(16);
    const last = rows.at(-1);
    expect(last.recipe.id).toBe(1000);
    expect(last.y + last.height).toBe(panel._scroll.contentHeight);
    last.onMouseDown();
    last.onClick(0);
    expect(panel._selectedRecipe).toBe(last.recipe);
    panel._search.setValue('1555');
    expect(panel._scroll.scrollY).toBe(0);
    expect(panel._selectedRecipe.name).toBe('1555');
  });

  it('allows inspection of locked items but cannot craft stale or hidden selections', () => {
    const panel = workshop();
    panel._search.setValue('Plate');
    expect(panel._selectedRecipe.id).toBe(3);
    panel._craftButton.onClick();
    panel._filterButton.onClick();
    expect(panel._selectedRecipe).toBeNull();
    expect(panel._preview.node.visible).toBe(false);
    panel._craftButton.onClick();
    expect(panel._net.sendCommand).not.toHaveBeenCalled();
    panel._search.setValue('');
    panel._rows[1].star.onClick();
    panel._favoriteFilter.onClick();
    expect(panel._selectedRecipe.name).toBe('Gloves');
    panel._rows[0].star.onClick();
    expect(panel._selectedRecipe).toBeNull();
  });

  it('lets the server check mixed professions and resolves unnamed ingredients from local tile data', () => {
    const previous = assets.tiledata;
    try {
      assets.tiledata = { statics: { 77: { name: 'Iron ingot' } } };
      const sendCommand = vi.fn(() => true);
      const payload = 'all|0|4|Bell|38|50|90|Objects|20|1|Tinker|77:4:|0.6|0.1;5|Jug|12|90|110';
      const panel = active = new CraftGump({ ...parseCraftPayload(payload), net: { sendCommand } });
      panel._filterButton.onClick();
      expect(panel._filtered.map(row => row.id)).toEqual([4]);
      expect(panel._detailMeta._cachedText).toContain('4 × Iron ingot');
      panel._craftButton.onClick();
      expect(sendCommand).toHaveBeenCalledWith('craft 4');
    } finally { assets.tiledata = previous; }
  });

  it('retains the chosen material across filters and enforces a material-specific minimum', () => {
    const panel = workshop();
    panel._selectedRecipe.materials[1].skillReq = 90;
    panel._materialButton.onClick();
    panel._craftButton.onClick();
    expect(panel._net.sendCommand.mock.calls.flat()).toEqual(['craft material Spined']);
    panel._search.setValue('Tunic');
    panel._search.setValue('Cap');
    expect(panel._preview.hue).toBe(16);
    expect(panel._craftButton.enabled).toBe(false);
    panel._materialButton.onClick();
    expect(panel._craftButton.enabled).toBe(true);
  });

  it('retains the command format, totals ingredients and tracks a queue independently of selection', () => {
    const panel = workshop();
    const send = panel._net.sendCommand;
    panel._materialButton.onClick();
    expect(panel._preview.hue).toBe(16);
    panel._craftButton.onClick();
    panel._quantityInput.setValue('99');
    expect(panel._quantityInput.value).toBe('50');
    expect(panel._detailMeta._cachedText).toContain('150 × Hide');
    panel._craftButton.onClick();
    const progress = { recipeId: 1, total: 50, done: 2, status: 'working' };
    bus.emit('ui:craft:progress', progress);
    panel._search.setValue('Gloves');
    expect(panel._cancelButton.visible).toBe(true);
    panel._craftButton.onClick();
    panel._lastButton.onClick();
    panel._materialButton.onClick();
    panel._cancelButton.onClick();
    expect(send.mock.calls.flat()).toEqual(['craft material Spined', 'craft 1', 'craft batch 1 50', 'craft cancel']);
    bus.emit('ui:craft:progress', { ...progress, status: 'cancelled' });
    expect(panel._cancelButton.visible).toBe(false);
    expect(panel._craftButton.enabled).toBe(true);
    expect(panel._historyLabel._rawText).toContain('Cap');
  });
});
