import { describe, it, expect } from 'vitest';
import { drawLife } from '../src/renderer/diorama-life.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { FLAG_WEARABLE, FLAG_LIGHT_SRC } from '../src/shared/tiledata-flags.js';
import { sceneLamps } from '../src/renderer/diorama-mesh.js';

// Use the loose-item router, including the workshop, furnishings and
// collection passes that can bypass the equipment dispatcher.
const pieces = [
  [0xefa, 'spellbook', 1],
  [0x1b7a, 'wooden shield', 2],
  [0x1415, 'platemail', 13],
  [0x1515, 'cloak', 20],
  [0x1f03, 'robe', 22],
  [0x1718, "wizard's hat", 6],
  [0x13b3, 'club', 1],
  [0x4073, 'glass sword', 1],
  [0x4072, 'bloodblade', 1],
  [0x13e4, "smith's hammer", 1],
  [0xfb4, 'sledge hammer', 1],
  [0xdf0, 'black staff', 2],
  [0xdf2, 'wand', 1],
  [0x9ee9, 'armor_platearms_sout', 0],
  [0x9eeb, 'armor_platelegs_sout', 0],
  [0x225e, '', 0],
  [0xa469, 'broken_shield_off_ea', 0],
];
const lights = [
  [0xa0f, 'candle', 2, true],
  [0xa15, 'lantern', 2, true],
  [0xa12, 'torch', 2, true],
  [0xf64, 'torch%es%', 2, false],
  [0x40ff, 'blue lantern', 2, true],
  [0xa769, 'lantern_on', 2, true],
  [0xa76a, 'lantern_off', 2, false],
];

function drop([id, name, layer, on], x) {
  return {
    id,
    name,
    layer,
    serial: 123,
    x,
    y: 0,
    z: 0,
    height: 1,
    flags: (layer ? FLAG_WEARABLE : 0) | (on ? FLAG_LIGHT_SRC : 0),
    exhibit: name ? undefined : 'collection',
  };
}

function sample(g, o, color) {
  g.reset();
  drawLife(g, { objects: [{ ...o, color }] });
  const mesh = g.finish();
  expect(mesh.limited).toBe(false);
  expect(mesh.serials?.includes(o.serial)).toBe(true);
  const rgb = [],
    shape = [],
    light = [];
  for (let i = 0; i < mesh.data.length; i += STRIDE) {
    const value =
      (Math.round(mesh.data[i + 3] * 255) << 16) |
      (Math.round(mesh.data[i + 4] * 255) << 8) |
      Math.round(mesh.data[i + 5] * 255);
    const mat = mesh.data[i + 8];
    rgb.push(value);
    shape.push(mesh.data[i], mesh.data[i + 1], mesh.data[i + 2], mat);
    if (mat === 1 || mat === 30) light.push(value);
  }
  return { rgb, shape, light };
}

describe('Dyes on dropped items', () => {
  it('updates, darkens to black and resets without changing geometry or picking', () => {
    const g = createGeometry(1400);
    for (const entry of [...pieces, ...lights])
      for (const x of [0, 19]) {
        const o = drop(entry, x);
        const label = o.id.toString(16) + ' at ' + x;
        const initial = sample(g, o, undefined);
        const red = sample(g, o, 0xe71d39);
        const teal = sample(g, o, 0x15ced1);
        const black = sample(g, o, 0);
        expect(red.rgb, label).toContain(0xe71d39);
        expect(teal.rgb, label).toContain(0x15ced1);
        expect(black.rgb, label).toContain(0);
        expect(red.shape, label).toEqual(initial.shape);
        expect(black.shape, label).toEqual(teal.shape);
        if (!x)
          expect(
            red.rgb.some((c, i) => c === teal.rgb[i] && c !== 0),
            label,
          ).toBe(true);
        expect(sample(g, o, undefined).rgb, label).toEqual(initial.rgb);
      }
  });
  it('dyes the housing or wax while the light flag controls the flame', () => {
    const g = createGeometry(1000);
    for (const entry of lights)
      for (const x of [0, 19]) {
        const o = drop(entry, x);
        const before = sample(g, o, undefined),
          after = sample(g, o, 0);
        expect(after.light, o.name).toEqual(before.light);
        expect(after.light.length > 0, o.name).toBe(entry[3]);
        expect(sceneLamps([{ ...o, color: 0 }]), o.name).toHaveLength(entry[3] ? 1 : 0);
      }
  });
});
