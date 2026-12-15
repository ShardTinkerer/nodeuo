import { describe, expect, it } from 'vitest';
import { at, bone, rootJoint } from '../src/renderer/diorama-skeleton.js';
import { drawFigures, drawHorseView, sampleFigure } from '../src/renderer/diorama-figures.js';
import { drawGesture } from '../src/renderer/diorama-gesture.js';
import { mountKind } from '../src/renderer/diorama-steeds.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { createDioramaEffects } from '../src/renderer/diorama-effects.js';

const origin = { map: 0, ox: 100, oz: 100, height: 7 };
function sample(body, action, frame = 2, equipment = new Map()) {
  const m = { x: 100, y: 101, z: 7, serial: 3, body, equipment, direction: 4 };
  return sampleFigure(m, {}, {}, origin, { action, frame, _frameCount: 8 });
}
function mesh(m) {
  const g = createGeometry(2300);
  drawFigures(g, [m]);
  const model = g.finish();
  expect(model.limited).toBe(false);
  expect(model.data.every(Number.isFinite)).toBe(true);
  return model;
}
describe('Creature families and skeletal poses', () => {
  it('carries rotations through the joint tree with fixed bone lengths', () => {
    const root = rootJoint(1, 2, 3);
    const spine = bone(root, 2, Math.PI / 2);
    const head = bone(spine, 0.5);
    expect(head.p[1]).toBeCloseTo(4.5);
    const nose = at(head, 0.25, 0, 0.2);
    expect(nose[0]).toBeCloseTo(1.25);
    expect(nose[1]).toBeCloseTo(4.7);
    const hand = bone(spine, 0.6, -0.37, 0.7);
    expect(Math.hypot(...hand.p.map((q, i) => q - spine.p[i]))).toBeCloseTo(0.6);
  });
  it('poses separate creatures from monster actions, independently from the human groups', () => {
    const counts = new Set();
    for (const id of [59, 17, 53, 50, 9, 13, 14, 15, 16, 21, 28, 217]) {
      const m = sample(id, 4);
      expect(m.action).toBe('attack');
      const a = mesh(m),
        b = mesh({ ...m, frame: 5, stride: 0.13 });
      expect(a.count).toBeGreaterThan(110);
      expect(a.data.some((x, i) => x !== b.data[i])).toBe(true);
      counts.add(a.count);
    }
    expect(counts.size).toBeGreaterThanOrEqual(10);
    expect(sample(400, 4).action).toBeNull();
    expect(sample(14, 12).action).toBe('cast');
    expect(sample(400, 12).action).toBe('attack');
    expect(sample(217, 12).action).toBeNull();
  });
  it('grounds a dragon and keeps both scale and fur coordinates attached in motion', () => {
    for (const [body, material] of [
      [59, 26],
      [217, 27],
    ]) {
      const m = sample(body, 4);
      const a = mesh(m).data;
      const b = mesh({ ...m, x: m.x + 2, z: m.z + 1, dir: 5 }).data;
      const uv = (data) =>
        data.filter(
          (_, i) => (i % STRIDE === 6 || i % STRIDE === 7) && data[i - (i % STRIDE) + 8] === material,
        );
      const coords = uv(a),
        uvB = uv(b);
      expect(coords.length).toBeGreaterThan(500);
      expect(coords.every((v, i) => uvB[i] === v)).toBe(true);
      expect(Math.min(...a.filter((_, i) => i % STRIDE === 1))).toBeCloseTo(m.y, 3);
    }
  });
  it('keeps a medium crowd of armored riders inside the stream', () => {
    const riders = Array.from({ length: 41 }, (_, serial) => ({
      body: 400,
      x: serial % 8,
      y: 0,
      z: Math.floor(serial / 8),
      dir: 4,
      serial,
      mounted: true,
      gear: {
        25: { body: 122 },
        2: { name: 'shield' },
        6: { name: 'plate helm' },
        13: { name: 'plate armor' },
        20: { name: 'cape' },
      },
    }));
    const g = createGeometry(60000),
      ends = [];
    drawFigures(g, riders, ends);
    expect(g.finish().limited).toBe(false);
    expect(ends).toHaveLength(riders.length);
  });
  it('bounds a full crowd of demons and keeps the actor order available for picking', () => {
    const people = Array.from({ length: 80 }, (_, serial) => ({
      ...sample(9, 4),
      serial,
      x: (serial % 8) - 4,
      z: Math.floor(serial / 8) - 5,
    }));
    const g = createGeometry(60000),
      ends = [];
    drawFigures(g, people, ends);
    expect(g.finish().limited).toBe(false);
    expect(ends).toHaveLength(80);
    expect(ends[79].end).toBe(g.finish().count);
  });
  it('maps layer 25 graphics to mounts and keeps their first-person meshes below the horizon', () => {
    const kinds = new Set();
    for (const id of [0x3e9f, 0x3ea6, 0x3ea4, 0x3eb4, 0x3e91, 0x3e95, 0x3ebd, 0x3ea7]) {
      const rider = sample(400, 25, 2, new Map([[25, { itemId: id }]]));
      const gear = rider.gear[25];
      kinds.add(mountKind(gear.body));
      expect(mesh(rider).count).toBeGreaterThan(800);
      const g = createGeometry(1300);
      drawHorseView(g, 1200, undefined, gear);
      const a = g.finish();
      expect(a.limited).toBe(false);
      expect(a.data.every(Number.isFinite)).toBe(true);
      expect(a.data.every((x, i) => i % STRIDE !== 1 || x < 0)).toBe(true);
    }
    expect(kinds.size).toBe(8);
  });
  it('animates cape folds with fixed seams and samples wardrobe details', () => {
    const person = sample(
      401,
      4,
      0,
      new Map([
        [20, { itemId: 0x1515 }],
        [11, { itemId: 0x203d }],
      ]),
    );
    const a = mesh(person),
      b = mesh({ ...person, frame: 2 });
    expect(a.count).toBe(b.count);
    expect(a.data.some((x, i) => x !== b.data[i])).toBe(true);
    expect(a.count).toBeGreaterThan(mesh({ ...person, gear: {} }).count);
  });
  it('uses the gargoyle race wings in both player bodies and carries their pose', () => {
    for (const body of [666, 667]) {
      const m = sample(body, 4);
      const a = mesh(m),
        b = mesh(sample(body, 4, 0));
      expect(a.count).toBeGreaterThan(mesh(sample(400, 4)).count);
      expect(a.data.some((v, i) => v !== b.data[i])).toBe(true);
    }
  });
});
describe('First person archery and spell feedback', () => {
  it('waits for the local server animation before release and respects reduced motion', () => {
    const listeners = new Map();
    const player = { serial: 1, x: 100, y: 100, z: 7, equipment: new Map([[2, { itemId: 0x13b1 }]]) };
    const target = { serial: 2, x: 103, y: 104, z: 7 };
    const effects = createDioramaEffects(
      { player, mapId: 0, mobiles: new Map([[2, target]]) },
      {
        on: (k, f) => {
          listeners.set(k, f);
          return () => listeners.delete(k);
        },
      },
    );
    listeners.get('diorama:attack-target')({ serial: 2 });
    expect(effects.active).toBe(false);
    listeners.get('anim:custom')({ serial: 1, action: 27 });
    const now = performance.now();
    const windup = effects.frame(origin, now + 55);
    expect(windup.motion.kind).toBe('archery');
    expect(windup.data.length).toBe(0);
    expect(effects.frame(origin, now + 444).data.length).toBeGreaterThan(0);
    expect(effects.frame(origin, now + 450, true).motion).toBeNull();
    target.hidden = true;
    expect(effects.frame(origin, now + 455).data.length).toBe(0);
    listeners.get('diorama:spell')({ id: 18 });
    listeners.get('anim:custom')({ serial: 1, action: 16 });
    expect(effects.frame(origin, performance.now() + 10).motion).toMatchObject({
      kind: 'cast',
      tint: 0xed973e,
    });
    effects.dispose();
    expect(listeners.size).toBe(0);
  });
  it('fits a complete gesture inside the real hand buffer for every frame', () => {
    const g = createGeometry(1600);
    for (const kind of ['attack', 'archery', 'cast'])
      for (let i = 0; i < 14; i++) {
        g.reset();
        const result = drawGesture(g, { humanoid: true, gear: {} }, { kind, t: i / 14 });
        expect(result.limited).toBe(false);
        expect(result.data.every(Number.isFinite)).toBe(true);
      }
  });
});
