import { describe, expect, it } from 'vitest';
import { createGeometry } from '../src/renderer/diorama-geometry.js';
import { drawKnownDrop, dropProfile } from '../src/renderer/diorama-collection.js';
import { localExhibit } from '../src/renderer/diorama-exhibits.js';
import { drawLife } from '../src/renderer/diorama-life.js';

const serial = 0x40000002;
function render(item, x = 1) {
  const g = createGeometry(560),
    fallback = [];
  drawLife(g, { objects: [{ x, y: 0, z: 0, serial, ...item }] }, new Set(), [], fallback);
  return { ...g.finish(), fallback };
}

describe('Loose item models', () => {
  it('keeps new display items pickable, including at the far LOD', () => {
    for (const [id, name] of [
      [0x1810, 'hourglass'],
      [0x428c, 'dragon faerie'],
      [0x2d4f, 'fruit bowl'],
      [0x185d, 'full vials'],
      [0x108b, 'beads'],
      [0xee3, 'spiderweb'],
      [0x9a14, 'marble bar sink fill'],
    ]) {
      for (const x of [1, 20]) {
        const sample = render({ id, name }, x);
        expect(sample.fallback).toEqual([]);
        expect(sample.count).toBeGreaterThan(0);
        expect(sample.count).toBeLessThan(x === 1 ? 560 : 160);
        expect(sample.limited).toBe(false);
        expect(sample.data.every(Number.isFinite)).toBe(true);
        expect(sample.serials?.every((n) => n === serial)).toBe(true);
      }
    }
  });

  it('keeps a foreign shard named and unlabelled graphics eligible for its own art', () => {
    const blank = {
      name: '',
      height: 1,
      flags: 0,
      weight: 1,
      layer: 0,
      animId: 0,
      lightIndex: 30,
      flagsHi: 0,
    };
    const id = 0x3b00;
    expect(dropProfile(id)).toBe('fish');
    expect(localExhibit(id, blank)).toBe('collection');
    expect(localExhibit(id, { ...blank, flagsHi: 1 })).toBeNull();
    expect(localExhibit(id, { ...blank, weight: 10 })).toBeNull();
    const g = createGeometry(500);
    expect(drawKnownDrop(g, { id, name: '' }, true)).toBe(false);
    expect(drawKnownDrop(g, { id: 0x1810, name: 'tiny cloud' }, true)).toBe(false);
    expect(g.count).toBe(0);
    const fish = render({ id, name: '', exhibit: localExhibit(id, blank) });
    expect(fish.fallback).toEqual([]);
    expect(fish.count).toBeGreaterThan(0);
  });

  it('distinguishes the anatomy of collectible miniatures', () => {
    const spider = render({ id: 0x25c4, name: 'dread spider' });
    const beetle = render({ id: 0x2cfd, name: 'large glowing beetl' });
    const dragon = render({ id: 0x428c, name: 'dragon faerie' });
    expect(new Set([spider.count, beetle.count, dragon.count]).size).toBe(3);
  });

  it('uses the same district models and aliases for script-placed objects without recursing', () => {
    for (const [id, name] of [
      [0x9a4, 'fork'],
      [0x1e2f, 'dartboard'],
      [0x2d4a, 'decorative acorn'],
      [0xa0da, 'hamburgers'],
      [0x970, 'stew'],
      [0x1186, 'memorial to gwenno'],
      [0xc44, 'beekeeper'],
    ]) {
      for (const x of [1, 20]) {
        const sample = render({ id, name }, x);
        expect(sample.fallback).toEqual([]);
        expect(sample.count).toBeGreaterThan(0);
        expect(sample.count).toBeLessThan(x === 1 ? 560 : 196);
        expect(sample.serials?.every((n) => n === serial)).toBe(true);
      }
    }
    const g = createGeometry(500);
    expect(drawKnownDrop(g, { id: 0x9a4, name: 'fork' }, true)).toBe(false);
    expect(drawKnownDrop(g, { id: 0x9a4, name: 'custom label', serial }, true)).toBe(false);
    expect(drawKnownDrop(g, { id: 0x3660, name: '', serial }, true)).toBe(false);
  });

  it('keeps transparent placement markers and dark sources invisible', () => {
    const blank = {
      name: '',
      height: 0,
      flags: 0,
      weight: 0,
      layer: 0,
      animId: 0,
      lightIndex: 0,
      flagsHi: 0,
    };
    expect(localExhibit(0x1014, { ...blank, flags: 1 })).toBeNull();
    for (const item of [
      { id: 0x1014, name: '', exhibit: localExhibit(0x1014, blank) },
      { id: 0x1018, name: 'empty tile' },
      { id: 0x1646, name: 'dark source' },
    ]) {
      const sample = render(item);
      expect(sample.fallback).toEqual([]);
      expect(sample.count).toBe(0);
    }
    expect(render({ id: 0x1646, name: 'custom trinket' }).fallback).toHaveLength(1);
  });
});
