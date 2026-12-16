import { describe, expect, it } from 'vitest';
import { anatomy } from '../src/renderer/diorama-anatomy.js';
import { drawFigures, sampleFigure } from '../src/renderer/diorama-figures.js';
import { drawGesture, drawHeld } from '../src/renderer/diorama-gesture.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { hand } from '../src/renderer/diorama-hand.js';
import { hinge } from '../src/renderer/diorama-skeleton.js';

const avatar = { x: 0, y: 0, z: 0, body: 401, serial: 3, humanoid: true, gear: {} };
function draw(m) {
  const g = createGeometry(5000);
  drawFigures(g, [m]);
  const mesh = g.finish();
  expect(mesh.limited).toBe(false);
  expect(mesh.data.every(Number.isFinite)).toBe(true);
  return mesh;
}

describe('Joint-local character detail', () => {
  it('keeps upper-arm and forearm lengths when turning, extending and folding', () => {
    const root = [0.21, 1.34, 0];
    const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
    for (const goal of [root, [0.21, 0.84, 0], [0.2, 1.76, 0.39], [-0.09, 1.23, 0.84]]) {
      const { joint, end } = hinge(root, goal, 0.307, 0.276, [0, -1, 0]);
      expect(distance(root, joint)).toBeCloseTo(0.307, 6);
      expect(distance(joint, end)).toBeCloseTo(0.276, 6);
      if (goal[1] === 0.84) expect(distance(end, goal)).toBeCloseTo(0, 6);
    }
  });
  it('transports smooth normals along all five digits as a cast opens', () => {
    const g = createGeometry(420);
    const r = anatomy(g, 0, 0, 0, 0);
    let fingers = 0;
    const pose = {
      ...r,
      sweep(rows, ...args) {
        if (rows[0][1] < 0.03) fingers++;
        r.sweep(rows, ...args);
      },
    };
    hand(pose, [0, 0, 0], 1, 'cast', 0xab764f, 17, 2, 1);
    const { limited, data } = g.finish();
    expect(limited).toBe(false);
    expect(fingers).toBe(5);
    const normals = new Set();
    for (let i = 7; i < data.length; i += STRIDE) if (data[i] < 0) normals.add(data[i]);
    expect(normals.size).toBeGreaterThan(100);
    expect(data.every(Number.isFinite)).toBe(true);
  });
  it('supports bare hands, gloves, ring and bracelet through every camera action', () => {
    const hero = {
      ...avatar,
      warMode: true,
      gear: { 7: { name: 'gloves' }, 8: { name: 'ring' }, 14: { name: 'bracelet' } },
    };
    const g = createGeometry(1600);
    const idle = drawHeld(g, hero);
    expect(idle.limited).toBe(false);
    for (const kind of ['attack', 'archery', 'cast']) {
      for (const t of [0, 0.25, 0.5, 0.75, 1]) {
        g.reset();
        const mesh = drawGesture(g, hero, { kind, t });
        expect(mesh.limited).toBe(false);
        expect(mesh.data.every(Number.isFinite)).toBe(true);
      }
    }
  });
  it('keeps an offhand lamp present during the leading swing', () => {
    const hero = { ...avatar, gear: { 1: { name: 'wand' }, 2: { name: 'lantern', id: 0xa22 } } };
    const mesh = drawGesture(createGeometry(2300), hero, { kind: 'attack', t: 0.4 });
    expect(mesh.limited).toBe(false);
    expect(mesh.data.some((v, i) => i % STRIDE === 8 && v === 18 && mesh.data[i - 8] < -0.3)).toBe(true);
  });
  it('splits shared forest bodies without copying names or changing equipment', () => {
    const shapes = new Set();
    for (const name of ['private dryad', 'private corrupted dryad', 'private Lord Oaks']) {
      const m = sampleFigure({ ...avatar, body: 175, name }, {}, {}, { ox: 0, oz: 0, height: 0 });
      expect(JSON.stringify(m)).not.toContain('private');
      expect(m.species).toBe('humanoid');
      shapes.add(draw(m).count);
      expect(m.gear).toEqual({});
    }
    expect(shapes.size).toBe(3);
  });
  it('grounds a planted foot with short pants, armoured leggings and tall boots', () => {
    for (const name of ['sandals', 'fur boots', 'jester shoes', 'tabi boots', 'thigh boots']) {
      const { data } = draw({
        ...avatar,
        gear: { 3: { name }, 4: { name: 'short pants' }, 24: { name: 'plate leggings' } },
        stride: -0.172,
        lift: 0.065,
      });
      let foot = Infinity;
      for (let i = 1; i < data.length; i += STRIDE) foot = Math.min(foot, data[i]);
      expect(foot).toBeCloseTo(0, 6);
    }
  });
});
