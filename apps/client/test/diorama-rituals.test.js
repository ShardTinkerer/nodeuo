import { describe, it, expect } from 'vitest';
import { drawRitual } from '../src/renderer/diorama-rituals.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
describe('Rituals, mausoleums and dungeon effects', () => {
  it('clips each part of a 3x3 mosaic to its own clickable tile', () => {
    const g = createGeometry(500);
    const sets = [
      ['pentagram', 0xfe6],
      ['teleporter', 0x17ea],
      ['arcanecircle south', 0x307b],
      ['altar', 0x120e],
    ];
    for (const [name, start] of sets) {
      for (let id = start; id < start + 9; id++) {
        g.reset();
        expect(drawRitual(g, { name, id, x: 0, y: 0, z: 0 }, true)).toBe(true);
        const m = g.finish();
        expect(m.count).toBeGreaterThan(12);
        expect(m.data.every((v, i) => ![0, 2].includes(i % STRIDE) || Math.abs(v) <= 0.5001)).toBe(true);
      }
    }
  });
  it('builds bounded near and distant silhouettes, leaving ordinary decorations to their own renderers', () => {
    const g = createGeometry(340);
    for (const name of [
      'ankh',
      'sarcophagus',
      'sarcophagus lid',
      'grave',
      'coffin',
      'casket',
      'altar',
      'teleporter',
      'crystal',
      'glowing rune',
      'icicle large east',
      'egg case web',
      'cocoon',
      'web',
      'floor spikes',
      'shackles',
      'field of fire',
      'field of paralysis',
      'crystal ball',
      'whirlpool',
      'stone face',
    ]) {
      for (const near of [true, false]) {
        g.reset();
        expect(drawRitual(g, { name, id: 123, x: 2, y: 0, z: 1, height: 7 }, near), name).toBe(true);
        const m = g.finish();
        expect(m.limited, name).toBe(false);
        expect(m.count, name).toBeGreaterThan(0);
        expect(m.data.every(Number.isFinite), name).toBe(true);
        if (!near) expect(m.count, name).toBeLessThan(126);
      }
    }
    for (const name of [
      'fireplace',
      'stone wall',
      'stone step',
      'scroll',
      'crystal sword',
      'fieldstone',
      'boots',
      'apple',
      'statue',
    ])
      expect(drawRitual(g, { name }, true)).toBe(false);
  });
});
