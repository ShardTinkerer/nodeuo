// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { STRIDE, TRIANGLE_SIZE, createGeometry } from '../src/renderer/diorama-geometry.js';
import { createSceneryBuilder, sceneLamps } from '../src/renderer/diorama-mesh.js';
import { FLAG_LIGHT_SRC } from '../src/shared/tiledata-flags.js';
import { sampleNeighbourhood, sameScenery } from '../src/renderer/diorama-model.js';
import { createDioramaActions } from '../src/renderer/diorama-actions.js';
import { prepareReliefs } from '../src/renderer/diorama-relief.js';
import { doorStream } from '../src/renderer/diorama-doors.js';
import { drawLife } from '../src/renderer/diorama-life.js';
import { FLAG_GENERIC, FLAG_INTERNAL, FLAG_SURFACE, FLAG_WEARABLE } from '../src/shared/tiledata-flags.js';

const item = (serial, itemId, more = {}) => ({
  serial,
  itemId,
  amount: 1,
  x: 80,
  y: 78,
  z: -8,
  map: 1,
  ...more,
});
function sample(items, extra = {}) {
  const statics = {
    0xeed: { name: 'gold coin', height: 0, flags: FLAG_GENERIC },
    0xf0c: { name: 'Yellow Potion', height: 1 },
    0xff1: { name: 'book', height: 1 },
    0x51d: { name: 'stone pavers', height: 0, flags: FLAG_SURFACE },
    0xaaa: { name: 'no draw' },
    0xabc: { name: 'marker', flags: FLAG_INTERNAL },
    ...extra,
  };
  const assets = {
    tiledata: { land: { 3: { name: 'grass' } }, statics },
    landAt: () => ({ id: 3, z: -8 }),
    staticsAt: (x, y) =>
      x === 10 && y === 9
        ? [
            { x: 0, y: 6, z: -8, id: 0x51d },
            { x: 0, y: 6, z: -8, id: 0xeed },
          ]
        : [],
  };
  const world = {
    player: { serial: 1, x: 80, y: 80, z: -8 },
    mapId: 1,
    items: new Map(items.map((o) => [o.serial, o])),
  };
  const capture = [];
  const model = sampleNeighbourhood({}, world, assets, 6, null, { includePeople: false, capture });
  const mesh = createSceneryBuilder()(model);
  const scene = { _sendWorldUse: vi.fn() };
  const api = createDioramaActions(scene, world);
  api.setScene(model, mesh);
  return { model, mesh, world, api, scene, capture };
}
const down = (api, { x, z }) => api.aim({ x, y: 1.75, z }, 0, -Math.PI / 2);
describe('Dropped objects and surface contact', () => {
  it('uses the active lamp frame to place the emitter directly inside the glass', () => {
    const o = { x: 1, y: 2, z: 3, name: 'lamp b bird east' };
    expect(sceneLamps([{ ...o, id: 0x4c46, flags: 0x40 }])).toEqual([]);
    // Both east-facing frames have the same localized label.
    expect(sceneLamps([{ ...o, id: 0x4c47, flags: FLAG_LIGHT_SRC }])).toMatchObject([
      { x: 1, y: 3.94, z: 3, magic: false },
    ]);
    expect(sceneLamps([{ ...o, id: 0x4c49, name: 'lamp koi on south', flags: 0 }])).toEqual([]);
  });
  it('keeps garden furniture and statuary distinct and pickable under both levels of detail', () => {
    const g = createGeometry(700),
      shapes = new Set();
    for (const [id, name] of [
      [0x4c40, 'lamp dragon south'],
      [0x4c44, 'lamp b bird south'],
      [0x4c49, 'lamp koi on south'],
      [0x4c52, 'lamp stand classic s'],
      [0x4513, 'chickencoop east'],
      [0x407c, 'incubator'],
      [0x30e0, 'elven wash basin'],
      [0x30e2, 'elven wash basin'],
      [0x9967, 'venus fly trap south'],
      [0x4919, 'topiary goblin south'],
      [0x4960, 'topiary goblinposed'],
      [0x491b, 'topiary llama south'],
      [0x497d, 'topiary ostard south'],
      [0x20ee, 'bird'],
      [0x9a9b, 'owl towncrier frame0'],
      [0x9db1, 'golem_aztec_head_sou'],
      [0x9ce9, 'stasiselement frame0'],
      [0x9d09, 'fairyonshroom south'],
    ]) {
      let budget;
      for (const x of [1, 20]) {
        g.reset();
        const unlisted = [];
        drawLife(g, { objects: [{ id, name, x, y: 0, z: 0, serial: 4 }] }, new Set(), [], unlisted);
        const mesh = g.finish();
        expect(unlisted, name).toEqual([]);
        expect(mesh.limited, name).toBe(false);
        expect(mesh.data.every(Number.isFinite), name).toBe(true);
        expect(
          mesh.serials?.every((n) => n === 4),
          name,
        ).toBe(true);
        expect(mesh.count, name).toBeGreaterThan(0);
        if (x === 1) {
          const points = mesh.data.filter((_, idx) => idx % STRIDE < 3);
          expect(
            points.every((v) => v >= -0.8 && v <= 2.5),
            name,
          ).toBe(true);
          shapes.add(points.join(','));
          budget = mesh.count;
        } else expect(mesh.count, name).toBeLessThan(budget);
      }
    }
    expect(shapes.size).toBe(18);
  });
  it('keeps individual serials above the rendered road while preserving the shard tile for both', () => {
    const a = item(0x40000002, 0xeed),
      b = item(0x40000003, 0xeed);
    const { model, mesh, world, api, scene, capture } = sample([b, a]);
    expect(model.objects.filter((o) => o.id === 0xeed)).toHaveLength(2);
    expect(mesh.itemPoses.get(a.serial).x).toBeLessThan(0);
    expect(mesh.itemPoses.get(b.serial).x).toBeGreaterThan(0);
    expect(mesh.reuse.props).toBe(1);
    for (const o of [a, b]) {
      const pose = mesh.itemPoses.get(o.serial);
      expect(pose.y).toBeCloseTo(0.118);
      expect(model.objects.find((v) => v.serial === o.serial)).toMatchObject({ x: 0, y: 0, z: -2 });
      const face = mesh.serials.indexOf(o.serial);
      expect(face).toBeGreaterThan(0);
      expect(mesh.data[face * TRIANGLE_SIZE + 1]).toBeGreaterThan(0.118);
      expect(down(api, pose).target).toMatchObject({ serial: o.serial, distance: 2 });
      api.perform('use');
      expect(scene._sendWorldUse).toHaveBeenLastCalledWith(o.serial);
    }
    expect(down(api, { x: 0, z: -2 }).target).toBeNull();
    expect(sameScenery(world, model, capture)).toBe(true);
    a.amount = 190;
    expect(sameScenery(world, model, capture)).toBe(false);
    expect(sample([a, b]).mesh.count).toBeGreaterThan(mesh.count);
    a.parent = 123;
    expect(down(api, mesh.itemPoses.get(a.serial)).target).toBeNull();
  });
  it('preserves unknown live art in the fallback and excludes unseen items, markers and remote facets', () => {
    const a = item(0x40000002, 0xebad),
      b = item(0x40000003, 0xebad);
    const { model, mesh, api, world } = sample([
      a,
      b,
      item(4, 0xaaa),
      item(5, 0xabc),
      item(6, 0xff1, { map: 2 }),
      item(7, 0xf0c, { hidden: true }),
      item(8, 0xf0c, { parent: 9 }),
      item(9, 0xf0c, { flags: 0x80 }),
      item(10, 0xf0c, { x: NaN }),
      item(11, 0xffff),
      item(12, 0xebad, { z: NaN }),
    ]);
    const input = mesh.unlisted;
    expect(input.map((o) => o.serial)).toEqual([a.serial, b.serial]);
    const layer = doorStream();
    layer.setScene(model, [], prepareReliefs(input, {}));
    const reliefs = layer.frame(world, 0);
    api.setDoors(reliefs);
    expect(reliefs.ends).toHaveLength(2);
    for (const o of [a, b]) expect(down(api, mesh.itemPoses.get(o.serial)).target?.serial).toBe(o.serial);
  });
  it('keeps stacked items on a higher floor anchored to their own Z', () => {
    const stack = item(0x40000002, 0xf0c, { z: 12 });
    const { mesh } = sample([stack]);
    expect(mesh.itemPoses.get(stack.serial)).toEqual({ x: 0, y: 20 / 7, z: -2 });
  });
  it('keeps excess unknown art selectable when the relief budget is exhausted', () => {
    const g = createGeometry(500),
      unlisted = [];
    const objects = Array.from({ length: 82 }, (_, i) => ({
      id: 0xebad,
      serial: i + 1,
      name: '',
      x: 0,
      y: 0,
      z: 0,
    }));
    drawLife(g, { objects }, new Set(), [], unlisted);
    expect(unlisted).toHaveLength(80);
    expect(new Set(g.finish().serials)).toEqual(new Set([81, 82]));
  });
  it('keeps serials on props that resemble building parts', () => {
    for (const [id, name, height] of [
      [0x233f, 'serpent pillar', 40],
      [0x8b8f, 'wall_safe_south', 4],
      [0xbdc, 'bardic guild', 12],
    ]) {
      const { mesh } = sample([item(0x40000002, id)], { [id]: { name, height, flags: 0 } });
      expect(mesh.serials?.includes(0x40000002), name).toBe(true);
    }
  });
  it('renders distinct finite models for all eight reagents and bounds detail at range', () => {
    const g = createGeometry(700);
    const types = [
      'Black Pearl',
      'Blood Moss',
      'Garlic',
      'Ginseng',
      'Mandrake Root',
      'Nightshade',
      'Sulfurous Ash',
      "Spider's Silk",
    ];
    const list = [0xf7a, 0xf7b, 0xf84, 0xf85, 0xf86, 0xf88, 0xf8c, 0xf8d].map((id, i) => ({
      id,
      name: types[i].toLowerCase(),
    }));
    const shapes = new Set();
    for (const o of [
      ...list,
      { id: 0xf0c, name: 'yellow potion' },
      { id: 0xf26, name: 'diamond%s%' },
      { id: 0xeed, name: 'gold coin' },
      { id: 0xe75, name: 'backpack', flags: FLAG_WEARABLE, layer: 21 },
      { id: 0xff1, name: 'book' },
    ]) {
      for (const x of [1, 19]) {
        g.reset();
        drawLife(g, { objects: [{ ...o, x, y: 0, z: 0, serial: 4, amount: 60000 }] });
        const mesh = g.finish();
        expect(mesh.limited, o.name).toBe(false);
        expect(mesh.data.every(Number.isFinite), o.name).toBe(true);
        expect(
          mesh.serials?.every((n) => n === 4),
          o.name,
        ).toBe(true);
        expect(mesh.count, o.name).toBeGreaterThan(0);
        if (x === 19) expect(mesh.count, o.name).toBeLessThan(30);
        else {
          const points = mesh.data.filter((_, idx) => idx % STRIDE < 3);
          expect(
            points.every((v) => v >= -0.7 && v <= 1.7),
            o.name,
          ).toBe(true);
          if (list.includes(o)) shapes.add(points.join(','));
          if (o.id === 0xf0c || o.id === 0xe75)
            expect(mesh.data.some((v, i) => i % STRIDE === 7 && v < 0)).toBe(true);
        }
      }
    }
    expect(shapes.size).toBe(8);
  });
});
