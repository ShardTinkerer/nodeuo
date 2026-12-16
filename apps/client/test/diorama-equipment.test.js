import { describe, it, expect } from 'vitest';
import { drawEquipment, equipmentStyle, wearableVariant } from '../src/renderer/diorama-equipment.js';
import { wield } from '../src/renderer/diorama-grip.js';
import { anatomy } from '../src/renderer/diorama-anatomy.js';
import { drawLife } from '../src/renderer/diorama-life.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { FLAG_WEARABLE, FLAG_WALL } from '../src/shared/tiledata-flags.js';

// Static item data is optional on a clean checkout. Use the same flags and
// layer contract as actual TileData without checking in any asset archive.
const pieces = [
  [1, 'spellbook', 'book'],
  [2, 'buckler', 'shield'],
  [2, 'kite shield', 'kite'],
  [2, 'black staff', 'staff'],
  [1, 'bow', 'crescent'],
  [1, 'smith’s hammer', 'hammer'],
  [2, 'axe', 'axe'],
  [1, 'war fork', 'pike'],
  [1, 'ceremonial blade', 'relic'],
  [1, 'whip', 'coil'],
  [3, 'boots', 'boots'],
  [3, 'sandals', 'sandals'],
  [3, 'shoes', 'shoes'],
  [4, 'short pants', 'trousers'],
  [5, 'fancy shirt', 'shirt'],
  [6, 'wizard’s hat', 'wizard'],
  [6, 'winged helm', 'helmet'],
  [6, 'straw hat', 'hat'],
  [6, 'deer mask', 'mask'],
  [6, 'flower garland', 'circlet'],
  [7, 'studded gloves', 'gloves'],
  [8, 'ring', 'ring'],
  [9, 'talisman', 'charm'],
  [10, 'necklace', 'necklace'],
  [10, 'studded gorget', 'collar'],
  [11, 'hair', 'wig'],
  [11, 'gargoyle horns', 'horns'],
  [12, 'belt', 'belt'],
  [13, 'platemail', 'torso'],
  [14, 'bracelet', 'bracelet'],
  [16, 'long beard', 'wig'],
  [17, 'body sash', 'sash'],
  [17, 'full apron', 'apron'],
  [18, 'earrings', 'earrings'],
  [18, 'elven glasses', 'glasses'],
  [19, 'leather sleeves', 'sleeves'],
  [20, 'cloak', 'cape'],
  [20, 'elven quiver', 'quiver'],
  [22, 'gilded dress', 'robe'],
  [23, 'kilt', 'skirt'],
];
function object(layer, name, id = 1) {
  return { x: 0, y: 0, z: 0, layer, id, flags: FLAG_WEARABLE, name };
}
describe('Wearables on the ground', () => {
  it('keeps crests outward and draws the leather reverse towards the camera', () => {
    const g = createGeometry(300);
    const r = anatomy(g, 0, 0, 0, 0);
    wield(r, [0, 0, 0], object(2, 'shield_virtue'), -1);
    const { data, limited } = g.finish();
    expect(limited).toBe(false);
    const depths = (rgb) => {
      const values = [];
      for (let i = 0; i < data.length; i += STRIDE)
        if (rgb.every((value, k) => Math.round(data[i + 3 + k] * 255) === value)) values.push(data[i + 2]);
      expect(values.length).toBeGreaterThan(0);
      return values;
    };
    expect(Math.min(...depths([194, 215, 234]))).toBeGreaterThan(Math.max(...depths([73, 51, 43])));
  });
  it('uses distinct silhouettes for related inventory graphics', () => {
    const names = [
      'tessen',
      'cyclone',
      'magic sword',
      'shortblade',
      'soul glaive',
      'no-dachi',
      'war fork',
      'war mace',
      'wooden club',
      'double axe',
      'scythe',
    ];
    const variants = new Set(),
      shapes = new Set();
    const g = createGeometry(300);
    for (const name of names) {
      g.reset();
      const o = object(1, name);
      variants.add(wearableVariant(o, 1));
      drawEquipment(g, o, true);
      const mesh = g.finish();
      expect(mesh.limited, name).toBe(false);
      expect(mesh.data.every(Number.isFinite), name).toBe(true);
      shapes.add(mesh.data.filter((_, i) => i % STRIDE < 3).join(','));
    }
    expect(variants.size).toBe(names.length);
    expect(shapes.size).toBe(names.length);
  });
  it('uses the visual layer for all styles and keeps low detail below 25 triangles', () => {
    const g = createGeometry(300);
    for (const [layer, name, style] of pieces) {
      const o = object(layer, name);
      expect(equipmentStyle(o), name).toBe(style);
      for (const near of [true, false]) {
        g.reset();
        expect(drawEquipment(g, o, near)).toBe(true);
        const mesh = g.finish();
        expect(mesh.limited, name).toBe(false);
        expect(mesh.count, name).toBeGreaterThan(0);
        if (!near) expect(mesh.count, name).toBeLessThan(25);
        expect(mesh.data.every(Number.isFinite), name).toBe(true);
        expect(
          mesh.data.every((v, i) => i % STRIDE !== 1 || v >= 0),
          name,
        ).toBe(true);
      }
    }
  });
  it('does not steal walls, magical effects, backpack containers, faces or lighting', () => {
    const g = createGeometry(40);
    for (const t of [
      { ...object(1, 'stone wall'), flags: FLAG_WALL | 2 },
      object(21, 'backpack'),
      object(15, ''),
      object(2, 'blue lantern'),
      object(2, 'torch'),
      object(2, 'candle'),
      object(0, 'moongate'),
    ]) {
      expect(drawEquipment(g, t, true)).toBe(false);
    }
    expect(g.count).toBe(0);
  });
  it('keeps equipped hues on dropped garments', () => {
    const g = createGeometry(300);
    drawEquipment(g, { ...object(20, 'cloak'), color: 0x23814e }, true);
    const a = g.finish();
    expect(
      a.data.some(
        (v, i) =>
          i % STRIDE === 3 &&
          Math.round(v * 255) === 0x23 &&
          Math.round(a.data[i + 1] * 255) === 0x81 &&
          Math.round(a.data[i + 2] * 255) === 0x4e,
      ),
    ).toBe(true);
  });
  it('resolves plant names as equipment before garden prop matching', () => {
    const scene = createGeometry(500),
      single = createGeometry(500);
    for (const t of [
      object(1, 'book of bushido', 9100),
      object(6, 'mushroom_hat', 46090),
      object(6, 'flower garland', 8965),
    ]) {
      scene.reset();
      single.reset();
      drawLife(scene, { objects: [t] });
      drawEquipment(single, t, true);
      expect(scene.count).toBe(single.count);
      const expected = single.finish().data;
      expect(scene.finish().data.every((v, i) => v === expected[i])).toBe(true);
    }
  });
});
describe('Trammel armouries', () => {
  const display = (name, id, layer = 0) => ({ ...object(layer, name, id), flags: 0 });
  it('distinguishes shop clothing from similarly named walls and curtains', () => {
    for (const [name, id, layer, style] of [
      ['studded tunic', 0x13e0, 13, 'torso'],
      ['chainmail leggings', 0x13bc, 4, 'trousers'],
      ['ringmail sleeves', 0x13ea, 19, 'sleeves'],
      ['ringmail armor', 0x13e8, 13, 'torso'],
      ['hildebrandt shield', 0xaf1b, 0, 'shield'],
    ]) {
      expect(equipmentStyle(display(name, id, layer)), name).toBe(style);
    }
    for (const name of [
      'curtain sash',
      'wooden wall',
      'display case',
      'rack of canvases',
      'cloakroom',
      'armory sign',
    ]) {
      expect(equipmentStyle(display(name, 1, 13)), name).toBeNull();
    }
  });
  it('keeps the mural against the wall and draws the armour on a mannequin', () => {
    const g = createGeometry(560);
    for (const [name, id] of [
      ['decorative armor', 0x1512],
      ['decorative weapons', 0x155c],
      ['decorative weapons', 0x155e],
      ['sword display', 0x2a46],
      ['horse shoes', 0xfb6],
      ['wig stand', 0xe08],
      ['belt pouch', 0x9b0],
    ]) {
      for (const near of [false, true]) {
        g.reset();
        expect(drawEquipment(g, display(name, id), near)).toBe(true);
        const m = g.finish();
        expect(m.limited, name).toBe(false);
        expect(m.data.every(Number.isFinite), name).toBe(true);
        if (name === 'decorative weapons') {
          const depth = id === 0x155c ? 2 : 0;
          expect(m.data.every((v, i) => i % STRIDE !== depth || v < 0)).toBe(true);
        }
        if (name === 'decorative armor')
          expect(Math.max(...m.data.filter((_, i) => i % STRIDE === 1))).toBeGreaterThan(1.9);
      }
    }
  });
  it('keeps both orientations of the eight-piece rack inside their original footprint', () => {
    const g = createGeometry(148);
    for (let id = 0x124e; id <= 0x125d; id++) {
      g.reset();
      drawEquipment(g, display('rack', id), true);
      const m = g.finish();
      expect(m.limited).toBe(false);
      expect(m.data.every((v, i) => ![0, 2].includes(i % STRIDE) || Math.abs(v) < 0.503)).toBe(true);
    }
  });
});
