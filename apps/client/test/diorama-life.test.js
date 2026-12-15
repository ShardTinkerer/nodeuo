import { describe, it, expect } from 'vitest';
import { drawLife, drawFigures, swatch, sampleFigure } from '../src/renderer/diorama-life.js';
import { drawHorseView } from '../src/renderer/diorama-figures.js';
import { createGeometry, STRIDE, TRIANGLE_SIZE } from '../src/renderer/diorama-geometry.js';
import { actorStream } from '../src/renderer/diorama-mesh.js';
const origin = { ox: 50, oz: 20, height: 7 };
const assets = {
  tiledata: { statics: { 0x1718: { name: 'Wizard hat' }, 0x1f03: { name: 'Robe' } } },
  huesMeta: { hues: [{ tableStart: 0x7c00, tableEnd: 0x7c00 }] },
};
const person = {
  serial: 4,
  body: 401,
  x: 52,
  y: 19,
  z: 14,
  direction: 0x82,
  hue: 1,
  equipment: new Map([
    [6, { itemId: 0x1718, hue: 1 }],
    [22, { itemId: 0x1f03, hue: 1 }],
    [25, { itemId: 0x3e9f }],
    [21, { itemId: 0x0e75 }],
  ]),
};
function sample(m) {
  return sampleFigure(m, { player: person }, assets, origin);
}
function draw(people) {
  const g = createGeometry(5000);
  drawFigures(g, people);
  return g.finish();
}
function scene(objects, handled) {
  const g = createGeometry(10000);
  drawLife(g, { ...origin, objects }, handled);
  return g.finish();
}
function materialCount(mesh, mat) {
  let n = 0;
  for (let i = 8; i < mesh.data.length; i += STRIDE) if (mesh.data[i] === mat) n++;
  return n;
}
describe('Retained crowd geometry', () => {
  function reference(actors, first) {
    const g = createGeometry(60000),
      ends = [];
    drawFigures(g, first ? actors.filter((a) => !a.self) : actors, ends);
    return { ...g.finish(), ends };
  }
  function compare(mesh, people, first = false) {
    const expected = reference(people, first);
    expect(mesh.ends).toEqual(expected.ends);
    expect(mesh.count).toBe(expected.count);
    expect(mesh.limited).toBe(expected.limited);
    expect(mesh.animated).toBe(expected.animated);
    expect(mesh.data.every((x, i) => x === expected.data[i])).toBe(true);
  }
  const npc = (serial, x, body = 400) => sample({ ...person, serial, x, body, equipment: new Map() });
  it('updates only one moving span and keeps the remaining data and animation flags', () => {
    const stream = actorStream();
    const people = [npc(70, 50), npc(71, 52), npc(72, 53, 58)];
    const initial = stream(people);
    expect(initial.dirtyStart).toBe(0);
    expect(initial.dirtyEnd).toBe(initial.data.length);
    expect(initial.animated).toBe(true);
    const gpu = initial.data.slice();
    expect(stream(structuredClone(people))).toMatchObject({ dirtyStart: 0, dirtyEnd: 0, animated: true });
    people[1].stride = 0.181;
    people[1].x += 0.18;
    const moved = stream(people);
    expect(moved.data.buffer).toBe(initial.data.buffer);
    expect(moved.dirtyStart).toBe(initial.ends[0].end * TRIANGLE_SIZE);
    expect(moved.dirtyEnd).toBe(initial.ends[1].end * TRIANGLE_SIZE);
    gpu.set(moved.data.subarray(moved.dirtyStart, moved.dirtyEnd), moved.dirtyStart);
    expect(gpu.every((x, i) => x === moved.data[i])).toBe(true);
    compare(moved, people);
    people.pop();
    const trimmed = stream(people);
    expect(trimmed.animated).toBe(false);
    expect(trimmed.dirtyEnd).toBe(trimmed.data.length);
    compare(trimmed, people);
  });
  it('invalidates for in-place dye, teleport, pose, gear, mount, mode and empty transitions', () => {
    const stream = actorStream();
    const rider = sample(person);
    const people = [npc(62, 52), rider, npc(63, 54)];
    stream(people);
    rider.gear[6].color = 0x284751;
    const dyed = stream(people);
    expect(dyed.dirtyStart).toBeGreaterThan(0);
    compare(dyed, people);
    for (const change of [
      { x: -14, y: -1, z: -15 },
      { dir: 5, action: 'cast', frame: 1 },
      { mounted: false, gear: {} },
    ]) {
      Object.assign(rider, change);
      const mesh = stream(people);
      expect(mesh.dirtyEnd).toBeGreaterThan(mesh.dirtyStart);
      compare(mesh, people);
    }
    compare(stream(people, true), people, true);
    compare(stream(people, false), people);
    expect(stream([])).toMatchObject({ dirtyStart: 0, dirtyEnd: 0, count: 0, ends: [] });
    compare(stream(people), people);
  });
  it('preserves sorted pick boundaries across the crowd threshold and a budget cut', () => {
    const stream = actorStream();
    const people = Array.from({ length: 34 }, (_, i) => npc(100 + i, 52 + (i % 12)));
    stream(people);
    people.push(npc(83, 51));
    compare(stream(people), people);
    people[1].x = 0;
    compare(stream(people), people);
    people.reverse();
    compare(stream(people), people);
    const dense = Array.from({ length: 180 }, (_, i) => npc(300 + i, 51 + (i % 14), 200));
    const clipped = stream(dense);
    expect(clipped.limited).toBe(true);
    expect(clipped.count).toBe(60000);
    compare(clipped, dense);
    dense.splice(46);
    compare(stream(dense), dense);
  });
});
describe('Procedural actors', () => {
  it('keeps large mounted crowds within the dynamic stream without sorting network state', () => {
    const riders = Array.from({ length: 80 }, (_, i) =>
      sample({ ...person, serial: i + 60, x: 58 - (i % 13), y: 26 - (i % 15) }),
    );
    const first = riders[0];
    const g = createGeometry(60000);
    drawFigures(g, riders);
    const mesh = g.finish();
    expect(mesh.limited).toBe(false);
    expect(mesh.data.every(Number.isFinite)).toBe(true);
    expect(riders[0]).toBe(first);
  });
  it('keeps animated mounts below the camera horizon with no world position needed', () => {
    const render = (tick) => {
      const g = createGeometry(700);
      drawHorseView(g, tick, 0x645135);
      const mesh = g.finish();
      expect(mesh.limited).toBe(false);
      expect(mesh.count).toBeGreaterThan(0);
      expect(mesh.data.every(Number.isFinite)).toBe(true);
      for (let i = 0; i < mesh.data.length; i += STRIDE) {
        if (mesh.data[i + 1] >= 0 || mesh.data[i + 2] >= 0) throw Error('Mount crossed eye plane');
      }
      return mesh.data;
    };
    const still = render(0),
      rendered = render(0);
    expect(still.every((x, i) => x === rendered[i])).toBe(true);
    const moving = render(510);
    expect(still.some((x, i) => x !== moving[i])).toBe(true);
  });
  it('follows server animation groups for people but not polymorphed bodies', () => {
    const pose = (action, body = 400) =>
      sampleFigure({ ...person, body, equipment: new Map() }, {}, assets, origin, { action, frame: 3 });
    const idle = draw([pose('idle')]),
      cast = draw([pose(16)]),
      strike = draw([pose('attack')]);
    expect(pose(16)).toMatchObject({ action: 'cast', frame: 3 });
    expect(pose(16, 217).action).toBeNull();
    expect(idle.data.some((x, i) => x !== cast.data[i])).toBe(true);
    expect(strike.data.some((x, i) => x !== cast.data[i])).toBe(true);
  });
  it('samples UO equipment, palette and direction while leaving bags out', () => {
    const rider = sample(person);
    expect(rider).toMatchObject({
      self: true,
      x: 2,
      y: 1,
      z: -1,
      mounted: true,
      dir: 2,
      humanoid: true,
      gear: { 6: { name: 'wizard hat', color: 0xff0000 } },
    });
    expect(rider.gear[21]).toBeUndefined();
    expect(rider).toEqual(structuredClone(rider));
    expect(swatch(assets, 0x8001)).toBe(0xff0000);
    expect(swatch(assets, 0x4000)).toBeUndefined();
    const mesh = draw([rider]);
    expect(mesh.limited).toBe(false);
    expect(mesh.count).toBeLessThan(1500);
    expect(mesh.data.every(Number.isFinite)).toBe(true);
  });
  it('keeps ghost and polymorphed bodies separate from equipped clothing and mounts', () => {
    const beast = sample({ ...person, body: 200 });
    const ghost = sample({ ...person, body: 402 });
    expect(beast).toMatchObject({ humanoid: false, mounted: false, gear: {} });
    expect(ghost).toMatchObject({ humanoid: true, ghost: true, mounted: false, gear: {} });
    expect(materialCount(draw([beast]), 15)).toBe(0);
    expect(materialCount(draw([ghost]), 1)).toBeGreaterThan(0);
  });
  it('interpolates steps including stair height without changing world coordinates', () => {
    const now = performance.now();
    const m = {
      ...person,
      offsetStartAt: now - 5000,
      offsetEndAt: now + 5000,
      offsetStartX: -22,
      offsetStartY: 6,
      moveSortStartRow: 70,
      moveSortEndRow: 71,
    };
    const sampled = sample(m);
    expect(sampled.x).toBeCloseTo(1.5, 2);
    expect(sampled.z).toBeCloseTo(-1);
    expect(sampled.y).toBeCloseTo(0.5, 2);
    expect(m.x).toBe(52);
  });
  it('renders distinct silhouettes for stable, forest and fantasy creatures', () => {
    const types = [200, 216, 217, 207, 234, 59, 58, 14, 28, 17, 50];
    const sizes = new Set();
    for (const body of types) {
      const mesh = draw([sample({ ...person, body })]);
      expect(mesh.count).toBeGreaterThan(20);
      expect(mesh.data.every(Number.isFinite)).toBe(true);
      sizes.add(mesh.count);
    }
    expect(sizes.size).toBeGreaterThan(8);
  });
});
describe('GM Land scenery', () => {
  it('combines crowns with their tree and honours building ownership', () => {
    const tree = { x: 1, y: 0, z: 1, id: 0x2476, name: 'cherry tree' };
    const single = scene([tree]);
    const full = scene([tree, { ...tree, name: 'cherry blossoms', id: 0x2471, y: 1 / 7 }, tree]);
    expect(single.count).toBe(full.count);
    expect(materialCount(full, 20)).toBeGreaterThan(0);
    expect(materialCount(full, 19)).toBeGreaterThan(0);
    expect(materialCount(full, 10)).toBeGreaterThan(0);
    expect(full.count).toBeLessThan(1000);
    expect(scene([tree], new Set([tree])).count).toBe(0);
    expect(scene([{ ...tree, x: 15 }]).count).toBeLessThan(single.count);
  });
  it('respects light switches and uses a separate luminous material for portals', () => {
    const lamp = { x: 1, y: 0, z: 0, id: 0xb20, name: 'lamp post' };
    const portal = { ...lamp, id: 0xf6c, name: 'blue moongate' };
    expect(materialCount(scene([lamp]), 1)).toBeGreaterThan(0);
    expect(materialCount(scene([{ ...lamp, id: 0xb21 }]), 1)).toBe(0);
    expect(materialCount(scene([portal]), 18)).toBeGreaterThan(0);
  });
  it('builds grounds, outdoor furniture and clothing with finite deterministic coordinates', () => {
    const list = [
      'statue',
      'potted tree',
      'hedge',
      'apple tree',
      'small palm',
      'banner',
      'wooden signpost',
      'flowerpot',
      'snowman',
      'chest',
      'iron fence',
      'training dummy',
      'forge',
      'anvil',
      'archery butte',
      'wooden bench',
      'water trough',
      'brazier',
      'barrel',
      'cactus',
      'palm tree',
      'gravestone',
      'mushroom',
    ];
    const objects = list.map((name, i) => ({ name, id: 7000 + i, x: i - 6, y: 0.1, z: 4 }));
    const first = scene(objects),
      again = scene(objects);
    expect(first.limited).toBe(false);
    expect(first.data.every((x, i) => Number.isFinite(x) && x === again.data[i])).toBe(true);
  });
});
