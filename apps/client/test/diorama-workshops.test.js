import { describe, it, expect } from 'vitest';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { drawWorkshop, workshopIndex, workshopLamp } from '../src/renderer/diorama-workshops.js';
import { sceneLamps } from '../src/renderer/diorama-mesh.js';
import { drawLife } from '../src/renderer/diorama-life.js';

const item = (id, x = 0, z = 0, height = 0) => ({ id, x, z, y: height / 7 });
function draw(o, near = true, companions = []) {
  const g = createGeometry(850);
  expect(drawWorkshop(g, o, near, workshopIndex(companions))).toBe(true);
  return g.finish();
}
function channel(mesh, index) {
  const values = [];
  for (let i = index; i < mesh.data.length; i += STRIDE) values.push(mesh.data[i]);
  return values;
}

describe('Worker workshop tiles', () => {
  it('lights the firebox only, including every animation frame, without relying on English names', () => {
    expect(
      sceneLamps([item(0xfb1, -1, 2, 7), item(0xfb0), item(0xfb8), { ...item(0xb41), name: 'forge' }]),
    ).toEqual([{ x: -1, y: 2, z: 2, magic: false, index: 0 }]);
    for (const start of [0x197a, 0x1986, 0x1992, 0x199e]) {
      for (let f = 0; f < 4; f++) {
        const bellows = item(start + f),
          fire = item(start + 4 + f),
          end = item(start + 8 + f);
        expect(workshopLamp(bellows)).toBeNull();
        expect(workshopLamp(end)).toBeNull();
        expect(workshopLamp(fire)).toEqual({ x: 0, y: 1, z: 0, magic: false });
        expect(draw(bellows).animated).toBe(false);
        expect(draw(end).animated).toBe(false);
        expect(draw(fire).animated).toBe(true);
      }
    }
    const south = [0x197a, 0x197e, 0x19a2, 0x199e].map((id, i) => item(id, i));
    const east = [0x1986, 0x198a, 0x1996, 0x1992].map((id, i) => item(id, 0, i));
    expect(sceneLamps(south).map((lamp) => lamp.x)).toEqual([1, 2]);
    expect(sceneLamps(east).map((lamp) => lamp.z)).toEqual([1, 2]);
  });

  it('the bellows spouts point into their adjacent fireboxes, not outside the four-tile addon', () => {
    const bounds = (id, axis) => channel(draw(item(id)), axis);
    expect(Math.max(...bounds(0x197a, 0))).toBeGreaterThan(0.5);
    expect(Math.min(...bounds(0x199e, 0))).toBeLessThan(-0.5);
    expect(Math.max(...bounds(0x1986, 2))).toBeGreaterThan(0.5);
    expect(Math.min(...bounds(0x1992, 2))).toBeLessThan(-0.5);
  });

  it('sets tongs on the Britain anvil without moving items on another floor or tile', () => {
    const anvil = item(0xfb0, 1, -1, -20);
    const tongs = Object.freeze(item(0xfbb, 1, -1, -17));
    const height = (companions) => Math.min(...channel(draw(tongs, true, companions), 1));
    expect(height([anvil])).toBeCloseTo(-15 / 7, 2);
    expect(height([item(0xfb0, 1, -1, 0), item(0xfb0, 1, -2, -20)])).toBeCloseTo(-17 / 7, 2);
    expect(height([item(0xfb0, 1, -1, -30)])).toBeCloseTo(-17 / 7, 2);
    expect(tongs.y).toBe(-17 / 7);
    const horizontal = draw(item(0xfb0));
    const vertical = draw(item(0xfaf));
    expect(Math.min(...channel(horizontal, 0))).toBeCloseTo(-Math.max(...channel(vertical, 2)));
    expect(Math.max(...channel(horizontal, 1))).toBeCloseTo(5 / 7, 2);
  });

  it('keeps individual server ownership when the ringmail is displayed on a peg board', () => {
    const armor = { ...item(0x13e7), name: 'ringmail armor', serial: 0x40000001 };
    const board = { ...item(0xc39), name: 'peg board', serial: 0x40000002 };
    for (const objects of [
      [armor, board],
      [board, armor],
    ]) {
      const g = createGeometry(1200);
      drawLife(g, { objects });
      const mesh = g.finish();
      expect(new Set(mesh.serials)).toEqual(new Set([armor.serial, board.serial]));
      expect(channel(mesh, 8)).toContain(26);
    }
    const g = createGeometry();
    expect(drawWorkshop(g, armor, true, workshopIndex([item(0xc39, 0, 0, 20)]))).toBe(false);
    expect(g.count).toBe(0);
  });

  it('uses the installed art IDs, stays inside its LOD budgets and preserves dynamic materials', () => {
    for (const id of [
      0xfaf, 0xfb1, 0x197a, 0x197e, 0x19b8, 0x1a88, 0x1bf1, 0x974, 0xe7b, 0xb41, 0x105f, 0x1015, 0x9d8e,
    ]) {
      const near = draw(item(id));
      const far = draw(item(id), false);
      expect(near.data.every(Number.isFinite)).toBe(true);
      expect(near.count).toBeLessThan(750);
      expect(far.count).toBeLessThan(240);
      expect(far.count).toBeLessThan(near.count);
      expect(far.animated).toBe(near.animated);
    }
    for (const near of [true, false]) {
      expect(channel(draw(item(0xe7b), near), 8)).toContain(2);
      expect(channel(draw(item(0xfb1), near), 8)).toContain(30);
      expect(channel(draw(item(0x197e), near), 8)).toContain(30);
    }
    const g = createGeometry(2);
    for (const id of [0xfaa, 0x1018, 0x19aa, 0x1a84, 0x1a85, 0x1a89, 0x1a8a, 0x1bfb, 0x1ebb]) {
      expect(drawWorkshop(g, item(id))).toBe(false);
    }
    expect(g.count).toBe(0);
    expect(drawWorkshop(g, item(0xfb1))).toBe(true);
    expect(g.full).toBe(true);
    expect(g.count).toBe(2);
  });
});
