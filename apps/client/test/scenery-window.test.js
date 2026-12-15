import { afterEach, describe, expect, it, vi } from 'vitest';
import { assets } from '../src/assets/asset-manager.js';
import { houseManager } from '../src/managers/house-manager.js';
import { ViewportReport } from '../src/net/viewport-report.js';
import { Camera } from '../src/renderer/camera.js';
import { _chunkIntersectsViewport } from '../src/renderer/chunk-visual.js';
import { screenToWorld } from '../src/renderer/iso.js';
import { TileRenderer } from '../src/renderer/tile-renderer.js';
import { world } from '../src/world/world.js';

afterEach(() => vi.restoreAllMocks());

describe('zoom-dependent NodeUO scenery window', () => {
  it('only advertises an open negotiated session and encodes the unscaled viewport', () => {
    const net = { send: vi.fn(() => true), isOpen: true, nodeUONegotiated: false };
    const report = new ViewportReport(net);
    const camera = { viewW: 1280, viewH: 800, zoom: 0.5 };
    report.update(camera, 0);
    net.nodeUONegotiated = true;
    net.isOpen = false;
    report.update(camera, 10);
    expect(net.send).not.toHaveBeenCalled();
    net.isOpen = true;
    report.update(camera, 20);
    report.update(camera, 40);
    expect(net.send).toHaveBeenCalledOnce();
    expect(Array.from(net.send.mock.calls[0][0])).toEqual([0xbf, 0, 13, 0, 5, 0, 0, 10, 0, 6, 64, 0, 0]);
    report.reset();
    report.update(camera, 50);
    expect(net.send).toHaveBeenCalledTimes(2);
  });

  it('coalesces resize and zoom bursts and retries a failed transmission', () => {
    const net = { send: vi.fn(() => true), isOpen: true, nodeUONegotiated: true };
    const report = new ViewportReport(net);
    const camera = { viewW: 800, viewH: 440, zoom: 1 };
    report.update(camera, 0);
    camera.viewW = 960;
    report.update(camera, 10);
    camera.zoom = 2;
    report.update(camera, 110);
    report.update(camera, 229);
    expect(net.send).toHaveBeenCalledOnce();
    net.send.mockReturnValueOnce(false);
    report.update(camera, 230);
    report.update(camera, 231);
    expect(net.send).toHaveBeenCalledTimes(2);
    report.update(camera, 730);
    expect(net.send).toHaveBeenCalledTimes(3);
    expect(Array.from(net.send.mock.calls[2][0].slice(5))).toEqual([0, 0, 1, 224, 0, 220, 0, 0]);
  });

  it.each([0.5, 1, 4])('covers screen corners and at least two blocks of overhang at %sx', (zoom) => {
    const camera = new Camera();
    Object.assign(camera, { zoom, viewW: 1280, viewH: 800 });
    const radius = camera.visibleTileRadius();
    for (const x of [-640, 640]) for (const y of [-400, 400]) {
      const corner = screenToWorld(x / zoom, y / zoom);
      expect(radius).toBeGreaterThanOrEqual(Math.max(Math.abs(corner.x), Math.abs(corner.y)) + 16);
    }
    if (zoom === 0.5) expect(radius).toBeLessThan(70);
  });

  it('keeps roof and edge artwork intersecting the screen when their land is outside it', () => {
    const viewport = { viewW: 800, viewH: 440, zoom: 1, centerZ: 0 };
    const old = assets.staticAtlas;
    vi.spyOn(assets, 'landAt').mockReturnValue({ z: 0 });
    const rows = vi.spyOn(assets, 'staticsAt').mockReturnValue([]);
    try {
      assets.staticAtlas = { tiles: { 11: { w: 44, h: 150 }, 12: { w: 240, h: 44 } } };
      expect(_chunkIntersectsViewport(12, 12, 80, 80, viewport, 48)).toBe(false);
      rows.mockReturnValue([{ id: 11, x: 0, y: 0, z: 100 }]);
      expect(_chunkIntersectsViewport(12, 12, 80, 80, viewport, 48)).toBe(true);
      rows.mockReturnValue([{ id: 12, x: 0, y: 7, z: 0 }]);
      expect(_chunkIntersectsViewport(11, 7, 80, 80, viewport, 48)).toBe(true);
      rows.mockReturnValue([]);
      expect(_chunkIntersectsViewport(11, 7, 80, 80, viewport, 48)).toBe(false);
    } finally { assets.staticAtlas = old; }
  });

  it('releases the extra overhang margin for a confirmed empty block', () => {
    const viewport = { viewW: 800, viewH: 440, zoom: 1, centerZ: 0 };
    vi.spyOn(assets, 'landAt').mockReturnValue({ z: 0 });
    const rows = vi.spyOn(assets, 'staticsAt').mockReturnValue(null);
    expect(_chunkIntersectsViewport(11, 11, 78, 78, viewport, 48)).toBe(true);
    rows.mockReturnValue([]);
    expect(_chunkIntersectsViewport(11, 11, 78, 78, viewport, 48)).toBe(false);
  });

  it('retains the visible part of a remote house and drops it on authoritative removal', () => {
    const scene = Object.create(TileRenderer.prototype);
    const foundation = { serial: 42, x: 150, y: 100 };
    const house = { serial: 42, bounds: { x0: 140, x1: 160, y0: 90, y1: 110 } };
    const item = vi.spyOn(world.items, 'get').mockReturnValue(foundation);
    vi.spyOn(houseManager, 'values').mockImplementation(() => [house].values());
    scene.items = new Map([[42, {}]]);
    scene._customHouseSprites = new Map([[42, []]]);
    scene._clearCustomHouse = vi.fn();
    scene._removeItem = vi.fn();
    scene._updateCustomHouseRange(100, 100, 41);
    scene._pruneItemOrphans();
    expect(scene._clearCustomHouse).not.toHaveBeenCalled();
    expect(scene._removeItem).not.toHaveBeenCalled();
    item.mockReturnValue(undefined);
    scene._updateCustomHouseRange(100, 100, 41);
    scene._pruneItemOrphans();
    expect(scene._clearCustomHouse).toHaveBeenCalledWith(42);
    expect(scene._removeItem).toHaveBeenCalledWith(42);
  });
});
