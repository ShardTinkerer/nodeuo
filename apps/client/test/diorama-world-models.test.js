import { describe, it, expect } from 'vitest';
import { drawBuildings } from '../src/renderer/diorama-buildings.js';
import { drawLife } from '../src/renderer/diorama-life.js';
import { localExhibit } from '../src/renderer/diorama-exhibits.js';
import { STRIDE, createGeometry } from '../src/renderer/diorama-geometry.js';
import { drawDistrict } from '../src/renderer/diorama-district.js';

function render(objects) {
  const g = createGeometry(5000);
  const m = {
    ox: 0,
    oz: 0,
    objects: objects.map((o) => ({ x: 0, y: 0, z: 0, height: 0, flags: 0, ...o })),
    ground: [],
    houses: [],
    people: [],
  };
  const handled = drawBuildings(g, m);
  const extra = [];
  drawLife(g, m, handled, [], extra);
  const output = g.finish();
  expect(output.limited).toBe(false);
  expect(output.data.every(Number.isFinite)).toBe(true);
  const points = [];
  for (let i = 0; i < output.data.length; i += STRIDE) points.push(output.data.subarray(i, i + 3));
  return { ...output, points, extra };
}
function span(points, i) {
  const values = points.map((p) => p[i]);
  return [Math.min(...values), Math.max(...values)];
}

describe('World decorations', () => {
  it('respects local blank-art signatures and keeps foreign artwork on the relief path', () => {
    const id = 0x3609,
      meta = {
        name: '',
        flags: 0x2600,
        height: 10,
        layer: 0,
        flagsHi: 0,
        weight: 255,
        animId: 0,
        lightIndex: 0,
      };
    const exhibit = localExhibit(id, meta);
    const t = { ...meta, unnamed: true, id };
    expect(exhibit).toBe('district');
    expect(localExhibit(id, { ...meta, weight: 0 })).toBeFalsy();
    expect(localExhibit(id, { ...meta, name: 'foreign' })).toBeFalsy();
    const local = render([{ ...t, exhibit }]);
    expect(local.extra).toEqual([]);
    expect(span(local.points, 1)[1]).toBeCloseTo(5 / 7 - 0.003);
    expect(render([t]).extra).toHaveLength(1);
    expect(drawDistrict(createGeometry(100), { ...t, serial: 123, exhibit }, true)).toBe(false);
  });

  it('keeps unused glyphs out of local scenery without suppressing a foreign sprite', () => {
    const t = { name: '', id: 0x229a, unnamed: true };
    const local = render([{ ...t, exhibit: 'district' }]);
    expect(local.count).toBe(0);
    expect(local.extra).toHaveLength(0);
    expect(render([t]).extra).toHaveLength(1);
  });

  it('draws the diagonal edge of raised land without a square blocking the opening', () => {
    for (const [id, name, flags, h] of [
      [0x9ae7, 'eodon', 0x2200, 5],
      [0x7b3, 'wood', 0x2600, 2],
    ]) {
      const { points, count } = render([{ name, id, flags, height: 5 }]);
      expect(count).toBe(8);
      expect(span(points, 1)[1]).toBeCloseTo(h / 7);
      expect(new Set(points.map((p) => [p[0], p[2]].join('/'))).size).toBe(3);
    }
  });

  it('orients all four gargish staircases using the art direction, including shared flag pairs', () => {
    for (const [dir, axis, side] of [
      ['east', 0, 1],
      ['north', 2, -1],
      ['south', 2, 1],
      ['west', 0, -1],
    ]) {
      const id = 0x435a + ['east', 'north', 'south', 'west'].indexOf(dir);
      const { points } = render([{ id, name: 'gargstaira1 ' + dir, flags: 0x2600, height: 5 }]);
      const top = points.filter((p) => p[1] > 0.7);
      expect(top.length).toBeGreaterThan(0);
      expect(top.every((p) => p[axis] * side > 0.15)).toBe(true);
    }
  });

  it('assembles two 3 by 3 bed orientations with the headboard on one edge', () => {
    for (const start of [0x4010, 0x4019]) {
      const { points } = render(
        Array.from({ length: 9 }, (_, i) => ({
          id: start + i,
          x: i % 3,
          z: Math.floor(i / 3),
          name: 'large gargoyle bed (',
        })),
      );
      const edge = points.filter((p) => p[1] > 0.92);
      const axis = start === 0x4010 ? 2 : 0;
      expect(span(edge, axis)[1]).toBeLessThan(-0.2);
      expect(span(edge, 2 - axis)[1] - span(edge, 2 - axis)[0]).toBeGreaterThan(2.94);
      expect(span(points, 1)[1]).toBeLessThan(1.38);
    }
  });

  it('retains individual serials for thin attachments on the same tile', () => {
    const { serials, points, extra } = render([
      { id: 0x4b20, name: 'wall sign east', serial: 4 },
      { id: 0x9964, name: 'wall fern south', serial: 14 },
    ]);
    expect(new Set(serials)).toEqual(new Set([4, 14]));
    expect(span(points, 1)[1]).toBeLessThan(0.7);
    expect(extra).toHaveLength(0);
  });

  it('places and reuses figurines at table scale with no bare pedestals', () => {
    const t = { id: 0x21c3, name: 'sea serpent' };
    const a = render([t]),
      b = render([{ ...t, x: 18, y: 2 }]);
    expect(a.count).toBeGreaterThan(80);
    expect(a.count).toBe(b.count);
    expect(span(a.points, 1)[1]).toBeLessThan(0.41);
    expect(span(a.points, 0)[0] + 18).toBeCloseTo(span(b.points, 0)[0]);
    expect(span(a.points, 1)[1] + 2).toBeCloseTo(span(b.points, 1)[1]);
  });

  it('keeps distant market goods, hanging webs and dungeon marks within their triangle budget', () => {
    for (const [id, name] of [
      [0xf13, 'rub%ies/y%'],
      [0x1045, 'sack%s% of flour'],
      [0x11f0, 'hammock'],
      [0xc81, 'ear%s% of corn'],
      [0x122, 'spiderweb'],
      [0x122, 'blood'],
    ]) {
      const result = render([{ x: 18, name, id }]);
      expect(result.extra, name).toEqual([]);
      expect(result.count, name).toBeGreaterThan(0);
      expect(result.count, name).toBeLessThan(126);
      if (name === 'hammock') expect(span(result.points, 1)[1]).toBeGreaterThan(0.72);
      if (name === 'ear%s% of corn') expect(span(result.points, 1)[1]).toBeLessThan(0.26);
    }
  });
});
