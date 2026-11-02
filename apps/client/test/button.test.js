// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BufferImageSource, Texture } from 'pixi.js';
import { Button } from '../src/ui/controls/button.js';
import { assets } from '../src/assets/asset-manager.js';
import { uiSpritePool } from '../src/renderer/sprite-pool.js';

// Keep real Pixi textures, sprites, containers and the tracked pool setter.
// Only text measurement needs a canvas renderer, which this unit test omits.
vi.mock('pixi.js', async importOriginal => {
  const pixi = await importOriginal();
  class MeasuredText extends pixi.Container {
    constructor({ text, style }) {
      super();
      this.text = text;
      this.style = style;
      this.anchor = new pixi.Point();
    }
    get width() { return Array.from(this.text).length * 7 * this.scale.x; }
    get height() { return 14 * this.scale.y; }
  }
  return { ...pixi, Text: MeasuredText };
});
vi.mock('../src/assets/asset-manager.js', () => ({
  assets: { gumpTexture: vi.fn(), gumpSize: vi.fn(), placeholderTexture: vi.fn() },
}));

const NORMAL = 0x481, PRESSED = 0x483, OVER = 0x482;
let buttons, textures, faces;
function texture(width = 28, height = 21) {
  const source = new BufferImageSource({ resource: new Uint8Array(width * height * 4), width, height });
  const result = new Texture({ source });
  textures.push(result);
  return result;
}
function button(options = {}) {
  const result = new Button({ normalGumpId: NORMAL, pressedGumpId: PRESSED, ...options });
  buttons.push(result);
  return result;
}
function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}
async function settle() { await Promise.resolve(); await Promise.resolve(); }
function refs(value) { return value._uoLiveSpriteRefs ?? 0; }
function requests(id) { return assets.gumpTexture.mock.calls.filter(([value]) => value === id).length; }

beforeEach(() => {
  vi.resetAllMocks();
  buttons = []; textures = []; faces = new Map();
  localStorage.setItem('uo.reduced-motion', '1');
  assets.gumpSize.mockReturnValue({ w: 28, h: 21 });
  assets.gumpTexture.mockImplementation(id => Promise.resolve(faces.get(id) ?? null));
  assets.placeholderTexture.mockImplementation(() => texture(2, 2));
});
afterEach(() => {
  for (const value of buttons) if (!value.node.destroyed) value.dispose();
  uiSpritePool.destroyAll();
  for (const value of textures) value.destroy(true);
  localStorage.removeItem('uo.reduced-motion');
});

