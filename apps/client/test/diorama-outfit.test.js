import { describe, expect, it } from 'vitest';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { sampleFigure, drawFigures } from '../src/renderer/diorama-figures.js';
import { drawLife } from '../src/renderer/diorama-life.js';
import { wearableVariant } from '../src/renderer/diorama-equipment.js';
import { wield } from '../src/renderer/diorama-grip.js';
import { anatomy } from '../src/renderer/diorama-anatomy.js';
import { FLAG_WEARABLE, FLAG_LIGHT_SRC } from '../src/shared/tiledata-flags.js';

function costume(layer, name) {
  const id = 0x5bad;
  const assets = { tiledata: { statics: { [id]: { name, layer, flags: FLAG_WEARABLE } } } };
  const player = { serial: 1, x: 0, y: 0, z: 0, body: 400, direction: 4, equipment: new Map() };
  if (layer) player.equipment.set(layer, { itemId: id, serial: 82 });
  const m = sampleFigure(player, { player }, assets, { ox: 0, oz: 0, height: 0 });
  const g = createGeometry(4000);
  drawFigures(g, [m]);
  const mesh = g.finish();
  expect(mesh.limited, name).toBe(false);
  expect(mesh.data.every(Number.isFinite), name).toBe(true);
  return mesh.data;
}

describe('Clothing and accessories', () => {
  it('changes the actual field mesh for individual undyed garments and accessories', () => {
    const empty = costume();
    for (const [layer, name] of [
      [5, 'fancy shirt'],
      [6, 'feathered hat'],
      [8, 'ring'],
      [9, 'talisman'],
      [10, 'necklace'],
      [12, 'half apron'],
      [13, 'light armor'],
      [14, 'bracelet'],
      [17, 'body sash'],
      [17, 'doublet'],
      [18, 'elven glasses'],
      [19, 'kote sleeves'],
      [20, 'backpack'],
    ]) {
      const shape = costume(layer, name);
      expect(shape.length !== empty.length || shape.some((v, i) => v !== empty[i]), name).toBe(true);
    }
    expect(wearableVariant({ name: 'Backpack' }, 20)).toBe('pack');
    expect(wearableVariant({ name: '', layer: 15 })).toBeNull();
  });
  it('uses the same hat profiles for head and ground with no geometry below the support', () => {
    const types = new Set();
    for (const name of [
      'bandana',
      'norse helm',
      'wizard’s hat',
      'winged helm',
      'straw hat',
      'jester hat',
      'tribal mask',
      'tricorne hat',
    ]) {
      const g = createGeometry(300);
      const item = { id: 0x5bad, layer: 6, name, flags: FLAG_WEARABLE, x: 0, y: 0, z: 0, serial: 65 };
      types.add(wearableVariant(item));
      drawLife(g, { objects: [item] });
      const mesh = g.finish();
      expect(mesh.limited, name).toBe(false);
      expect(
        mesh.serials.every((s) => s === 65),
        name,
      ).toBe(true);
      expect(
        mesh.data.every((v, i) => i % STRIDE !== 1 || v >= 0),
        name,
      ).toBe(true);
      expect(
        mesh.data.some((v, i) => i % STRIDE === 7 && v < 0),
        name,
      ).toBe(true);
    }
    expect(types.size).toBe(8);
  });
  it('keeps book bindings, crooks and magic crystals within the camera prop allocation', () => {
    const shapes = new Set();
    for (const name of [
      'paladin spellbook',
      'necromancer book',
      'black staff',
      'wand',
      'gnarled staff',
      'crook',
      'fishing pole',
    ]) {
      const g = createGeometry(260);
      const r = anatomy(g, 0, 0, 0, 0);
      expect(wield(r, [0, 0, 0], { id: 0x100, name }, 1), name).toBe(true);
      const mesh = g.finish();
      expect(mesh.limited, name).toBe(false);
      expect(mesh.data.every(Number.isFinite), name).toBe(true);
      expect(
        mesh.data.some((v, i, a) => i % STRIDE === 0 && Math.hypot(v, a[i + 1], a[i + 2]) < 0.121),
        name,
      ).toBe(true);
      shapes.add(mesh.data.filter((_, i) => i % STRIDE < 3).join(','));
    }
    expect(shapes.size).toBe(7);
  });
  it('preserves the shard serial on an active portable light even without sprite art', () => {
    const o = {
      id: 0x1647,
      name: 'light source',
      flags: FLAG_WEARABLE | FLAG_LIGHT_SRC,
      x: 0,
      y: 0,
      z: 0,
      serial: 66,
    };
    const g = createGeometry(60),
      unlisted = [];
    drawLife(g, { objects: [o] }, new Set(), [], unlisted);
    expect(unlisted).toHaveLength(0);
    expect(g.finish().serials.some((s) => s === 66)).toBe(true);
  });
});
