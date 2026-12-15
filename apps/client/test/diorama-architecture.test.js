import { describe, it, expect } from 'vitest';
import { drawBuildings } from '../src/renderer/diorama-buildings.js';
import { drawLife } from '../src/renderer/diorama-life.js';
import { createGeometry, STRIDE, TRIANGLE_SIZE } from '../src/renderer/diorama-geometry.js';
import {
  FLAG_IMPASSABLE,
  FLAG_WALL,
  FLAG_SURFACE,
  FLAG_BRIDGE,
  FLAG_LIGHT_SRC,
  FLAG_ROOF,
} from '../src/shared/tiledata-flags.js';

// Hand-built versions of ordinary map statics. Keep the tests runnable
// on machines without extracted files, atlas, pack, GPU or server.
const solid = FLAG_WALL | FLAG_IMPASSABLE;
function mesh(objects, extra = {}) {
  const g = createGeometry(210000);
  const model = { objects, ground: [], houses: [], ox: 1406, oz: 1626, ...extra };
  const handled = drawBuildings(g, model);
  drawLife(g, model, handled);
  const result = g.finish();
  expect(result.data.every(Number.isFinite)).toBe(true);
  expect(result.limited).toBe(false);
  return { ...result, handled };
}
function tile(id, name, x, z, y, height, flags = 0) {
  return { id, name, x, y, z, height, flags };
}
// Project each triangle onto the plane normal to the camera. This tests
// the actual mesh for an obstructed eye ray, not just classification.
function blocked({ data }, u, v, axis = 2) {
  for (let i = 0; i < data.length; i += TRIANGLE_SIZE) {
    const p = (j) => [data[i + j * STRIDE + axis] - u, data[i + j * STRIDE + 1] - v];
    const a = p(0),
      b = p(1),
      c = p(2);
    const cross = ([x, y], [a, b]) => x * b - y * a;
    const side = [cross(a, b), cross(b, c), cross(c, a)];
    if (Math.abs(side[0] + side[1] + side[2]) < 1e-8) continue;
    if (side.every((n) => n >= -1e-6) || side.every((n) => n <= 1e-6)) return true;
  }
  return false;
}
function castle(x = 0) {
  return [0x87, 0x89, 0x89, 0x89, 0x89, 0x8b].map((id, i) =>
    tile(id, id === 0x89 ? 'stone wall' : 'stone arch', x, i - 3, 0, 22, id === 0x89 ? FLAG_WALL : solid),
  );
}
describe('Architecture of ordinary facets', () => {
  it('keeps both arches of the Britain bridge open, including mounted eye height', () => {
    const walls = [...castle(-7), ...castle(-11)].reverse();
    const parapet = [0x2d5, 0x2d9, 0x2d5, 0x2d9, 0x2d5, 0x2d9].map((id, i) => ({
      ...tile(id, 'stone wall', -7, i - 3, 22 / 7, i % 2 ? 6 : 10, solid),
      axis: 'post',
    }));
    const g = mesh([...walls, ...parapet]);
    for (const z of [-2, -1, 0, 1]) {
      expect(blocked(g, z, 1.6)).toBe(false);
      expect(blocked(g, z, 2.45)).toBe(false);
      expect(blocked(g, z, 3.09)).toBe(true);
      expect(blocked(g, z, 3.52)).toBe(true);
    }
    expect(blocked(g, -3, 1.6)).toBe(true);
    expect(blocked(g, 2, 1.6)).toBe(true);
    expect(blocked(g, -1, 4.27)).toBe(true);
    expect(blocked(g, 0, 4.27)).toBe(false);
  });
  it('respects rotated and clipped spans, upper storeys and solid custom walls', () => {
    const span = castle().map((t) => ({ ...t, x: t.z, z: 0, id: t.id - 1 }));
    const upper = span.map((t) => ({ ...t, y: 22 / 7 }));
    const g = mesh([...span, ...upper]);
    expect(blocked(g, 0, 1.6, 0)).toBe(false);
    expect(blocked(g, 0, 1.6 + 22 / 7, 0)).toBe(false);
    expect(blocked(mesh(span.slice(2, 4)), 0, 1.6, 0)).toBe(false);
    expect(blocked(mesh([{ ...span[3], flags: solid }]), 0, 1.6, 0)).toBe(true);
  });
  it('preserves the bridge deck over water and the open space underneath', () => {
    const deck = Array.from({ length: 5 }, (_, i) =>
      tile(0x4aa, 'wooden boards', 0, i - 2, 43 / 7, 0, FLAG_SURFACE),
    );
    const ground = deck.map((t) => ({ ...t, y: 0 }));
    const sea = deck.map((t) => ({ ...t, id: 0x1797, name: 'water', y: 10 / 7, flags: 0 }));
    const g = mesh([...sea, ...deck], { ground });
    expect(g.handled.size).toBe(5);
    expect(blocked(g, 0, 43 / 7 - 0.05)).toBe(true);
    expect(blocked(g, 0, 3.66)).toBe(false);
    expect(blocked(g, 0, 43 / 7 + 1.6)).toBe(false);
  });
  it('keeps stair blocks at walkable height and reserves treads for the sloped pieces', () => {
    for (const id of [0x71e, 0x750, 0x7a3]) {
      const t = { ...tile(id, 'stone', 0, 0, 0, 10, FLAG_BRIDGE | FLAG_SURFACE), role: 'stair', stair: 10 };
      const g = mesh([t]);
      expect(g.count).toBe(10);
      expect(blocked(g, 0, 0.68)).toBe(true);
      expect(blocked(g, 0, 0.73)).toBe(false);
    }
  });
  it('uses the two tiledata direction bits without the optional house catalogue', () => {
    for (const [bits, axis, side] of [
      [0, 2, -1],
      [1, 0, 1],
      [2, 0, -1],
      [3, 2, 1],
    ]) {
      const step = tile(0x71f, 'stone stairs', 0, 0, 0, 5, FLAG_BRIDGE | FLAG_SURFACE | (bits << 30));
      const g = mesh([step]);
      expect(blocked(g, side * 0.33, 0.5, axis)).toBe(true);
      expect(blocked(g, -side * 0.33, 0.5, axis)).toBe(false);
    }
  });
  it('keeps the Deceit arch passable and never extrudes a wall torch into a wall', () => {
    const span = [0x245, 0x247, 0x247, 0x249].map((id, i) =>
      tile(id, 'dungeon arch', i - 2, 0, 0, 22, i === 3 ? solid : FLAG_WALL),
    );
    const torch = tile(0xa0c, 'wall torch', 0, 1, 15 / 7, 15, FLAG_LIGHT_SRC);
    const g = mesh([...span, torch], { underground: true });
    expect(g.handled.has(torch)).toBe(false);
    expect(blocked(g, 0, 1.6, 0)).toBe(false);
    expect(blocked(g, 0, 3.34, 0)).toBe(true);
    const materials = g.data.filter((_, i) => i % STRIDE === 8);
    expect(materials.includes(1)).toBe(true);
    expect(materials.includes(25)).toBe(true);
  });
  it('builds one continuous great yew from its diagonal art slices', () => {
    const trunk = Array.from({ length: 8 }, (_, i) => tile(0x12b6 + i, 'yew tree', i, 7 - i, 0, 20));
    const crown = trunk.map((t) => ({ ...t, id: t.id + 9, height: 2 }));
    const complete = mesh([...trunk, ...crown]);
    expect(complete.count).toBeGreaterThan(500);
    expect(complete.count).toBeLessThan(6000);
    expect(mesh([trunk[4]]).count).toBe(complete.count);
    expect(mesh(crown).count).toBe(0);
  });
  it('adds dock fittings only between contiguous, aligned rope segments', () => {
    const objects = [
      tile(0x3aa, 'pier', 0, 0, 0, 5),
      tile(0x3a6, 'rope', 1, 0, 0, 5),
      tile(0x3a6, 'rope', 2, 0, 0, 5),
      tile(0x3ab, 'pier', 3, 0, 0, 5),
    ];
    expect(blocked(mesh(objects), 1.536, 0.573, 0)).toBe(true);
    objects[2].x = 5;
    expect(blocked(mesh(objects), 3.7, 0.64, 0)).toBe(false);
  });
  it('combines a live service board with its post and preserves interior props', () => {
    const post = tile(0xba0, 'metal signpost', 0, 0, 0, 0);
    const board = tile(0xc0c, 'bank', 0, 0, 0, 0);
    expect(mesh([post, board]).count).toBeLessThan(mesh([post]).count + mesh([board]).count);
    for (const name of [
      'bookcase',
      'bed',
      'counter',
      'carpet',
      'painting',
      'display case',
      'fallen log',
      'skeleton',
      'stalagmites',
      'spiderweb',
    ]) {
      const p = tile(0x301, name, 0, 0, 0, 3);
      expect(mesh([p]).count).toBeGreaterThan(0);
    }
  });
  it('carries a roof ridge over each shared seam without a dip or detached end cap', () => {
    const tiles = [];
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++)
        tiles.push(tile(0x595 + i, 'slate roof', i, j, i === 1 ? 4 : 3.58, 3, FLAG_ROOF));
    const { data } = mesh(tiles);
    const peaks = new Set();
    for (let i = 0; i < data.length; i += STRIDE)
      if (data[i + 8] === 6 && data[i] === 0.5 && Math.abs(data[i + 1] - 4.21) < 0.001)
        peaks.add(data[i + 2]);
    expect([...peaks].sort((a, b) => a - b)).toEqual([-1, 0, 1, 2]);
  });
  it('joins paving under blocked curtain walls only, without filling a walkable gap', () => {
    const deck = tile(0x515, 'cobblestones', 0, 0, 3, 0, FLAG_SURFACE);
    const wall = tile(0x82, 'stone wall', 1, 0, 3, 22, solid);
    const ground = [
      { x: 1, y: 0, z: 0 },
      { x: 0, y: 0, z: 0 },
    ];
    expect(blocked(mesh([deck, wall], { ground }), 1, 2.95, 0)).toBe(true);
    expect(blocked(mesh([deck, { ...wall, flags: FLAG_WALL }], { ground }), 1, 2.95, 0)).toBe(false);
  });
  it('leaves a clear door opening below the storey above it and a balcony edge', () => {
    const walls = [-1, 2].map((x) => ({ ...tile(0x34, 'brick wall', x, 0, 0, 20, solid), axis: 'x' }));
    const top = [0, 1].map((x) => ({ ...tile(0x42, 'brick wall', x, 0, 20 / 7, 5, solid), axis: 'x' }));
    const floor = [0, 1].map((x) => tile(0x4aa, 'wooden boards', x, 1, 20 / 7, 0, FLAG_SURFACE));
    const rails = [0, 1].map((x) => ({
      ...tile(0x800, 'wooden railing', x, 1, 20 / 7, 7, solid),
      axis: 'x',
    }));
    const g = mesh([...walls, ...top, ...floor, ...rails], { ground: floor.map((t) => ({ ...t, y: 0 })) });
    expect(blocked(g, 0, 1.6, 0)).toBe(false);
    expect(blocked(g, 0.5, 20 / 7 - 0.205, 0)).toBe(true);
    expect(blocked(g, 0.5, 20 / 7 + 1.04, 0)).toBe(true);
  });
});
