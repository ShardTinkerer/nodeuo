import { describe, it, expect } from 'vitest';
import { watchLight, selectLights, sweepPath } from '../src/renderer/diorama-signal.js';
import { sceneLamps } from '../src/renderer/diorama-mesh.js';
import { drawPaths } from '../src/renderer/diorama-ground.js';
import { createGeometry } from '../src/renderer/diorama-geometry.js';

const anchor = [1484, -2 / 7, 1770],
  eye = { x: -3, y: 1.55, z: 0 };
const key = (x, z) => 4 * ((z + 32) * 64 + 32 + x);
function harbour() {
  const lights = [
    [1480, 1764],
    [1480, 1770],
    [1484, 1770],
  ].map(([x, y], i) => ({ x, y, z: -2, lit: true, serial: i + 1 }));
  const world = {
    mapId: 1,
    items: new Map(lights.map((l) => [l.serial, { ...l, map: 1, itemId: 0xb20 }])),
    signalWatch: { map: 1, lights, complete: true },
  };
  const model = { map: 1 };
  const posts = sceneLamps(
    lights.map(({ serial, x, y }) => ({
      serial,
      x: x - 1484,
      y: 0,
      z: y - 1770,
      id: 0xb20,
      name: 'lamp post',
    })),
  );
  const field = new Uint8Array(64 * 64 * 4),
    air = field.slice();
  for (let x = 1; x < 22; x++)
    for (let z = -6; z < 22; z++) {
      field[key(x, z)] = 2;
      air[key(x, z)] = 125;
    }
  const view = { first: true, night: 1, time: 0 };
  const ray = new Float32Array(4);
  const sweep = (options) => sweepPath(posts[0], field, air, { ...view, ...options }, ray);
  return { world, model, posts, field, air, view, ray, sweep };
}
describe('Harbour lights', () => {
  it('keeps one water layer at a harbour seam and preserves static water over the deep bed', () => {
    const tile = { x: 0, y: -3 / 7, z: 0, id: 0x1799, name: 'water' };
    const ground = { ...tile, id: 0xab, known: true };
    const draw = (land) => {
      const g = createGeometry(500);
      drawPaths(g, { half: 0, ox: 1487, oz: 1770, objects: [tile], ground: [land] }, new Set());
      return g.count;
    };
    expect(draw(ground)).toBe(0);
    expect(draw({ ...ground, id: 0x64, name: 'NoName', y: -13 / 7 })).toBe(2);
  });
  it('needs a matching live lamp, complete order and correct facet', () => {
    const { world, model } = harbour();
    const read = () => watchLight(world, model);
    expect(read()).toBe(3);
    expect(watchLight(world, { ...model, underground: true })).toBe(0);
    expect(watchLight(world, { map: 0 })).toBe(0);
    world.signalWatch.lights[1].lit = false;
    expect(read()).toBe(0);
    world.signalWatch.lights[1].lit = true;
    world.signalWatch.complete = false;
    expect(read()).toBe(0);
    world.signalWatch.complete = true;
    const lamp = world.items.get(3);
    for (const patch of [
      { itemId: 0xb21 },
      { hidden: true },
      { parent: 50 },
      { x: 1485 },
      { map: 0 },
      { z: 2 },
    ]) {
      world.items.set(3, { ...lamp, ...patch });
      expect(read()).toBe(0);
    }
    world.items.delete(3);
    expect(read()).toBe(0);
  });
  it('keeps shadow slice ownership across ranking and rejects stale worker fixtures', () => {
    const { world, posts, field } = harbour();
    const choose = () => selectLights(posts, eye, 999, 2, 3, world, anchor, field);
    expect(choose()).toBe(2);
    expect(posts[0]).toMatchObject({ serial: 3, index: 0, strength: 1 });
    world.items.get(3).itemId = 0xb21;
    world.items.delete(1);
    expect(choose()).toBe(1);
    expect(posts[0]).toMatchObject({ serial: 2, index: 1 });
    expect(selectLights(posts, eye, 1, 2, 0, world, anchor, field)).toBe(0);
  });
  it('keeps offset wall sconces lit until the source actually leaves the tile', () => {
    const { world, field } = harbour();
    const item = world.items.get(3);
    item.itemId = 0xa07;
    const lamps = sceneLamps([
      { id: item.itemId, x: 0, y: 0, z: 0, serial: 3, exhibit: 'sconce', flags: 0x800000 },
    ]);
    expect(lamps[0].z).toBeLessThan(0);
    const count = () => selectLights(lamps, eye, 10, 4, 0, world, anchor, field);
    expect(count()).toBe(1);
    item.y++;
    expect(count()).toBe(0);
  });
  it('fades at the lighting budget boundary instead of abruptly swapping distant lights', () => {
    const lamps = [4, 5, 5.25].map((x) => ({ x, y: 1, z: 0 }));
    expect(selectLights(lamps, { x: 0, y: 1, z: 0 }, 20, 2)).toBe(2);
    expect(lamps[0].strength).toBeGreaterThan(lamps[1].strength);
    expect(lamps[1].strength).toBeGreaterThan(0);
    expect(lamps[1].strength).toBeLessThan(0.2);
  });
  it('projects only onto open water at night and freezes the arc for reduced motion', () => {
    const { sweep, ray, field } = harbour();
    expect(sweep()).toBe(true);
    const start = [...ray];
    expect(ray[2]).toBeGreaterThan(10);
    expect(sweep({ time: 3200 })).toBe(true);
    expect([...ray]).not.toEqual(start);
    expect(sweep({ time: 3200, still: true })).toBe(true);
    expect([...ray]).toEqual(start);
    for (const options of [{ dead: true }, { night: 0 }, { first: false }, { cutawayY: 1 }])
      expect(sweep(options)).toBe(false);
    for (let k = 3; k < field.length; k += 4) field[k] = 255;
    expect(sweep()).toBe(false);
  });
  it('stops at a wall, canopy of a building or covered lamp', () => {
    const { sweep, ray, field, air } = harbour();
    field[key(0, 0) + 2] = 160;
    expect(sweep()).toBe(false);
    field[key(0, 0) + 2] = 0;
    const k = key(5, 3);
    field[k + 2] = 148;
    expect(sweep()).toBe(true);
    expect(ray[2]).toBeLessThan(6.4);
    field[k + 2] = 0;
    air[k + 1] = 149;
    air[k + 2] = 189;
    expect(sweep()).toBe(true);
    expect(ray[2]).toBeLessThan(6.4);
  });
});
