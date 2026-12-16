import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { family, bodyFamilies } from '../src/renderer/diorama-species.js';
import { drawFigures, sampleFigure } from '../src/renderer/diorama-figures.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
const defs = JSON.parse(
  readFileSync(new URL('../../scripts/src/data/config/monsters.json', import.meta.url), 'utf8'),
);
const pose = (body, name, frame = 2) =>
  sampleFigure(
    { body, name, x: 1, y: 1, z: 0, serial: 3, equipment: new Map() },
    {},
    {},
    { ox: 0, oz: 0, height: 0 },
    { action: 4, frame, _frameCount: 8 },
  );
describe('Local creature catalogue', () => {
  it('maps all local bodies, including ambiguous names, without importing server code at runtime', () => {
    const ids = Object.values(bodyFamilies).flat();
    expect(new Set(ids).size).toBe(ids.length);
    expect(defs.filter((v) => !family(v.bodyId) || !family(v.bodyId, v.name))).toEqual([]);
    expect(new Set(defs.map((v) => family(v.bodyId, v.name))).size).toBeGreaterThanOrEqual(60);
    expect(pose(54, 'a ratman mage').species).toBe('ratman');
    expect(pose(54, 'a troll').species).toBe('troll');
    expect(pose(204, 'a parrot').species).toBe('bird');
    expect(pose(204).species).toBe('horse');
    expect(pose(208, 'a crocodile').species).toBe('reptile');
    expect(pose(208, 'a hen').species).toBe('chicken');
    expect(pose(204, 'a parrot')).not.toHaveProperty('name');
  });
  it('keeps every catalogue silhouette within its full and distant triangle allowance', () => {
    const g = createGeometry(1470),
      seen = new Set();
    for (const { bodyId, name } of defs) {
      const a = pose(bodyId, name);
      const id = [bodyId, a.species, a.variant, a.trait, a.mark, a.corvid].join('/');
      if (seen.has(id)) continue;
      seen.add(id);
      g.reset();
      drawFigures(g, [a]);
      const full = g.finish();
      expect(full.count, id).toBeGreaterThan(80);
      expect(full.limited, id).toBe(false);
      expect(full.data.every(Number.isFinite), id).toBe(true);
      const crowded = Array.from({ length: 80 }, (_, i) => ({ ...a, x: i * 0.16, serial: i }));
      g.reset();
      drawFigures(g, crowded, undefined, (m, low, draw) => {
        if (m.serial === 79 && low) draw();
      });
      const far = g.finish();
      expect(far.count, id).toBeGreaterThan(40);
      expect(far.count, id).toBeLessThanOrEqual(660);
      expect(far.data.every(Number.isFinite), id).toBe(true);
    }
  });
  it('changes anatomy for shared creature bodies without assigning traits to characters', () => {
    expect(pose(400, 'Elder').mark).toBeUndefined();
    expect(pose(401, 'Fire').trait).toBeUndefined();
    expect(pose(242, 'a deathwatch beetle hatchling').mark).toBe('young');
    expect(pose(242, 'an elder yamandon').mark).toBe('elder');
    expect(pose(17, 'an orc mage').trait).toBe('seer');
    expect(pose(783, 'a red solen infiltrator').mark).toBe('stalker');
    const height = (name) => {
      const g = createGeometry(1470);
      drawFigures(g, [pose(242, name)]);
      return Math.max(...g.finish().data.filter((_, i) => i % STRIDE === 1));
    };
    expect(height('a deathwatch beetle hatchling')).toBeLessThan(height('a deathwatch beetle') * 0.8);
    expect(height('an elder yamandon')).toBeGreaterThan(height('a deathwatch beetle'));
  });
  it('distinguishes attack and locomotion poses from idle in articulated families', () => {
    const g = createGeometry(1600);
    const vertices = (actor) => {
      g.reset();
      drawFigures(g, [actor]);
      return g.finish().data.slice();
    };
    for (const body of [
      3, 11, 22, 23, 24, 26, 28, 48, 70, 72, 80, 154, 157, 167, 202, 215, 217, 232, 234, 265, 281, 301, 317,
      717, 781,
    ]) {
      const m = pose(body);
      const a = vertices(m);
      const b = vertices({ ...m, stride: 0.218, frame: 5 });
      expect(
        a.some((v, i) => v !== b[i]),
        'body ' + body,
      ).toBe(true);
    }
  });
  it('keeps feet of grounded families near the floor and preserves small animal scale', () => {
    const g = createGeometry(1600);
    function extent(body) {
      g.reset();
      drawFigures(g, [pose(body)]);
      const heights = g.finish().data.filter((_, i) => i % STRIDE === 1);
      return { min: Math.min(...heights), max: Math.max(...heights) };
    }
    for (const body of [23, 28, 48, 167, 208, 215, 217, 232, 234, 238])
      expect(extent(body).min, 'body ' + body).toBeCloseTo(0, 2);
    expect(extent(238).max).toBeLessThan(extent(215).max * 0.58);
    expect(extent(205).max).toBeLessThan(extent(234).max * 0.4);
  });
});
