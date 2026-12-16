import { describe, expect, it } from 'vitest';
import { anatomy } from '../src/renderer/diorama-anatomy.js';
import { createGeometry } from '../src/renderer/diorama-geometry.js';
import { hairStyle, beardStyle, headCover, headwearType } from '../src/renderer/diorama-hair-styles.js';
import { headWear } from '../src/renderer/diorama-outfit.js';

function styles(fn, start, count) {
  return Array.from({ length: count }, (_, i) => fn({ id: start + i, name: '' }));
}

describe('Hair graphics on layers 11 and 16', () => {
  it('resolves all human and elf creation choices without labels', () => {
    expect(styles(hairStyle, 0x203b, 3)).toEqual(['short', 'long', 'pony']);
    expect(styles(hairStyle, 0x2044, 7)).toEqual([
      'mohawk',
      'pageboy',
      'buns',
      'afro',
      'receding',
      'pigtails',
      'topknot',
    ]);
    expect(styles(hairStyle, 0x2fbf, 4)).toEqual(['medium', 'feather', 'short', 'mullet']);
    expect(styles(hairStyle, 0x2fcc, 6)).toEqual(['flower', 'long', 'knot', 'braid', 'bun', 'spiked']);
    expect(styles(beardStyle, 0x203e, 4)).toEqual(['long', 'short', 'goatee', 'moustache']);
    expect(styles(beardStyle, 0x204b, 3)).toEqual(['trimmed', 'full', 'vandyke']);
    expect(styles(beardStyle, 0x567f, 4)).toEqual(styles(beardStyle, 0x203e, 4));
  });

  it('does not turn gargoyle horns or empty slots into human hair', () => {
    for (const fn of [hairStyle, beardStyle]) {
      expect(fn()).toBe('none');
      expect(fn({ id: 0, name: 'long' })).toBe('none');
      for (const [first, count] of [
        [0x4258, 8],
        [0x4261, 2],
        [0x4273, 3],
        [0x42aa, 2],
        [0x42ad, 5],
        [0xa1b8, 12],
      ])
        expect(styles(fn, first, count)).toEqual(Array(count).fill('horns'));
    }
  });

  it('prefers the graphic to misleading names or dyes, including newer shard cosmetics', () => {
    expect(hairStyle({ id: 0x2049, name: 'afro', color: 0 })).toBe('pigtails');
    expect(hairStyle({ id: 0xa1a5, name: 'Male_H_Hair_02' })).toBe('afro');
    expect(hairStyle({ id: 0xa1ac, name: 'Female_H_Hair_01' })).toBe('braid');
    expect(beardStyle({ id: 0x204d, name: 'long beard', color: 0xffffff })).toBe('vandyke');
    expect(beardStyle({ id: 0xa1a9, name: 'Male_H_Beard_Hair_02' })).toBe('moustache');
  });

  it('accepts named costumes and custom art in the absence of a known artwork ID', () => {
    expect(hairStyle({ name: 'Long_Feather' })).toBe('feather');
    expect(hairStyle({ name: 'Mid-long' })).toBe('medium');
    expect(hairStyle({ name: 'Krisna' })).toBe('topknot');
    expect(hairStyle({ name: 'Dwarven braided hair' })).toBe('braid');
    expect(beardStyle({ name: 'Mustache and beard' })).toBe('trimmed');
    expect(beardStyle({ name: 'MediumLongBeard' })).toBe('full');
    expect(beardStyle({ name: 'Van Dyke' })).toBe('vandyke');
    expect(beardStyle({ name: 'Moustache' })).toBe('moustache');
  });
});

describe('Headgear coverage and geometry', () => {
  it('recognises flippable, unnamed and renamed items by static ID', () => {
    const groups = {
      none: [0x2305, 0x2306, 0x2b6f, 0x3166, 0x2fb8, 0x3172],
      cap: [0x1540, 0x1544, 0x1db9, 0x1715, 0x1718, 0x171b, 0x269d, 0x9efa],
      helm: [0x13bb, 0x13c0, 0x140b, 0x1545, 0x1548, 0x268e, 0x2b11, 0x316a, 0xa411],
      closed: [0x1408, 0x1409, 0x1412, 0x1419, 0x141b, 0x154b, 0x268f, 0x27da, 0xaeac],
    };
    expect(headCover(null)).toBe('none');
    for (const [cover, ids] of Object.entries(groups))
      for (const id of ids) {
        expect(headCover({ id })).toBe(cover);
        expect(headCover({ id, name: 'renamed item', color: 0x3943a8 })).toBe(cover);
      }
    expect(headCover({ id: 0x1718, custom: true })).toBe('helm');
  });

  it('distinguishes open helmets and hooded garments from closed visors', () => {
    expect(headCover({ name: 'Plate helm' })).toBe('closed');
    expect(headCover({ name: 'Helm, raised visor' })).toBe('helm');
    expect(headCover({ name: 'Kabuto Mempo' })).toBe('closed');
    expect(headCover({ name: 'Hood_Mage' })).toBe('helm');
    expect(headCover({ name: 'Leather Ninja Hood' })).toBe('closed');
    expect(headCover({ name: 'Robin Hood cap' })).toBe('cap');
    expect(headCover({ name: 'Royal circlet' })).toBe('none');
    expect(headwearType({ id: 0x1718, name: 'helm' })).toBe('wizard');
  });

  it('builds lined masks, open cowls and pelts within field and portrait budgets', () => {
    for (const id of [0x1545, 0x1548, 0x154b, 0x26a1, 0x278e, 0xa42c, 0xa411]) {
      for (const portrait of [false, true]) {
        const g = createGeometry(portrait ? 1000 : 500);
        const head = anatomy(g, 0, 0, 0, 0);
        headWear(head, { portrait }, { id, color: 0x3943a8 }, 0, 0, 0, 15, portrait, false);
        const result = g.finish();
        expect(result.count).toBeGreaterThan(0);
        expect(result.limited).toBe(false);
        expect(result.data.every(Number.isFinite)).toBe(true);
      }
    }
  });
});
