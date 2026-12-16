import { describe, expect, it } from 'vitest';
import { drawFigures } from '../src/renderer/diorama-figures.js';
import { drawHeld } from '../src/renderer/diorama-gesture.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { LEATHER } from '../src/renderer/diorama-outfit.js';

const mesh = (gear, firstPerson) => {
  const g = createGeometry(firstPerson ? 2300 : 6800);
  const avatar = { serial: 1, body: 400, humanoid: true, gear, dir: 4, x: 0, y: 0, z: 0 };
  if (firstPerson) drawHeld(g, avatar);
  else drawFigures(g, [avatar]);
  const result = g.finish();
  expect(result.limited).toBe(false);
  return result.data;
};
const painted = (data, color, mat) => {
  for (let i = 0; i < data.length; i += STRIDE) {
    if (data[i + 8] !== mat) continue;
    const rgb = [3, 4, 5].reduce((c, k) => (c << 8) | Math.round(data[i + k] * 255), 0);
    if (rgb === color) return true;
  }
  return false;
};

describe('Worn and first-person dye finishes', () => {
  it('lets a hue replace the fixed accent paint without changing geometry', () => {
    for (const [id, name, layer] of [
      [0x90c, 'glass sword', 1],
      [0x8fe, 'bloodblade', 1],
      [0x13b3, 'club', 1],
      [0x1b7a, 'wooden shield', 2],
      [0x1b76, 'kite shield', 2],
      [0xefa, 'spellbook', 1],
      [0x1647, 'light source', 2],
    ])
      for (const firstPerson of [false, true]) {
        const sample = (color) => mesh({ [layer]: { id, name, lit: true, color } }, firstPerson);
        const blue = sample(0x1089d0),
          black = sample(0);
        expect(blue.length).toBe(black.length);
        expect(
          blue.some((v, i) => i % STRIDE === 5 && v !== black[i]),
          name,
        ).toBe(true);
        expect(
          blue.some((v, i) => i % STRIDE < 3 && v !== black[i]),
          name,
        ).toBe(false);
      }
  });
  it('retains individual gloved-hand, sleeve, robe and armour finishes', () => {
    const gear = {
      1: { id: 0xefa, name: 'spellbook', color: 0x6a2477 },
      7: { id: 0x13c6, name: 'leather gloves', color: 0x885a20 },
      13: { id: 0x1415, name: 'platemail', color: 0x438781 },
      19: { id: 0x13dc, name: 'studded sleeves', color: 0x643317 },
    };
    for (const firstPerson of [true, false]) {
      const suit = mesh(gear, firstPerson);
      expect(painted(suit, gear[7].color, LEATHER)).toBe(true);
      expect(painted(suit, gear[19].color, LEATHER)).toBe(true);
      if (!firstPerson) expect(painted(suit, gear[13].color, 16)).toBe(true);
      const robe = mesh({ ...gear, 22: { id: 0x1f03, name: 'robe', color: 0x4654b1 } }, firstPerson);
      expect(painted(robe, 0x4654b1, 15)).toBe(true);
      expect(painted(robe, gear[19].color, LEATHER)).toBe(false);
    }
  });
});
