import { describe, expect, it } from 'vitest';
import { northernSky, activeCrystal } from '../src/renderer/diorama-aurora.js';
import { drawRitual } from '../src/renderer/diorama-rituals.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';

function setup() {
  const cue = {
    map: 1,
    phase: 3,
    intensity: 1,
    seed: 317,
    note: 1,
    stones: [3992, 3994, 3996].map((x, i) => ({ serial: i + 1, x, y: i === 1 ? 177 : 179, z: 0 })),
  };
  const world = {
    mapId: 1,
    aurora: cue,
    items: new Map(cue.stones.map((c) => [c.serial, { ...c, itemId: 0x2fe6 }])),
  };
  const model = { map: 1 };
  const run = northernSky();
  const frame = (now = 0, { night = 1, climate = {}, still = false, visible = true } = {}) =>
    run(world, model, now, night, climate, still, visible);
  return { cue, world, model, frame };
}
describe('Dagger Isle sky', () => {
  it('cuts one bounded cluster per item and preserves other dyes', () => {
    const stone = (hue, near, color) => {
      const g = createGeometry(300);
      expect(
        drawRitual(g, { id: 0x2fe6, name: 'tall crystal', hue, color, height: 18, x: 0, y: 0, z: 0 }, near),
      ).toBe(true);
      const mesh = g.finish().data;
      const heights = new Set();
      for (let i = 0; i < mesh.length; i += STRIDE) {
        expect(mesh[i + 8]).toBe(48);
        expect(Math.max(Math.abs(mesh[i]), Math.abs(mesh[i + 2]))).toBeLessThan(0.5);
        heights.add(mesh[i + 7]);
      }
      expect(heights.has(1) && heights.has(0)).toBe(true);
      expect(heights.size).toBeGreaterThan(12);
      return {
        faces: mesh.length / (3 * STRIDE),
        rgb: [...mesh.slice(3, 6)].map((n) => Math.round(n * 255)),
      };
    };
    const tide = stone(0x48d, true);
    expect(tide.faces).toBeLessThan(275);
    expect(stone(0x48d, false).faces).toBeLessThan(48);
    expect(tide.rgb).not.toEqual(stone(0x48e, false).rgb);
    expect(stone(0x489, false).rgb).not.toEqual(stone(0x48e, false).rgb);
    expect(stone(0x14, false, 0xe235a4).rgb).toEqual([226, 53, 164]);
  });
  it('ignores inactive, mismatched and malformed scenes', () => {
    const { world, cue, model, frame } = setup();
    expect(frame(0, { visible: false })).toBeNull();
    expect(frame(0, { night: 0.2 })).toBeNull();
    expect(frame()).toBeTruthy();
    model.underground = true;
    expect(frame()).toBeNull();
    model.underground = false;
    world.mapId = 0;
    expect(frame()).toBeNull();
    model.map = 0;
    expect(frame()).toBeNull();
    cue.map = 0;
    cue.phase = 7;
    expect(frame()).toBeNull();
    cue.phase = 2;
    cue.intensity = NaN;
    expect(frame()).toBeNull();
    world.aurora = null;
    expect(frame()).toBeNull();
  });
  it('follows all four stages, local intensity, night and weather cover', () => {
    const { cue, frame } = setup();
    const values = [0, 1, 2, 3].map((phase) => {
      cue.phase = phase;
      return frame(0, { still: true })[0];
    });
    expect(values).toEqual([0.26, 0.48, 0.74, 1]);
    cue.intensity = 0.6;
    expect(frame(0, { still: true })[0]).toBeCloseTo(0.6);
    expect(frame(0, { still: true, night: 0.52 })[0]).toBeCloseTo(0.3);
    expect(frame(0, { still: true, climate: { storm: 1 } })[0]).toBeLessThan(0.12);
  });
  it('eases phase changes, fades without a fresh event and never crosses facets', () => {
    const { world, cue, model, frame } = setup();
    cue.phase = 0;
    const start = frame()[0];
    cue.phase = 3;
    const brighter = frame(630)[0];
    expect(brighter).toBeGreaterThan(start);
    expect(brighter).toBeLessThan(1);
    world.aurora = null;
    expect(frame(1270)[0]).toBeLessThan(brighter);
    expect(frame(11000)).toBeNull();
    world.aurora = cue;
    expect(frame(11500)).toBeTruthy();
    world.aurora = null;
    model.map = world.mapId = 0;
    expect(frame(11550)).toBeNull();
  });
  it('shows one short meteor at full power and freezes under reduced motion', () => {
    const { frame, cue } = setup();
    cue.phase = 2;
    expect(frame(0)[2]).toBe(-1);
    expect(frame(1280)[2]).toBe(-1);
    cue.phase = 3;
    expect(frame(2000)[2]).toBe(-1);
    expect(frame(3355)[2]).toBe(0.5);
    expect(frame(4400)[2]).toBe(-1);
    expect(frame(18072)[2]).toBe(0.5);
    expect(frame(18073, { still: true })).toEqual(frame(19000, { still: true }));
    expect(frame(21000, { still: true })[2]).toBe(-1);
  });
  it('uses the exact live crystal serial and tile for lit facets', () => {
    const { world, frame, cue } = setup();
    const stone = () => activeCrystal(world, frame());
    expect(stone().slice(0, 3)).toEqual([3994, 0.42, 177]);
    cue.note = -1;
    expect(stone()).toBeNull();
    cue.note = 2;
    const item = world.items.get(3);
    for (const patch of [
      { itemId: 0x1234 },
      { hidden: true },
      { parent: 1 },
      { map: 0 },
      { x: 3997 },
      { y: 192 },
      { z: 2 },
    ]) {
      world.items.set(3, { ...item, ...patch });
      expect(stone()).toBeNull();
    }
    world.items.delete(3);
    expect(stone()).toBeNull();
  });
});
