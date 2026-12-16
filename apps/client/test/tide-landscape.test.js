import { it, expect } from 'vitest';
import {
  coverFor,
  windbreaks,
  localCover,
  snowDepth,
  driftMask,
  driftWeight,
} from '../src/renderer/seasonal-ground.js';
import { spectralShip } from '../src/renderer/tide-atmosphere.js';
import { acceptRegionalScene, regionalScene } from '../src/world/regional-scene.js';

it('keeps shadows across chunk edges and skips walls and roofs when frosting art', () => {
  const d = { statics: [{ name: 'roof' }, { name: 'sapling' }, { name: 'oak tree' }, { name: 'grass' }] };
  expect([0, 1, 2, 3].map((id) => coverFor(id, d))).toEqual([0, 1, 2, 1]);
  expect(coverFor(0, { statics: [{ name: 'a cloak' }] })).toBe(0);
  const edge = {
    ready: true,
    _foliage: [{ x: 7, y: 1, sprite: { height: 120 } }],
    _tallStatics: [{ x: 6, y: 3, isWall: true, z: 0 }],
  };
  const f = windbreaks({ visuals: new Map([[0, edge]]) }, { cx: 1, cy: 0 });
  expect(localCover(f, 7, 1)).toBe(1);
  expect(localCover(f, 8, 1)).toBeGreaterThan(localCover(f, 9, 1));
  expect(snowDepth(7, 1, 1)).toBeLessThan(snowDepth(7, 1, 0) * 0.25);
  expect(localCover(f, 6, 4)).toBeGreaterThan(0);
  for (const t of [0, 0.25, 0.5, 0.75, 1])
    expect(driftWeight(driftMask(f, 6, 1), 1, t)).toBe(driftWeight(driftMask(f, 7, 1), 0, t));
});
it('decorates a visible ship only on a current, validated snapshot and drops it on travel or expiry', () => {
  const ghostShip = { map: 1, serial: 123, x: 104, y: 101, z: -5, intensity: 1 };
  const w = { mapId: 1, player: { x: 102, y: 101, z: -2, serial: 4 }, items: new Map() };
  const event = { at: 100, viewer: 4, map: 1, fronts: [], scars: [], ghostShip };
  expect(acceptRegionalScene(w, event, 100)).toBe(true);
  expect(spectralShip(w)).toBeUndefined();
  const h = { ...ghostShip, multiId: 0 };
  w.items.set(123, h);
  expect(spectralShip(w)).toBe(h);
  expect(acceptRegionalScene(w, { ...event, at: 99, ghostShip: null }, 101)).toBe(false);
  expect(spectralShip(w)).toBe(h);
  regionalScene(w, 20200);
  expect(spectralShip(w)).toBeUndefined();
  for (const bad of [{ map: 3 }, { intensity: 3 }, { x: -1 }, { serial: 0 }]) {
    acceptRegionalScene(w, { ...event, at: 20300, ghostShip: { ...ghostShip, ...bad } }, 20300);
    expect(w.maritime).toBeNull();
  }
  acceptRegionalScene(w, { ...event, at: 20400 }, 20400);
  w.mapId = 0;
  regionalScene(w, 20401);
  expect(w.maritime).toBeNull();
});
