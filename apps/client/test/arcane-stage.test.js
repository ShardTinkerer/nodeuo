// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { Assets, Texture, Container } from 'pixi.js';
import { assets } from '../src/assets/asset-manager.js';
import { world } from '../src/world/world.js';
import { bus } from '../src/core/event-bus.js';
import { ArcaneStage } from '../src/renderer/arcane-stage.js';
import { decorateChronicle } from '../src/ui/chronicle-frame.js';
import { parseGumpLayout } from '../src/ui/gump-layout.js';

let menu, stage, previous;
beforeEach(() => {
  previous = world.player;
  vi.stubGlobal('CanvasRenderingContext2D', class {});
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    createLinearGradient: () => ({ addColorStop: vi.fn() }),
    fillRect: vi.fn(),
    measureText(text) {
      return {
        width: text.length * 7,
        actualBoundingBoxAscent: 10,
        actualBoundingBoxDescent: 3,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: text.length * 7,
      };
    },
  });
  vi.spyOn(assets, 'gumpTexture').mockResolvedValue(Texture.WHITE);
  vi.spyOn(Assets, 'load').mockResolvedValue(Texture.WHITE);
});
afterEach(() => {
  menu?.dispose();
  stage?.destroy();
  world.player = previous;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
function open(title, override = false) {
  const textLines = [title, 'Solar eclipse', 'Trammel   /   Full', 'Felucca   /   New'];
  const layout = ['{ page 0 }{ resizepic 0 0 5054 620 502 }{ checkertrans 10 10 600 482 }'];
  const buttons = ['Glass', 'Wires', 'House', 'Eras', 'Sky', 'Stage', 'Amber'];
  buttons.forEach((value, i) => {
    const x = i === 6 ? 30 : 20 + i * 98,
      y = i === 6 ? 140 : override ? 450 : 458;
    layout.push(
      `{ button ${x} ${y} 4005 4006 1 0 ${i + 1001} }{ croppedtext ${x + 33} ${y + 1} 61 23 1152 ${textLines.push(value) - 1} }`,
    );
  });
  const info = { gumpSerial: 0x41524353, serverSerial: 1, x: 10, y: 15, textLines, layout: layout.join(' ') };
  menu = parseGumpLayout(info);
  decorateChronicle(menu, info);
  return menu.children.find((c) => c.buttonId === 1001);
}
describe('Arcane Stage renderer', () => {
  it('only displays nearby valid effects on the same facet and releases them on expiry', () => {
    const layer = new Container();
    world.player = { x: 100, y: 100, z: 0, map: 1 };
    stage = new ArcaneStage(layer);
    const fx = {
      stage: {
        map: 1,
        tiles: [
          [100, 100, 0, 1, 1],
          [101, 100, 0, 2, 0],
          [150, 100, 0, 0, 1],
          [100, 100, 99, 1, 2],
          null,
          [100, 100, 0, 999, 1],
        ],
      },
    };
    bus.emit('fx:graphic', fx);
    bus.emit('fx:graphic', fx);
    expect(layer.children).toHaveLength(2);
    stage.tick(performance.now() + 6000);
    expect(layer.children).toHaveLength(0);
    bus.emit('fx:graphic', fx);
    bus.emit('net:session-reset');
    expect(layer.children).toHaveLength(0);
  });
  it.each([
    'The Glass Atelier',
    'The Observatory',
    'The Clockwork Bench',
    'The Folded House',
    'Harbour of Two Ages',
    'The Lantern Theatre',
  ])('retains the original response ID and a full button target in %s', (title) => {
    const button = open(title);
    expect(button.hitTest(74, 7)).toBe(true);
    expect(button.buttonId).toBe(1001);
    expect(Assets.load).toHaveBeenCalledOnce();
  });
  it('leaves a custom admin layout alone', () => {
    open('The Glass Atelier', true);
    expect(Assets.load).not.toHaveBeenCalled();
  });
});
