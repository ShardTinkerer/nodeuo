import { describe, expect, it } from 'vitest';
import { STRIDE, createGeometry } from '../src/renderer/diorama-geometry.js';
import { drawLife } from '../src/renderer/diorama-life.js';
import { sampleNeighbourhood } from '../src/renderer/diorama-model.js';
import { drawObjectOverrides, indexModels } from '../src/renderer/diorama-overrides.js';
import { sceneLamps } from '../src/renderer/diorama-mesh.js';

const blank = { name: '', flags: 0, height: 0, weight: 255, layer: 0, lightIndex: 0, animId: 0, flagsHi: 0 };
const local = [
  [0x2a5d],
  [0x2a65],
  [0x2a69],
  [0x2a7b],
  [0x2a71],
  [0x2a73],
  [0x2a75],
  [0x2a77],
  [0x2a79],
  [0x2a58, 1],
  [0x2ac0, 20, 0x1200040],
  [0x2a9b, 20, 0x200040],
  [0x207a, 5, 0x200040],
  [0x3b0f, 1, 0, 1, 30],
  [0x3d8e, 15],
  [0x3daa, 15, 0x40],
  [0x3d86, 15, 0x40],
  [0x3d98, 10, 0x1804004, 255, 0, 1],
];
function scene(id, meta, localCatalogue) {
  const item = { serial: 4, itemId: id, x: 10, y: 15, z: 0 };
  const world = { items: new Map([[4, item]]), player: { x: 10, y: 15, z: 0 }, mapId: 0 };
  const assets = {
    tiledata: { land: {}, statics: { [id]: meta } },
    staticAtlas: { tiles: { [id + 0x4000]: { w: 66, h: 72 } } },
    landAt: () => null,
    staticsAt: () => [],
  };
  return sampleNeighbourhood({}, world, assets, 6, null, { includePeople: false, localCatalogue });
}
function shape(o, x) {
  const g = createGeometry(560),
    fallback = [];
  drawLife(g, { objects: [{ ...o, x }] }, new Set(), [], fallback);
  return { ...g.finish(), fallback };
}

describe('Catalogue exhibits and parcels', () => {
  it('resolves unnamed furniture only for the local shard and the original metadata', () => {
    for (const [id, height = 0, flags = 0, weight = 255, lightIndex = 0, layer = 0] of local) {
      const row = { ...blank, height, flags, weight, lightIndex, layer };
      const {
        objects: [o],
      } = scene(id, row, true);
      expect(o.exhibit, String(id)).toBeTruthy();
      const near = shape(o, 1),
        far = shape(o, 20);
      for (const sample of [near, far]) {
        expect(sample.fallback, String(id)).toHaveLength(0);
        expect(sample.count, String(id)).toBeGreaterThan(0);
        expect(sample.limited, String(id)).toBe(false);
        expect(sample.data.every(Number.isFinite), String(id)).toBe(true);
        expect(
          sample.serials?.every((n) => n === 4),
          String(id),
        ).toBe(true);
        expect(
          sample.data.every((v, i) => i % STRIDE !== 1 || v >= 0),
          String(id),
        ).toBe(true);
      }
      expect(far.count, String(id)).toBeLessThan(near.count);
      expect(sceneLamps([o])).toHaveLength(id === 0x3d98 ? 1 : 0);
      for (const foreign of [
        scene(id, row, false),
        scene(id, { ...row, weight: 2 }, true),
        scene(id, { ...row, name: 'custom art' }, true),
        scene(id, null, true),
      ]) {
        expect(foreign.objects[0].exhibit).toBeUndefined();
        expect(shape(foreign.objects[0], 1).fallback).toHaveLength(1);
      }
    }
  });
  it('keeps standard labelled art on third party shards and preserves unknown replacements', () => {
    for (const [id, name] of [
      [0xf3f, 'arrow'],
      [0x1bfb, 'crossbow bolt'],
      [0x14fc, 'lockpick%s%'],
      [0x4004, 'itsatrap east'],
      [0x125e, 'guillotine'],
      [0x9f74, 'serpent_jaw_east'],
      [0x9d2e, 'archer south'],
      [0x9b7, 'cooked bird%s%'],
    ]) {
      const {
        objects: [o],
      } = scene(id, { ...blank, name }, false);
      const near = shape({ ...o, amount: 80 }, 1),
        far = shape(o, 20);
      expect(near.count, name).toBeGreaterThan(far.count);
      expect(far.count, name).toBeGreaterThan(0);
      expect(near.limited, name).toBe(false);
      expect(near.data.every(Number.isFinite), name).toBe(true);
      expect(
        near.serials?.every((v) => v === 4),
        name,
      ).toBe(true);
      expect(shape({ ...o, name: 'replacement' }, 1).fallback, name).toHaveLength(1);
    }
  });
  it('honours the local model override before the default addon', () => {
    const m = scene(0x2a69, blank, true),
      g = createGeometry(1500);
    m.overrides = indexModels({
      schema: 1,
      entries: [
        {
          kind: 'art',
          id: 0x2a69,
          shape: 'shrine',
          material: 'iron',
          color: '#ffffff',
          yaw: 0,
          lift: 0,
          scale: 1,
        },
      ],
    });
    expect(drawObjectOverrides(g, m).objects).toHaveLength(0);
    expect(g.count).toBeGreaterThan(0);
  });
});
