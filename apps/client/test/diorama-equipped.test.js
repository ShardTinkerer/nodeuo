import { describe, expect, it } from 'vitest';
import { normalizeModel, MAX_GRIP_FACES } from '../src/shared/model-catalogue.js';
import { indexModels, workerModels } from '../src/renderer/diorama-overrides.js';
import { bindEquipment, drawHandOverride } from '../src/renderer/diorama-hand-model.js';
import { samplePeople } from '../src/renderer/diorama-model.js';
import { drawFigures } from '../src/renderer/diorama-figures.js';
import { drawHeld, drawGesture } from '../src/renderer/diorama-gesture.js';
import { actorStream } from '../src/renderer/diorama-mesh.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';

const book = 0xefa,
  hat = 0x1718,
  other = 0x1b76;
const record = (id, count = 1) => ({
  kind: 'art',
  id,
  variant: 'equipped',
  material: 'glow',
  shape: 'glb',
  color: '#ff00ff',
  yaw: 0,
  scale: 1,
  lift: 0,
  mesh: {
    vertices: [0, 0, 0, 10000, 0, 0, 0, 10000, 0],
    faces: Array.from({ length: count }, () => [0, 1, 2, 0xffffff]).flat(),
  },
});
const index = (...entries) => indexModels({ schema: 2, entries });
function sample(overrides, distances = [], both = false) {
  const equipment = new Map([
    [1, { itemId: book }],
    [6, { itemId: hat }],
  ]);
  if (both)
    for (const [layer, itemId] of [
      [2, other],
      [7, 0x1414],
      [8, 0x108a],
      [14, 0x1086],
    ])
      equipment.set(layer, { itemId });
  const player = { serial: 1, body: 401, equipment, x: 1, y: 1, z: 0 };
  const mobiles = distances.map((d, i) => ({ ...player, serial: i + 2, x: 1 + d }));
  const sprites = new Map(
    mobiles.map((m) => [m.serial, { container: { parent: true, visible: true, alpha: 1 } }]),
  );
  return samplePeople(
    { _mobiles: { sprites } },
    { player, mobiles, mapId: 0 },
    {},
    { ox: 1, oz: 1, height: 0, map: 0, half: 25, overrides },
    10,
  );
}
function marker({ limited, data }) {
  expect(limited).toBe(false);
  let vertices = 0;
  for (let i = 0; i < data.length; i += STRIDE)
    if (data[i + 8] === 18 && data[i + 3] === 1 && data[i + 4] === 0 && data[i + 5] === 1) vertices++;
  return vertices / 3;
}
describe('Equipped model variants', () => {
  it('rebuilds unchanged poses on replacement and removal of the same art mapping', () => {
    const stream = actorStream();
    const a = index(record(book)),
      b = index(record(book, 5));
    expect(marker(stream(sample(a), false, a))).toBe(1);
    expect(marker(stream(sample(b), false, b))).toBe(5);
    expect(marker(stream(sample(null), false, null))).toBe(0);
  });
  it('isolates actor meshes from static and worker overrides for the same art ID', () => {
    const ground = { ...record(book), variant: 'base', color: '#112233' };
    const overrides = index(record(book), record(hat), ground);
    const out = workerModels({ overrides, objects: [{ id: book }, { id: hat }], houses: [] });
    expect(out.overrides.art.get(book).color).toBe(ground.color);
    expect(out.overrides.art.has(hat)).toBe(false);
    expect(out.overrides.equipment).toBeUndefined();
    expect(overrides.equipment.get(book).color).toBe('#ff00ff');
    expect(() => normalizeModel(record(book, MAX_GRIP_FACES + 1))).toThrow(/triangles/);
    for (const bad of [
      { kind: 'body' },
      { scale: 2.1 },
      { lift: -1.1 },
      { anchorX: 1.101 },
      { shape: 'crate' },
    ])
      expect(() => normalizeModel({ ...record(book), ...bad })).toThrow();
  });
  it('applies local pivot before scale, facing and lift, and releases a reverted binding', () => {
    const actor = sample(index({ ...record(book), anchorX: 0.5, yaw: 90, scale: 2, lift: 0.5 }))[0];
    const tri = (a, b, c, color, material) => {
      expect(a).toEqual([expect.closeTo(1), 2.5, 4]);
      expect(b).toEqual([expect.closeTo(1), 2.5, 2]);
      expect(c).toEqual([expect.closeTo(1), 4.5, 4]);
      expect([color, material]).toEqual([0xff00ff, 18]);
    };
    expect(drawHandOverride({ tri }, [1, 2, 3], actor.gear[1])).toBe(true);
    bindEquipment(actor, null);
    expect(drawHandOverride({ tri }, [1, 2, 3], actor.gear[1])).toBe(false);
    expect(actor.gear[1].custom).toBeUndefined();
  });
  it('keeps equipped art in reach without serializing vertices into pose caches', () => {
    const models = index(record(book), record(hat));
    const [actor, near, far] = sample(models, [8, 9]);
    expect(JSON.stringify(actor)).not.toContain('vertices');
    expect(near.gear[1].custom).toBe(true);
    expect(far.gear[1].custom).toBeUndefined();
    const crowd = sample(models, Array(12).fill(1));
    expect(crowd.filter((m) => m.gear[1].custom)).toHaveLength(1);
    const g = createGeometry(60000);
    drawFigures(g, [actor]);
    expect(marker(g.finish())).toBe(2);
    expect(marker(drawHeld(createGeometry(2300), actor))).toBe(1);
    expect(marker(drawGesture(createGeometry(2600), actor, { kind: 'attack', t: 0.41 }))).toBe(1);
    expect(marker(drawHeld(createGeometry(2300), sample(null)[0]))).toBe(0);
  });
  it('fits a full set of attachments within the camera and crowd budgets', () => {
    const models = index(...[book, other, hat].map((id) => record(id, MAX_GRIP_FACES)));
    const people = sample(models, Array(79).fill(2), true);
    const g = createGeometry(60000);
    drawFigures(g, people);
    expect(marker(g.finish())).toBe(3 * MAX_GRIP_FACES);
    expect(marker(drawHeld(createGeometry(2300), people[0]))).toBe(2 * MAX_GRIP_FACES);
    expect(marker(drawGesture(createGeometry(2600), people[0], { kind: 'attack', t: 0.51 }))).toBe(
      2 * MAX_GRIP_FACES,
    );
  });
});