describe('Button face sizing and ownership', () => {
  it('renders an explicit caption without fetching tiny icon art or changing its bounds', async () => {
    const value = button({ width: 140, height: 22, label: 'Write check' });
    expect(value._captionFace).not.toBeNull();
    expect(value._sprite).toBeNull();
    value.onMouseEnter(); value.onMouseDown(0); value.onMouseUp(0);
    value.setLabel('A much longer bank action');
    await settle();
    expect([value.width, value.height]).toEqual([140, 22]);
    expect(assets.gumpTexture).not.toHaveBeenCalled();
    expect(value._label.width).toBeLessThanOrEqual(128);
    expect(value._label.scale.x).toBe(1);
  });

  it('uses atlas metadata immediately and adopts the loaded native dimensions', async () => {
    const pending = deferred(), normal = texture();
    assets.gumpTexture.mockReturnValue(pending.promise);
    const value = button();
    expect([value.width, value.height]).toEqual([28, 21]);
    expect(value._sprite).toBeNull();
    pending.resolve(normal); await settle();
    expect([value.width, value.height]).toEqual([28, 21]);
    expect(value._sprite.texture).toBe(normal);
    expect([value._sprite.width, value._sprite.height]).toEqual([28, 21]);
    expect(refs(normal)).toBe(1);
  });

  it.each([[140, 22, 1, 56, 1], [14, 14, .5, 0, 2]])(
    'contains explicit native art proportionally in %i×%i without enlarging it', async (width, height, scale, x, y) => {
      faces.set(NORMAL, texture());
      const value = button({ width, height, label: 'Native', artMode: 'native' });
      await settle();
      expect(value._captionFace).toBeNull();
      expect([value.width, value.height]).toEqual([width, height]);
      expect([value._sprite.scale.x, value._sprite.scale.y]).toEqual([scale, scale]);
      expect([value._sprite.x, value._sprite.y]).toEqual([x, y]);
    },
  );

  it('transfers exactly one live texture reference on each native state swap', async () => {
    const normal = texture(), pressed = texture(56, 42);
    faces.set(NORMAL, normal); faces.set(PRESSED, pressed);
    const value = button(); await settle();
    expect([refs(normal), refs(pressed)]).toEqual([1, 0]);
    value.onMouseDown(0); await settle();
    expect(value._sprite.texture).toBe(pressed);
    expect([value.width, value.height]).toEqual([28, 21]);
    expect([value._sprite.width, value._sprite.height]).toEqual([28, 21]);
    expect([refs(normal), refs(pressed)]).toEqual([0, 1]);
    value.onMouseUp(0); await settle();
    expect([refs(normal), refs(pressed)]).toEqual([1, 0]);
    value.dispose();
    expect([refs(normal), refs(pressed)]).toEqual([0, 0]);
  });

  it('coalesces repeated paints and ignores a pressed face that resolves after release', async () => {
    const normal = texture(), pressed = texture(), pending = deferred();
    faces.set(NORMAL, normal);
    assets.gumpTexture.mockImplementation(id => id === PRESSED ? pending.promise : Promise.resolve(faces.get(id)));
    const value = button(); await settle();
    value.onMouseDown(0); value._draw(); value._draw();
    expect(requests(PRESSED)).toBe(1);
    value.onMouseUp(0);
    pending.resolve(pressed); await settle();
    expect(value._sprite.texture).toBe(normal);
    expect([refs(normal), refs(pressed)]).toEqual([1, 0]);
  });

  it('honors the final press when press-release-press happens before the first load completes', async () => {
    const normal = texture(), pressed = texture(), pending = deferred();
    faces.set(NORMAL, normal);
    assets.gumpTexture.mockImplementation(id => id === PRESSED ? pending.promise : Promise.resolve(faces.get(id)));
    const value = button(); await settle();
    value.onMouseDown(0); value.onMouseUp(0); value.onMouseDown(0);
    pending.resolve(pressed); await settle();
    expect(value._pressed).toBe(true);
    expect(value._sprite.texture).toBe(pressed);
    expect([refs(normal), refs(pressed)]).toEqual([0, 1]);
  });

  it('does not let a late hover texture overwrite a newer pressed texture', async () => {
    const normal = texture(), pressed = texture(), over = texture();
    const hoverLoad = deferred(), pressLoad = deferred();
    faces.set(NORMAL, normal);
    assets.gumpTexture.mockImplementation(id => id === OVER ? hoverLoad.promise
      : id === PRESSED ? pressLoad.promise : Promise.resolve(faces.get(id)));
    const value = button({ overGumpId: OVER }); await settle();
    value.onMouseEnter(); value.onMouseDown(0);
    pressLoad.resolve(pressed); await settle();
    hoverLoad.resolve(over); await settle();
    expect(value._sprite.texture).toBe(pressed);
    expect([refs(normal), refs(pressed), refs(over)]).toEqual([0, 1, 0]);
  });

  it('does not append or retain native art that loads after disposal', async () => {
    const normal = texture(), pending = deferred();
    assets.gumpTexture.mockReturnValue(pending.promise);
    const value = button();
    value.dispose();
    pending.resolve(normal); await settle();
    expect(value.node.destroyed).toBe(true);
    expect(value._sprite).toBeNull();
    expect(refs(normal)).toBe(0);
    expect(uiSpritePool.stats().active).toBe(0);
  });

  it('does not retain a pending state texture when the mounted button is disposed', async () => {
    const normal = texture(), pressed = texture(), pending = deferred();
    faces.set(NORMAL, normal);
    assets.gumpTexture.mockImplementation(id => id === PRESSED ? pending.promise : Promise.resolve(faces.get(id)));
    const value = button(); await settle();
    value.onMouseDown(0); value.dispose();
    pending.resolve(pressed); await settle();
    expect([refs(normal), refs(pressed)]).toEqual([0, 0]);
    expect(uiSpritePool.stats().active).toBe(0);
  });

  it('releases native art when setLabel changes face kind and reacquires it when cleared', async () => {
    const normal = texture(); faces.set(NORMAL, normal);
    const value = button({ width: 100, height: 22 }); await settle();
    expect(refs(normal)).toBe(1);
    value.setLabel('Confirm');
    expect(value._captionFace).not.toBeNull();
    expect(value._sprite).toBeNull();
    expect(refs(normal)).toBe(0);
    value.setLabel(''); await settle();
    expect(value._captionFace).toBeNull();
    expect(value._sprite.texture).toBe(normal);
    expect(refs(normal)).toBe(1);
    value.setLabel('Confirm again');
    expect(refs(normal)).toBe(0);
    expect(uiSpritePool.stats().active).toBe(0);
    expect([value.width, value.height]).toEqual([100, 22]);
  });

  it('discards an in-flight native mount when setLabel selects the caption face', async () => {
    const normal = texture(), pending = deferred();
    assets.gumpTexture.mockReturnValue(pending.promise);
    const value = button({ width: 100, height: 22 });
    value.setLabel('Confirm');
    pending.resolve(normal); await settle();
    expect(value._captionFace).not.toBeNull();
    expect(value._sprite).toBeNull();
    expect(refs(normal)).toBe(0);
    expect(uiSpritePool.stats().active).toBe(0);
  });
});
