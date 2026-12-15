import { describe, it, expect } from 'vitest';
import { drawLife, drawFigures, swatch, sampleFigure } from '../src/renderer/diorama-life.js';
import { drawHorseView } from '../src/renderer/diorama-figures.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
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
