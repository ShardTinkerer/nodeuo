// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Assets, Texture } from 'pixi.js';
import { assets } from '../src/assets/asset-manager.js';
import { bus } from '../src/core/event-bus.js';
import { decorateChronicle } from '../src/ui/chronicle-frame.js';
import { parseGumpLayout } from '../src/ui/gump-layout.js';
import { workbenchIcon, workbenchSymbol } from '../src/ui/gm-land-icons.js';

let menu;
beforeEach(() => {
  vi.stubGlobal('CanvasRenderingContext2D', class {});
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    createLinearGradient: () => ({ addColorStop: vi.fn() }),
    fillRect: vi.fn(),
    measureText(text) {
      return { width: text.length * 7, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3,
        actualBoundingBoxLeft: 0, actualBoundingBoxRight: text.length * 7 };
    },
  });
  vi.spyOn(assets, 'gumpTexture').mockResolvedValue(Texture.WHITE);
  vi.spyOn(Assets, 'load').mockResolvedValue(Texture.WHITE);
});
afterEach(() => {
  menu?.dispose();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const districts = [
  'Moonwell', 'Academy', 'Market', 'Arena', 'Building plot', 'Crypt', 'Lantern Row',
  'Stables', 'Endurance track', 'Thieves guild', 'Open field', 'Sea trials', 'Ember Vault', 'Field guide',
];
function fixture({ section = 10, override = false, guide = false } = {}) {
  const textLines = [];
  const layout = ['{ page 0 }{ resizepic 0 0 5054 610 500 }{ checkertrans 10 10 590 480 }'];
  const label = (x, y, width, name) =>
    layout.push(`{ croppedtext ${x} ${y} ${width} 23 1153 ${textLines.push(name) - 1} }`);
  const action = (x, y, width, name, id) => {
    label(x + 32, y + 1, width - 34, name);
    layout.push(`{ button ${x} ${y} ${id === section ? '4006 4005' : '4005 4006'} 1 0 ${id} }`);
  };
  label(24, 19, 385, 'GM Land   /   ' + (guide ? 'Field guide' : 'Travel'));
  for (let i = 0; i < 10; i++) {
    if (i === 6) label(53, 101 + i * 33, 108, 'Weather · GM');
    else action(21, 100 + i * 33, 142, 'Tab ' + i, 10 + i);
  }
  action(21, 454, 140, 'Moonwell', 50);
  action(override ? 202 : 176, 454, 132, 'Field kit', 51);
  if (guide) {
    label(176, 99, 414, 'Academy   ·   2 / 13');
    label(178, 136, 407, 'A short introduction');
    for (const y of [180, 216, 252]) label(178, y, 405, 'A step');
    action(178, 322, 201, 'Visit district', 111);
  } else {
    districts.forEach((name, i) => action(178 + i % 2 * 207, 142 + Math.floor(i / 2) * 36, 201, name, 101 + i));
  }
  const info = { gumpSerial: 0x474d4c42, serverSerial: 1, x: 54, y: 48, textLines, layout: layout.join('') };
  menu = parseGumpLayout(info);
  decorateChronicle(menu, info);
  return id => menu.children.find(c => c.buttonId === id);
}

it('draws distinct navigation and district icons without touching server button identities', () => {
  const navigation = Array.from({ length: 10 }, (_, i) => workbenchSymbol(10, i + 10, ''));
  const destinations = districts.map((name, i) => workbenchSymbol(10, i + 101, name));
  expect(new Set(navigation).size).toBe(10);
  expect(new Set(destinations).size).toBe(districts.length);
  for (const symbol of [...navigation, ...destinations]) {
    const icon = workbenchIcon(symbol);
    expect(icon.width).toBeGreaterThan(8);
    expect(icon.width).toBeLessThan(24);
    icon.destroy();
  }
  const button = fixture();
  const respond = vi.spyOn(menu, 'respond').mockImplementation(() => {});
  bus.emit('gump:opened', { gump: menu });
  expect(menu.node.scale.x).toBe(menu.contentScale);
  const district = button(107);
  expect(district.hitTest(165, 12)).toBe(true);
  expect(district.hitTest(204, 12)).toBe(false);
  district.onMouseEnter();
  district.onClick(0);
  district.onMouseLeave();
  expect(respond).toHaveBeenCalledExactlyOnceWith({ buttonId: 107 });
});

it('uses the station header in the field guide and does not create its own controls', () => {
  const button = fixture({ guide: true });
  expect(Assets.load).toHaveBeenCalledWith('/custom/ui/arcane-academy.webp');
  expect(button(111)._wrap.visible).toBe(false);
  expect(button(16)).toBeUndefined();
});

it('leaves custom server layouts alone when the footer was moved', () => {
  const button = fixture({ override: true });
  expect(button(10)._wrap.visible).toBe(true);
  expect(Assets.load).not.toHaveBeenCalled();
});
