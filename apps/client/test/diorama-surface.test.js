import { afterEach, describe, it, expect, vi } from 'vitest';
import { createMovement } from '../../server/src/world/movement-core.js';
import { assets } from '../src/assets/asset-manager.js';
import { world } from '../src/world/world.js';
import { isLocallyBlocked, resolveLocalStandingZ } from '../src/world/walkability.js';
import { createGeometry } from '../src/renderer/diorama-geometry.js';
import { drawTerrain } from '../src/renderer/diorama-ground.js';
import { drawFloors } from '../src/renderer/diorama-floors.js';
import { sampleNeighbourhood } from '../src/renderer/diorama-model.js';
import { bearingMix, createDioramaAudio } from '../src/renderer/diorama-audio.js';

const originalTiledata = assets.tiledata;
afterEach(() => {
  assets.tiledata = originalTiledata;
  vi.restoreAllMocks();
});

describe('Standing height from source tiles to 3D surfaces', () => {
  it.each([
    [0, -4, -5, 6],
    [3, 5, 6, 2],
    [-3, 8, 3, 2],
    [-1, -1, 0, 0],
  ])('matches shard land interpolation at corners %i, %i, %i, %i', (nw, ne, sw, se) => {
    const corners = [nw, ne, sw, se];
    const landAt = (x, y, map) => ({
      id: 3,
      z: map === 3 && x >= 80 && x <= 81 && y >= 80 && y <= 81 ? corners[x - 80 + (y - 80) * 2] : 0,
    });
    assets.tiledata = { land: { 3: { name: 'dirt' } }, statics: {} };
    vi.spyOn(assets, 'landAt').mockImplementation(landAt);
    vi.spyOn(assets, 'staticsAt').mockReturnValue([]);
    vi.spyOn(world, 'forEachItemNear').mockImplementation(() => {});
    const server = createMovement(
      {
        landAt: (map, x, y) => ({ tileId: 3, z: landAt(x, y, map).z }),
        staticsAt: () => [],
      },
      () => assets.tiledata,
    );
    const standing = server.findStandingZ(3, 80, 80, 0);
    expect(resolveLocalStandingZ(80, 80, 0, 3)).toBe(standing);
    const local = { player: { x: 80, y: 80, z: 0 }, mapId: 3, items: new Map() };
    const model = sampleNeighbourhood({}, local, assets, 6, null, { includePeople: false });
    const g = createGeometry();
    drawTerrain(g, model);
    const { data } = g.finish();
    const centres = [];
    for (let i = 0; i < data.length; i += 9) {
      if (!data[i] && !data[i + 2]) centres.push(Math.round(data[i + 1] * 7) + model.height);
    }
    expect(centres).toEqual(Array(4).fill(standing));
  });

  it('uses the correct facet and ignores an obstacle on another floor at an odd-height bridge', () => {
    assets.tiledata = { statics: { 10: { flags: 0x600, height: 7 }, 11: { flags: 0x40, height: 10 } } };
    vi.spyOn(assets, 'landAt').mockReturnValue({ id: 3, z: -15 });
    vi.spyOn(assets, 'staticsAt').mockImplementation((cx, cy, facet) =>
      facet === 3 ? [{ x: 0, y: 0, z: 25, id: 10 }] : [],
    );
    vi.spyOn(assets, 'suppInfo').mockReturnValue(null);
    vi.spyOn(world, 'forEachItemNear').mockImplementation((x, y, map, d, visit) => {
      visit({ x, y, z: 0, itemId: 11 });
    });
    expect(resolveLocalStandingZ(80, 80, 27, 3)).toBe(28);
    expect(isLocallyBlocked(80, 80, 27, 3)).toBe(false);
    const g = createGeometry();
    drawFloors(
      g,
      [{ x: 0, y: 25 / 7, z: 0, name: 'floor', height: 7, flags: 0x600 }],
      () => [0x555555, 11],
      new Map(),
      { objects: [] },
    );
    expect(g.finish().data[1]).toBeCloseTo(28 / 7);
  });
});

describe('First person spatial audio', () => {
  it('projects east and north onto the right vector and softens rear sources', () => {
    expect(bearingMix(4, 0, 0).pan).toBeGreaterThan(0.7);
    expect(bearingMix(4, 0, Math.PI).pan).toBeLessThan(-0.7);
    expect(bearingMix(0, -5, Math.PI / 2).pan).toBeLessThan(-0.7);
    expect(bearingMix(0, -5, 0).gain).toBeGreaterThan(bearingMix(0, 5, 0).gain);
    expect(bearingMix(0, 0, 1)).toEqual({ pan: 0, gain: 1 });
  });
  it('tracks a sustained sound during turns and restores 2D panning on disposal', () => {
    const mix = { gain: 0.5, pan: 0.4 };
    const manager = { ctx: { currentTime: 1, state: 'running' }, spatialMix: vi.fn(() => mix) };
    const audio = createDioramaAudio(manager);
    const pan = { setTargetAtTime: vi.fn() },
      gain = { setTargetAtTime: vi.fn() };
    const node = new globalThis.EventTarget();
    audio.update(0);
    audio.track({ node, listener: { x: 0, y: 0 }, source: { x: 3, y: 0 }, pan, gain, volume: 0.8, mix });
    expect(pan.value).toBeGreaterThan(0);
    audio.update(Math.PI);
    audio.update(Math.PI);
    expect(pan.setTargetAtTime).toHaveBeenCalledOnce();
    expect(pan.setTargetAtTime.mock.calls[0][0]).toBeLessThan(0);
    audio.dispose();
    expect(manager.cameraListener).toBeNull();
    expect(pan.setTargetAtTime.mock.calls.at(-1)[0]).toBe(mix.pan);
    expect(gain.setTargetAtTime.mock.calls.at(-1)[0]).toBe(0.4);
    expect(manager.spatialMix).not.toHaveBeenCalled();
  });
});
