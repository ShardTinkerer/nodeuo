import { describe, it, expect } from 'vitest';
import { buildingHints, drawBuildings, nearDoor } from '../src/renderer/diorama-buildings.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { doorStream } from '../src/renderer/diorama-doors.js';
import { doorStyle } from '../src/renderer/diorama-door-catalogue.js';
import { drawProp } from '../src/renderer/diorama-props.js';

function setup(id = 0x6a5) {
  const serial = 0x40000001;
  const item = { itemId: id, x: 100, y: 100, z: 0, map: 1, serial };
  const world = { items: new Map([[serial, item]]), mapId: 1 };
  const stream = doorStream();
  function scene(ox = 100, extra = []) {
    const o = {
      id: item.itemId,
      serial,
      x: item.x - ox,
      y: item.z / 7,
      z: item.y - 100,
      height: 20,
      name: '',
      ...buildingHints(item.itemId, {}),
    };
    const model = { ox, oz: 100, height: 0, map: 1, objects: [...extra, o], ground: [], houses: [] };
    const g = createGeometry(),
      leaves = [];
    if (id === 0xe40) drawProp(g, o, leaves);
    else drawBuildings(g, model, leaves);
    stream.setScene(model, leaves);
    return { leaves, model, g };
  }
  return { item, world, scene, stream };
}

function bounds(mesh) {
  const a = [Infinity, Infinity, Infinity],
    b = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mesh.data.length; i += STRIDE)
    for (let k = 0; k < 3; k++) {
      a[k] = Math.min(a[k], mesh.data[i + k]);
      b[k] = Math.max(b[k], mesh.data[i + k]);
    }
  return { w: b[0] - a[0], d: b[2] - a[2], minY: a[1], maxY: b[1], left: a[0] };
}

describe('live door leaves', () => {
  it('only moves on server updates, reuses the threshold through worker rebases and rotates back on close', () => {
    const { item, world, scene, stream } = setup();
    const { model } = scene();
    const initial = bounds(stream.frame(world, 0));
    expect(initial.w).toBeGreaterThan(0.8);
    expect(initial.d).toBeLessThan(0.25);
    expect(stream.frame(world, 100)).toBeUndefined();
    item.itemId++;
    item.x--;
    item.y++;
    expect(bounds(stream.frame(world, 200))).toEqual(initial);
    const mid = bounds(stream.frame(world, 358));
    expect(mid.d).toBeGreaterThan(0.5);
    expect(mid.w).toBeGreaterThan(0.5);
    const { leaves } = scene(101, [{ ...model.objects[0], serial: undefined, x: -1 }]);
    expect(leaves).toHaveLength(1);
    expect(leaves[0]).toMatchObject({ base: 0x6a5, x: -1, z: 0.5, doorOpen: true });
    const rebased = bounds(stream.frame(world, 358));
    expect(rebased.left).toBeCloseTo(mid.left - 1);
    const final = stream.frame(world, 600);
    expect(bounds(final).w).toBeLessThan(0.25);
    expect(bounds(final).d).toBeGreaterThan(0.8);
    expect(final.ends[0]).toMatchObject({
      object: { id: 0x6a6, x: -2, z: 1, serial: item.serial },
      end: final.count,
    });
    item.itemId--;
    item.x++;
    item.y--;
    expect(bounds(stream.frame(world, 610, true)).d).toBeCloseTo(initial.d);
    item.hidden = true;
    expect(stream.frame(world, 700).count).toBe(0);
    item.hidden = false;
    expect(bounds(stream.frame(world, 720)).w).toBeCloseTo(initial.w);
    world.items.clear();
    expect(stream.frame(world, 740).ends).toEqual([]);
  });
  it('tracks a lifting gate using Z while the graphic stays unchanged', () => {
    const { item, world, scene, stream } = setup(0x6f5);
    scene();
    const y = bounds(stream.frame(world, 0)).minY;
    item.z += 20;
    stream.frame(world, 1);
    const { model } = scene();
    expect(bounds(stream.frame(world, 268.5)).minY).toBeCloseTo(y + 10 / 7);
    expect(bounds(stream.frame(world, 536)).minY).toBeCloseTo(y + 20 / 7);
    expect(nearDoor(model, { x: 0, y: 1.6, z: 1 }, 0)).toMatchObject({ serial: item.serial, doorOpen: true });
    item.z = 0;
    expect(bounds(stream.frame(world, 540, true)).minY).toBeCloseTo(y);
  });
  it('animates only the chest whose container the server opened', () => {
    const { item, world, scene, stream } = setup(0xe40);
    scene();
    const y = bounds(stream.frame(world, 0)).maxY;
    expect(stream.frame(world, 10, false, item.serial + 1)).toBeUndefined();
    expect(bounds(stream.frame(world, 20, true, item.serial)).maxY).toBeGreaterThan(y + 0.15);
    expect(bounds(stream.frame(world, 30, true)).maxY).toBeCloseTo(y);
  });
  it('distinguishes real UO door families even without the optional house catalogue', () => {
    for (const [id, style] of [
      [0x675, 'iron'],
      [0x685, 'bars'],
      [0x6a5, 'oak'],
      [0x824, 'grille'],
      [0x839, 'fence'],
      [0x324, 'secret'],
      [0x695, 'wicker'],
      [0x2a0f, 'slide'],
      [0x2fe4, 'moon'],
      [0x2d69, 'carved'],
    ]) {
      const { world, item, scene, stream } = setup(id);
      const { leaves } = scene();
      expect(leaves[0].style).toBe(style);
      expect(doorStyle(buildingHints(id + 1, {}))).toBe(style);
      const initial = stream.frame(world, 0);
      expect(initial.count).toBeGreaterThan(0);
      expect(initial.limited).toBe(false);
      item.itemId++;
      stream.frame(world, 1);
      expect(stream.frame(world, 141).data.every(Number.isFinite)).toBe(true);
    }
    const { leaves } = setup(0x6ad).scene();
    expect(leaves[0].along).toBe(false);
  });
});
