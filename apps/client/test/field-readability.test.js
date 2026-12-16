// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Assets, Texture } from 'pixi.js';
import { assets } from '../src/assets/asset-manager.js';
import { loadCustomMobileFrame } from '../src/assets/asset-overrides.js';
import { profile } from '../src/managers/profile-manager.js';
import { systemCursor } from '../src/managers/system-cursor.js';
import { shoulderLuma } from '../src/renderer/field-light.js';
import { FieldTargets } from '../src/renderer/field-targets.js';
import { projectedCoverage } from '../src/renderer/occlusion-coverage.js';
import { fieldOcclusion } from '../src/renderer/roof-transitions.js';

afterEach(() => vi.restoreAllMocks());

describe('field readability', () => {
  it('uses the player floor and the land tile behind it, without probing the GPU', () => {
    const actor = { x: 100, y: 120, z: 15, map: 2 };
    const landAt = vi.fn((x) => ({ id: x === 100 ? 1 : 2, z: 15 }));
    const local = { landAt, radarcol: { land: [0, 0x000000, 0xffffff] } };
    expect(shoulderLuma(actor, local)).toBeCloseTo(0.5);
    expect(landAt.mock.calls).toEqual([
      [100, 120, 2],
      [99, 119, 2],
    ]);
    expect(shoulderLuma({ ...actor, z: 30 }, local)).toBe(-1);
    expect(shoulderLuma(actor, {})).toBe(-1);
  });
  it('respects transparent branches, head coverage and the opposite side of mirrored art', () => {
    const sprite = { width: 100, height: 140, scale: { x: 1 } };
    const mask = new Uint8Array(24 * 24);
    expect(projectedCoverage(sprite, 0, 40, mask)).toBe(0);
    for (let i = 0; i < 24; i++) mask.fill(255, 24 * i, 24 * i + 12);
    expect(projectedCoverage(sprite, 25, 40, mask)).toBe(1);
    sprite.scale.x = -1;
    expect(projectedCoverage(sprite, 25, 40, mask)).toBe(0);
    mask.fill(255, 0, 24 * 12);
    expect(projectedCoverage(sprite, 25, 40, mask)).toBeGreaterThan(0.5);
  });
  it('softens tall foreground props but preserves floors, open doors and classic visuals', () => {
    const prop = { x: 11, y: 11, z: 0, height: 16, sprite: { width: 50, height: 112 } };
    const fade = (t) => fieldOcclusion({ ...prop, ...t }, 10, 10, 0, 'smart', null, 1);
    expect(fade({})).toBeLessThan(0.4);
    expect(fade({ isSurface: true })).toBe(1);
    expect(fade({ isWall: true, isOpenDoor: true })).toBe(1);
    expect(fade({ x: 9, y: 9 })).toBe(1);
    expect(fieldOcclusion(prop, 10, 10, 0, null, null, 1)).toBe(1);
  });
  it.each([false, true])(
    'preserves the art hotspot when combat starts under a stationary cursor, dedicated %s',
    (dedicated) => {
      const cursor = new systemCursor.constructor();
      cursor._el = document.createElement('div');
      cursor._lastX = 121;
      cursor._lastY = 157;
      vi.spyOn(assets, 'paintCursor').mockImplementation(() => document.createElement('canvas'));
      vi.spyOn(assets, 'cursorMeta').mockReturnValue({ w: 30, h: 24 });
      vi.spyOn(assets, 'originalCursorMeta').mockReturnValue(dedicated ? { hotspotX: 4, hotspotY: 3 } : null);
      const enabled = vi.spyOn(profile, 'get').mockReturnValue(true);
      cursor.setOverride('attack');
      expect(cursor._el.querySelector('span')).not.toBeNull();
      expect(cursor._el.style.left).toBe(dedicated ? '117px' : '106px');
      expect(cursor._el.style.top).toBe(dedicated ? '154px' : '145px');
      expect(assets.paintCursor).toHaveBeenCalledWith(dedicated ? 'attack' : 'target-neutral', 1);
      enabled.mockReturnValue(false);
      cursor.setOverride('attack');
      expect(cursor._el.querySelector('span')).toBeNull();
      cursor.setOverride('target-beneficial');
      expect(cursor._el.querySelector('span')).toBeNull();
      document.body.style.cursor = '';
    },
  );
  it('keeps a recently picked silhouette through a bounded mask rollover', () => {
    const targets = new FieldTargets({ gc: { app: { renderer: {} } } }, {}, {});
    const pixels = { data: new Uint8Array(16) };
    targets.ctx = { canvas: {}, clearRect: vi.fn(), drawImage: vi.fn(), getImageData: vi.fn(() => pixels) };
    const tex = () => ({
      frame: { x: 0, y: 0, width: 2, height: 2 },
      source: { resource: { width: 2, tagName: 'IMG' } },
    });
    const actor = tex();
    const mask = targets.maskFor(actor);
    expect(mask.bits.byteLength).toBe(1);
    targets.bytes = 1024 * 1024;
    targets.maskFor(tex());
    expect(targets.maskFor(actor)).toBe(mask);
    expect(targets.ctx.getImageData).toHaveBeenCalledTimes(2);
    expect(targets.bytes).toBe(2);
  });
  it('rejects a stale custom frame without evicting its replacement in flight', async () => {
    const manager = new assets.constructor();
    manager._decodePool = { run: (_name, fn) => fn() };
    const old = Promise.withResolvers(),
      live = Promise.withResolvers();
    vi.spyOn(Assets, 'load').mockReturnValueOnce(old.promise).mockReturnValueOnce(live.promise);
    const frame = { frameCount: 1, meta: { customFile: 'rider.png', cx: 8, cy: 1, w: 16, h: 22 } };
    const before = loadCustomMobileFrame(manager, frame, 10, 32);
    manager.applyAssetOverrides({});
    const after = loadCustomMobileFrame(manager, frame, 10, 32);
    const next = manager._customMobileTextureLoads.get(10);
    old.resolve(new Texture({ source: Texture.WHITE.source }));
    expect(await before).toBeNull();
    expect(manager._mobileTextures.size).toBe(0);
    expect(manager._customMobileTextureLoads.get(10)).toBe(next);
    const texture = new Texture({ source: Texture.WHITE.source });
    live.resolve(texture);
    expect((await after).texture).toBe(texture);
    expect(manager._mobileTextures.get(10).texture).toBe(texture);
    expect(manager._customMobileTextureLoads.size).toBe(0);
    texture.destroy(false);
  });
});
