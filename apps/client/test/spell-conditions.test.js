// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Container, Texture } from 'pixi.js';
import { Gump } from '../src/ui/gump.js';
import { UIManager } from '../src/ui/ui-manager.js';
import { Combobox } from '../src/ui/controls/combobox.js';
import { ScrollArea } from '../src/ui/controls/scroll-area.js';
import { SpellComposerGump } from '../src/ui/gumps/spell-composer-gump.js';
import { arcaneTemplates } from '../src/ui/arcane-templates.js';
import { assets } from '../src/assets/asset-manager.js';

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
  const CanvasTextMetrics = { measureText: text => ({ width: String(text).length * 7 }) };
  return { ...pixi, Text, CanvasTextMetrics };
});

let ui;
beforeEach(() => {
  vi.spyOn(assets, 'gumpTexture').mockResolvedValue(Texture.WHITE);
  ui = new UIManager(new Container());
  ui.setScale(1.25);
});
afterEach(() => {
  ui.destroy();
  vi.restoreAllMocks();
});

function click(root, x, y) {
  const clientX = (root.x + x * (root.contentScale || 1)) * ui.scale;
  const clientY = (root.y + y * (root.contentScale || 1)) * ui.scale;
  for (const type of ['mousedown', 'mouseup']) {
    window.dispatchEvent(new MouseEvent(type, { clientX, clientY, button: 0, cancelable: true }));
  }
}

function choose(root, combo, index) {
  click(root, combo.x + 8, combo.y + 8);
  const popup = combo._popup;
  expect(popup?.parent).toBe(root);
  click(root, popup.x + 8, popup.y + index * combo.height + 8);
  expect(combo._popup).toBeNull();
}

function composer() {
  const nodeTypes = ['health-gate', 'mana-gate', 'relation-gate'].map(id => ({ id, unlocked: true }));
  const payload = { catalog: { nodeTypes, availableScopes: ['target', 'caster', 'area'] } };
  const editor = ui.addGump(new SpellComposerGump({ payload }));
  editor.contentScale = .8;
  editor.node.scale.set(editor.contentScale);
  return editor;
}

describe('Spell graph inspector', () => {
  it.each(arcaneTemplates)('opens $name as an independent editable graph without a published identity', template => {
    const editor = composer();
    editor._loadDraft(template);
    expect(editor._draft()).toMatchObject({ name: template.name, id: null, spellId: null, graph: template.graph });
    for (const control of editor._nodeControls) {
      expect(control.x).toBeGreaterThanOrEqual(0);
      expect(control.x + control.width).toBeLessThanOrEqual(editor._canvas.contentWidth);
      expect(control.y + control.height).toBeLessThanOrEqual(editor._canvas.height);
    }
    editor._graph.nodes[0].x += 1;
    expect(editor._graph.nodes[0].x).not.toBe(template.graph.nodes[0].x);
  });

  it.each(['health-gate', 'mana-gate'])('edits %s with real scaled pointer hits and preserves the complementary comparison', type => {
    const editor = composer();
    editor._addNode(type);
    const gate = editor._graph.nodes.at(-1);
    expect(editor._amount.caption._cachedText).toBe('Threshold %');
    expect(editor._asset.node.visible).toBe(false);
    expect(editor._asset.caption.node.visible).toBe(false);
    expect(gate.config).toEqual({ scope: 'target', comparison: 'below', threshold: 50 });
    expect(editor._scope._values).toEqual(['target', 'caster']);
    choose(editor, editor._scope, 1);
    choose(editor, editor._variant, 3);
    editor._amount.setValue('25');
    editor._applyInspector();
    expect(gate.config).toEqual({ scope: 'caster', comparison: 'at-most', threshold: 25 });
    editor._selectNode('start');
    expect(editor._scope._values).toContain('area');
    expect(editor._amount.caption.node.visible).toBe(false);
    expect(editor._amount.node.visible).toBe(false);
    editor._selectNode(gate.id);
    expect(editor._amount.caption.node.visible).toBe(true);
    expect(editor._variant.value).toBe('at most');
    expect(editor._amount.value).toBe('25');
    editor._amount.setValue('100.1');
    editor._applyInspector();
    expect(gate.config.threshold).toBe(25);
    expect(editor._status._cachedText).toContain('whole percentage');
  });

  it('only shows fields used by the selected effect and preserves transform art ids', () => {
    const editor = composer();
    editor._addNode('transform');
    expect(editor._asset.node.visible).toBe(true);
    expect(editor._asset.caption._cachedText).toBe('Art ID');
    expect(editor._hue.caption.node.visible).toBe(true);
    expect(editor._scope.node.visible).toBe(false);
    editor._applyInspector();
    expect(editor._graph.nodes.at(-1).config.artId).toBe(0x0eed);
    editor._addNode('delay');
    expect(editor._duration.caption._cachedText).toBe('Delay (ms)');
    expect(editor._asset.caption.node.visible).toBe(false);
    expect(editor._hue.node.visible).toBe(false);
  });

  it('restores relation inversions and respects discovery locks', () => {
    const editor = composer();
    editor._addNode('relation-gate');
    const gate = editor._graph.nodes.at(-1);
    choose(editor, editor._scope, 1);
    choose(editor, editor._variant, 2);
    editor._applyInspector();
    expect(gate.config).toEqual({ relation: 'other', invert: true });
    editor._selectNode(gate.id);
    expect(editor._scope.value).toBe('target is not');
    editor.catalog.nodeTypes[0].unlocked = false;
    editor._addNode('health-gate');
    expect(editor._graph.nodes.at(-1)).toBe(gate);
  });
});

describe('Combobox popup', () => {
  it('aligns a nested picker above its scrolled head and passes original numeric ids', () => {
    const root = ui.addGump(new Gump());
    root.setSize(300, 240);
    const area = root.add(new ScrollArea({ width: 250, height: 190, contentHeight: 400 }));
    area.setPosition(20, 20);
    const items = Array.from({ length: 15 }, (_, id) => ({ id, label: 'Shade ' + id }));
    const combo = area.add(new Combobox({ items, value: 0 }));
    combo.onChange = vi.fn();
    combo.setPosition(10, 255);
    area.scrollTo(100);
    click(root, 35, 183);
    const popup = combo._popup;
    expect(popup.x).toBe(30);
    expect(popup.y + popup.height).toBe(174);
    popup.scrollTo(9999);
    click(root, popup.x + 10, popup.y + popup.height - 8);
    expect(combo.onChange).toHaveBeenCalledWith(14);
    expect(combo.value).toBe(14);
  });

  it('dismisses outside clicks and Escape, and closes before an onChange callback disposes the owner', () => {
    const root = ui.addGump(new Gump());
    root.setSize(240, 180);
    const combo = root.add(new Combobox({ values: ['a', 'b', 'c'] }));
    click(root, 12, 12);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(combo._popup).toBeNull();
    click(root, 12, 12);
    click(root, 220, 150);
    expect(combo._popup).toBeNull();
    combo.onChange = () => root.close();
    choose(root, combo, 1);
    expect(ui.gumps).not.toContain(root);
  });
});
