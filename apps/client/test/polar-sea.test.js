import { describe, it, expect, vi } from 'vitest';
import { acceptRegionalScene, regionalScene } from '../src/world/regional-scene.js';
import { crystalSprite, surfaceAt, shine, paintReflections } from '../src/renderer/polar-sea.js';
import { FLAG_WET } from '../src/shared/tiledata-flags.js';
vi.mock('../src/assets/asset-manager.js', () => ({ assets: {} }));

const circle = () => {
  const stones = [1, 2, 3].map((serial) => ({ serial, x: serial + 3, y: 4, z: 0 }));
  const w = {
    player: { serial: 20, x: 5, y: 5 },
    mapId: 1,
    items: new Map(stones.map((s) => [s.serial, { ...s, map: 1, itemId: 0x2fe6 }])),
  };
  const aurora = { map: 1, seed: 317, phase: 1, radius: 52, note: 0, x: 5, y: 5, z: 0, stones };
  return { w, aurora, p: { viewer: 20, at: 1, map: 1, fronts: [], scars: [], aurora } };
};
describe('The northern coast', () => {
  it('isolates event data, ignores stale updates, fades at distance and times out', () => {
    const { w, p } = circle();
    expect(acceptRegionalScene(w, p, 100)).toBe(true);
    p.aurora.stones[0].x = 0;
    expect(w.aurora.stones[0].x).toBe(4);
    expect(w.aurora.intensity).toBe(1);
    expect(acceptRegionalScene(w, { ...p, at: 0, aurora: null }, 110)).toBe(false);
    w.player.x += 44;
    regionalScene(w, 200);
    expect(w.aurora.intensity).toBeCloseTo(0.5);
    regionalScene(w, 20100);
    expect(w.aurora).toBeNull();
  });
  it('clears on map change, explicit stop and invalid stones', () => {
    const { w, p, aurora } = circle();
    for (const a of [
      null,
      { ...aurora, note: 3 },
      { ...aurora, phase: 4 },
      { ...aurora, seed: 0 },
      { ...aurora, map: 2 },
      { ...aurora, stones: aurora.stones.map((x) => ({ ...x, serial: 3 })) },
    ]) {
      acceptRegionalScene(w, p, 150);
      expect(w.aurora).toBeTruthy();
      acceptRegionalScene(w, { ...p, aurora: a }, 160);
      expect(w.aurora).toBeNull();
    }
    acceptRegionalScene(w, p, 200);
    w.mapId = 2;
    regionalScene(w, 201);
    expect(w.aurora).toBeNull();
  });
  it('requires a visible, uncovered crystal on the right tile', () => {
    const { w, aurora } = circle(),
      s = aurora.stones[0];
    const sprite = { visible: true, parent: {}, alpha: 1 };
    const tiles = { items: new Map([[s.serial, { sprite }]]) };
    const visible = (field) => !!crystalSprite(w, tiles, s, field);
    expect(visible()).toBe(true);
    expect(visible({ covered: () => true })).toBe(false);
    sprite.visible = false;
    expect(visible()).toBe(false);
    sprite.visible = true;
    const item = w.items.get(s.serial);
    for (const change of [{ x: 2 }, { z: 4 }, { map: 0 }, { itemId: 2 }, { parent: 2 }, { hidden: true }]) {
      w.items.set(s.serial, { ...item, ...change });
      expect(visible()).toBe(false);
    }
    w.items.clear();
    expect(visible()).toBe(false);
  });
  it('samples loaded snow and water, respecting decks and roofs', () => {
    const data = {
      tiledata: {
        statics: [
          { name: 'water', flags: FLAG_WET },
          { name: 'planks', flags: 0 },
        ],
      },
      landAt: () => ({ id: 0x11a, z: 0 }),
    };
    const stack = [],
      chunk = { ready: true, _active: true, floorTiles: new Map([[0, stack]]) };
    const tiles = { visuals: new Map([[0, chunk]]) };
    const read = (field) => surfaceAt(tiles, data, 0, 0, field);
    expect(read().water).toBe(false);
    stack.push({ id: 0, z: -5 });
    expect(read().water).toBe(true);
    expect(read({ covered: () => true })).toBeUndefined();
    stack.push({ id: 1, z: 0 });
    expect(read()).toBeUndefined();
    stack.length = 0;
    chunk.ready = false;
    expect(read()).toBeUndefined();
    for (let i = 0; i < 60; i++) {
      expect(shine(i, -i, 0)).toBeGreaterThan(0.67);
      expect(shine(0, i, i)).toBeLessThanOrEqual(1);
    }
  });
});

it('carries both green and violet ribbons over the sea without double-lighting tile edges', () => {
  const width = 35 * 24;
  const pixels = new Uint8ClampedArray(width * width * 4);
  paintReflections({ data: pixels, width });
  const read = (x, y) => pixels.slice((y * width + x) * 4, (y * width + x + 1) * 4);
  let emerald = false,
    violet = false;
  for (let i = 8; i < 26; i++) {
    const x = i * 24,
      y = 17 * 24;
    const [r, g] = read(x + 12, y + 12);
    emerald ||= g > r + 100;
    violet ||= r > g + 60;
    expect(read(x + 17, y + 17)).toEqual(read(x + 24 + 6, y + 6));
    expect(read(x + 17, y + 17)[3]).toBeGreaterThan(0);
    expect(read(x + 17, y + 17)[3]).toBeLessThan(172);
    expect(read(x, y)[3]).toBe(0);
  }
  expect(emerald && violet).toBe(true);
});
