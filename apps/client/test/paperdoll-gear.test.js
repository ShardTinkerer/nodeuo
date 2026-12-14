// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Texture } from 'pixi.js';
import { assets } from '../src/assets/asset-manager.js';
import { WORN_LAYERS, LAYER_HAIR, LAYER_FACE, LAYER_BEARD, LAYER_BACKPACK, LAYER_HELM, LAYER_RING } from '../src/shared/layers.js';
import { PaperdollGear } from '../src/ui/controls/paperdoll-gear.js';
import { paperdollChromeLayout } from '../src/ui/originals-chrome.js';
import { PaperdollGump } from '../src/ui/gumps/paperdoll-gump.js';

let gear, hooks, layout;
const layerItem = layer => ({ serial: 0x40000000 + layer, itemId: 100 + layer, name: 'Equipment ' + layer });
beforeEach(() => {
  vi.stubGlobal('CanvasRenderingContext2D', class {});
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    measureText(text) {
      return { width: text.length * 7, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3,
        actualBoundingBoxLeft: 0, actualBoundingBoxRight: text.length * 7 };
    },
  });
  vi.spyOn(assets, 'staticTexture').mockResolvedValue(Texture.WHITE);
  hooks = {
    onPreviewEnter: vi.fn(), onPreviewLeave: vi.fn(), onTarget: vi.fn(), onUse: vi.fn(),
    onDropHeld: vi.fn(), onLift: vi.fn(),
  };
  layout = paperdollChromeLayout(true, false);
  gear = new PaperdollGear(hooks, layout);
});
afterEach(() => {
  gear?.dispose();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('paperdoll equipment view', () => {
  it('reserves one independent socket per playable clothing layer and leaves the portrait pickable', () => {
    const hidden = new Set([LAYER_HAIR, LAYER_FACE, LAYER_BEARD, LAYER_BACKPACK]);
    expect(new Set(gear.sockets.keys())).toEqual(new Set(WORN_LAYERS.filter(id => !hidden.has(id))));
    for (const socket of gear.sockets.values()) {
      const { x, y, width, height } = socket;
      for (const dx of [0, width - 1]) for (const dy of [0, height - 1]) {
        expect(gear.pickAt(x + dx, y + dy)?.control).toBe(socket);
      }
      expect(socket.empty.visible).toBe(true);
    }
    expect(gear.pickAt(layout.body.x + 90, layout.body.y + 100)).toBeNull();
    expect(paperdollChromeLayout(false).racks).toBeUndefined();
  });

  it('tracks a full outfit and removes stale items from both the rack and scrollable list', async () => {
    const equipment = new Map(WORN_LAYERS.map(id => [id, layerItem(id)]));
    gear.update({ equipment, hp: 82, hpMax: 96, weight: 67, maxWeight: 196 });
    expect(gear.bag.load._cachedText).toBe('67/196');
    expect(gear.vitals.values[0]._cachedText).toBe('82/96');
    gear.toggle.onClick();
    expect(gear.entries.size).toBe(20);
    expect(gear.area.contentHeight).toBeGreaterThan(gear.area.height);
    const ring = gear.sockets.get(LAYER_RING);
    expect(ring.empty.visible).toBe(false);
    expect(ring.icon).toBeTruthy();
    equipment.delete(LAYER_RING);
    gear.update({ equipment });
    await Promise.resolve();
    expect(ring.icon).toBeNull();
    expect(ring.empty.visible).toBe(true);
    expect(gear.entries.has(LAYER_RING)).toBe(false);
    gear.toggle.onClick();
    expect(gear.pickAt(layout.body.x + 90, layout.body.y + 100)).toBeNull();
  });

  it('routes target, drop and lift separately and keeps the pack attached', () => {
    const equipment = new Map([[LAYER_BACKPACK, layerItem(LAYER_BACKPACK)], [LAYER_HELM, layerItem(LAYER_HELM)]]);
    gear.update({ equipment });
    const helm = gear.sockets.get(LAYER_HELM);
    hooks.onTarget.mockReturnValueOnce(true);
    helm.onClick(0);
    expect(hooks.onDropHeld).not.toHaveBeenCalled();
    gear.bag.onDragStart(0);
    gear.sockets.get(LAYER_RING).onDragStart(0);
    helm.onDragStart(0);
    expect(hooks.onLift).toHaveBeenCalledExactlyOnceWith(helm);
    gear.bag.onDrop();
    expect(hooks.onDropHeld).toHaveBeenCalledExactlyOnceWith(gear.bag);
    gear.bag.onClick(0);
    gear.bag.onClick(0);
    gear.bag.onDoubleClick(0);
    expect(hooks.onUse).toHaveBeenCalledExactlyOnceWith(gear.bag);
  });

  it('scales and repositions a saved panel in logical coordinates on small screens', () => {
    const doll = { _chrome: layout, width: layout.width, height: layout.height, _uiManager: { scale: 1.25 },
      x: 800, y: 120, node: gear.node, setPosition(x, y) { this.x = x; this.y = y; }, _invalidateUiPickCache() {} };
    PaperdollGump.prototype._fitViewport.call(doll, { width: 360, height: 440 });
    expect(doll.contentScale).toBe(gear.node.scale.x);
    expect(doll.x + doll.width * doll.contentScale).toBeLessThanOrEqual(360 / 1.25);
    expect(doll.y + doll.height * doll.contentScale).toBeLessThanOrEqual(440 / 1.25);
  });
});
