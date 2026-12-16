import { describe, expect, it } from 'vitest';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { drawFigures } from '../src/renderer/diorama-figures.js';
import { anatomy } from '../src/renderer/diorama-anatomy.js';
import { metalFinish, tailored, flowingCape } from '../src/renderer/diorama-couture.js';

const plate = {
  1: { id: 0xf5e, name: 'broadsword' },
  2: { id: 0x1b72, name: 'bronze shield' },
  3: { id: 0x1711, name: 'boots' },
  4: { id: 0x1411, name: 'platemail legs' },
  6: { id: 0x1412, name: 'plate helm' },
  7: { id: 0x1414, name: 'platemail gloves' },
  10: { id: 0x1413, name: 'plate gorget' },
  13: { id: 0x1415, name: 'platemail' },
  19: { id: 0x1410, name: 'platemail arms' },
  20: { id: 0x1515, name: 'cloak', color: 0x633947 },
};
const mage = {
  1: { id: 0xefa, name: 'spellbook' },
  3: plate[3],
  6: { id: 0x1718, name: 'wizard hat' },
  8: { id: 0x108a, name: 'ring' },
  10: { id: 0x1088, name: 'necklace' },
  18: { id: 0x1087, name: 'earrings' },
  20: plate[20],
  22: { id: 0x1f03, name: 'arcane robe', color: 0x283668 },
};
const chain = {
  3: plate[3],
  4: { id: 0x13bc, name: 'chainmail leggings' },
  6: { id: 0x13bb, name: 'chainmail  coif' },
  13: { id: 0x13bf, name: 'chainmail tunic', color: 0x5c8523 },
  19: { id: 0x13ea, name: 'ringmail sleeves' },
};
const leather = {
  3: plate[3],
  4: { id: 0x13cb, name: 'leather leggings' },
  6: { id: 0x1db9, name: 'leather cap' },
  13: { id: 0x13cc, name: 'leather tunic' },
  14: { id: 0x1086, name: 'bracelet' },
  19: { id: 0x13cd, name: 'leather sleeves' },
};
function model(gear, mode = {}) {
  const actor = {
    serial: 0x406f,
    body: 400,
    humanoid: true,
    gear,
    dir: 4,
    x: 0,
    y: 0,
    z: 0,
    detailTier: 3,
    refine: true,
    self: true,
    ...mode,
  };
  const g = createGeometry(80000);
  const owners = [];
  drawFigures(g, [actor], owners);
  const out = g.finish();
  expect(out.limited).toBe(false);
  expect(out.data.every(Number.isFinite)).toBe(true);
  expect(owners).toEqual([{ serial: actor.serial, end: out.count }]);
  return out;
}
function has(data, mat) {
  for (let i = 8; i < data.length; i += STRIDE) if (data[i] === mat) return true;
  return false;
}
describe('Layered portrait and field clothing', () => {
  it('preserves the actor span and bounds the three close detail budgets', () => {
    for (const gear of [plate, mage, chain, leather]) {
      const portrait = model(gear, { portrait: true }),
        hero = model(gear),
        neighbour = model(gear, { self: false });
      expect(portrait.count).toBeGreaterThan(hero.count);
      expect(hero.count).toBeGreaterThan(neighbour.count);
      expect(hero.count).toBeLessThan(25000);
      expect(neighbour.count).toBeLessThan(12300);
    }
  });
  it('keeps links separate from scales and prioritises an explicit material and the outer robe', () => {
    expect(tailored(null)).toBe(false);
    expect(tailored({ bindSkin: true, portrait: true })).toBe(false);
    expect(metalFinish({ name: 'chainmail tunic', surface: 4 }, 16)).toBe(4);
    expect(has(model(chain).data, 38)).toBe(true);
    expect(has(model({ 13: { id: 0x2641, name: 'dragon breastplate' } }).data, 39)).toBe(true);
    expect(metalFinish({ id: 0x13bf }, 16)).toBe(38);
    expect(metalFinish({ id: 0x13bf, name: 'custom tunic' }, 15)).toBe(15);
    expect(metalFinish({ id: 0xb2c8, name: 'Dragon_Chest_H' }, 15)).toBe(39);
    expect(has(model({ ...chain, ...mage, 6: mage[6], 4: undefined }, { portrait: true }).data, 38)).toBe(
      false,
    );
    expect(has(model(mage, { portrait: true }).data, 40)).toBe(true);
  });
  it('unwraps the armour in local space and retains its colour through normal packing', () => {
    const sample = (x, z, yaw, colour) => {
      const g = createGeometry();
      anatomy(g, x, 0, z, yaw).profile(
        0,
        0,
        0,
        [
          [0.8, 0.186, 0.126],
          [1.3, 0.231, 0.148],
        ],
        colour,
        38,
        12,
      );
      return g.finish().data;
    };
    const a = sample(0, 0, 0, 0x3569be),
      b = sample(12, 9, 1, 0);
    expect(a.length).toBe(b.length);
    for (let i = 0; i < a.length; i += STRIDE) {
      expect(a[i + 6]).toBe(b[i + 6]);
      expect(a[i + 7]).toBe(b[i + 7]);
      expect(Math.floor((-a[i + 5] - 1) / 65536)).toBe(0xbe);
      expect(Math.floor((-b[i + 5] - 1) / 65536)).toBe(0);
    }
  });
  it('pins the clasp and changes the draped hem without adding a single triangle', () => {
    const cape = (time) => {
      const g = createGeometry();
      flowingCape(
        anatomy(g, 0, 0, 0, 0),
        { portrait: true, portraitTime: time },
        { wave: 0, step: 0, lift: 0 },
        0x317363,
        15,
      );
      return g.finish().data;
    };
    const a = cape(0),
      b = cape(1.63);
    let moving = 0;
    expect(a.length).toBe(b.length);
    for (let i = 0; i < a.length; i += STRIDE) {
      if (a[i + 1] < 0.5 && Math.abs(a[i] - b[i]) > 0.001) moving++;
      if (a[i + 1] > 1.39) expect(a[i]).toBe(b[i]);
    }
    expect(moving).toBeGreaterThan(100);
  });
});
