import { describe, expect, it } from 'vitest';
import { surfaceSheet } from '../src/renderer/diorama-surface.js';
import { packNormal } from '../src/renderer/diorama-normal.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { drawTerrain, terrainField, contactField } from '../src/renderer/diorama-ground.js';
import { drawLife } from '../src/renderer/diorama-life.js';

describe('3D surface detail', () => {
  it('grounds a visible item at its display offset without shadowing another floor', () => {
    const model = { houses: [], objects: [{ serial: 1, x: 0, y: 0, z: 0, height: 1, name: 'scroll' }] };
    const poses = new Map([[1, { x: 0.31, z: 0, y: 0.118 }]]);
    const mask = contactField(model, poses);
    expect(mask[127 * 256 + 129]).toBeGreaterThan(90);
    expect(mask[127 * 256 + 127]).toBe(0);
    poses.get(1).y = 2.8;
    expect(contactField(model, poses).some(Boolean)).toBe(false);
  });
  it('bakes stable raised faces and seams in the worker-independent fallback', () => {
    for (const layer of [1, 2, 3, 5]) {
      const bytes = surfaceSheet(layer),
        surfaceSheetCopy = surfaceSheet(layer);
      expect(bytes).toHaveLength(256 * 256 * 4);
      expect(bytes.every((v, i) => surfaceSheetCopy[i] === v)).toBe(true);
      let raised = 0,
        seams = 0;
      for (let i = 1; i < bytes.length; i += 4) {
        if (bytes[i] > 165) raised++;
        if (bytes[i] < 110) seams++;
      }
      expect(raised).toBeGreaterThan(24000);
      expect(seams).toBeGreaterThan(1000);
    }
  });

  it('packs normals in the existing stride, including signed poles and fully saturated skins', () => {
    const top = packNormal(0, 0, 1),
      bottom = packNormal(0, 0, -1);
    expect(top).toBe(32896);
    expect(bottom).toBe(65535);
    expect(packNormal(0, 0, 0)).toBeUndefined();
    const g = createGeometry();
    const v = [3, 4, 5, 0.25, 0.5, bottom];
    for (const material of [26, 27, 20]) g.face(v, v, v, 0xffffff, 1, material);
    const { data } = g.finish();
    expect(data.length).toBe(9 * STRIDE);
    for (const i of [0, 3 * STRIDE])
      expect([...data.slice(i + 5, i + 9)]).toEqual([-16777216, 0.25, 0.5, i ? 27 : 26]);
    expect([...data.slice(6 * STRIDE + 5, 6 * STRIDE + 9)]).toEqual([1, 1, -65536, 20]);
  });

  it('shares a shading normal across incident slope triangles without changing the map coordinates', () => {
    const ground = [];
    for (let x = -1; x <= 2; x++)
      for (let z = -1; z <= 2; z++) ground.push({ x, z, y: x / 7, name: 'grass', known: true });
    const g = createGeometry();
    drawTerrain(g, { ox: 50, oz: 100, half: 1, ground, houses: [], objects: [] });
    const { data } = g.finish();
    const normals = [];
    for (let i = 0; i < data.length; i += STRIDE)
      if (data[i] === -0.5 && data[i + 1] === 0 && data[i + 2] === -0.5 && data[i + 8] === 12)
        normals.push(data[i + 7]);
    expect(normals.length).toBeGreaterThan(3);
    expect([...new Set(normals)]).toEqual([-1 - packNormal(-2 / 7, 2, 0)]);
  });

  it('keeps trunk and crown curvature independent of rebasing the patch', () => {
    function sample(ox) {
      const g = createGeometry();
      drawLife(g, {
        ox,
        oz: 100,
        ground: [],
        houses: [],
        objects: [{ id: 0x2476, name: 'cherry tree', x: 52 - ox, y: 0, z: 0 }],
      });
      const { data } = g.finish();
      const sets = { 19: new Set(), 20: new Set() };
      for (let i = 0; i < data.length; i += STRIDE) if (data[i + 7] < 0) sets[data[i + 8]]?.add(data[i + 7]);
      return sets;
    }
    const a = sample(51),
      b = sample(54);
    expect(a[19].size).toBeGreaterThan(32);
    expect(a[20].size).toBeGreaterThan(8);
    expect(a).toEqual(b);
  });

  it('combines waterfall foam and deck shadows without depending on static order', () => {
    const fall = { x: 0, z: 0, y: 0, name: 'waterfall' };
    const deck = { x: 1, z: 0, y: 2, name: 'wooden plank' };
    const field = (objects) => terrainField({ houses: [], ground: [], objects });
    const k = (32 * 64 + 32) * 4 + 3;
    const mask = field([fall, deck, fall]);
    expect([mask[k], mask[k + 4], mask[k + 8], mask[k + 12]]).toEqual([220, 255, 44, 0]);
    expect(mask).toEqual(field([deck, fall]));
  });
});
