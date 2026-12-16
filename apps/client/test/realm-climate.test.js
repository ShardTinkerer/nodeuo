// @vitest-environment happy-dom
import { it, expect } from 'vitest';
import { acceptRegionalScene } from '../src/world/regional-scene.js';
import { skyConditions } from '../src/renderer/diorama-climate.js';
import { cycleAt, decodeCalendar } from '../src/world/realm-cycle.js';
import { wearWeather, takePrint, sampleCoats, garmentState } from '../src/world/garment-weather.js';
import { edgeWeight, landMaterial } from '../src/renderer/realm-landscape.js';
import { FLAG_WET } from '../src/shared/tiledata-flags.js';

const clock = 1700000000000;
const weather = { viewer: 17, map: 1, fronts: [], scars: [] };
it('interpolates the last fifth of winter through spring in both views without changing the map', () => {
  const w = { player: { serial: 17 }, mapId: 1 };
  const frame = { ...weather, at: clock + 48000, calendar: { index: 3, at: clock, span: 60000 } };
  expect(acceptRegionalScene(w, frame, clock)).toBe(true);
  expect(cycleAt(w, clock).winter).toBe(1);
  expect(cycleAt(w, clock + 6000).spring).toBeCloseTo(0.5);
  expect(skyConditions(w, 0, false, clock + 6000).seasonPhase).toBe(3.5);
  expect(cycleAt(w, clock + 12000).spring).toBe(1);
  expect(skyConditions(w, 0, true, clock + 6000).seasonPhase).toBeUndefined();
  expect(cycleAt(w, clock + 20001).strength).toBe(0);
  w.mapId = 0;
  expect(cycleAt(w, clock).strength).toBe(0);
  w.mapId = 1;
  w.player.serial = 18;
  expect(cycleAt(w, clock).strength).toBe(0);
});
it('does not let invalid or absent schedules replace shard art', () => {
  for (const a of [
    null,
    { index: 0, at: clock, span: -1 },
    { index: 9, at: 0, span: 0 },
    { index: 2, span: 7, at: 0 },
  ])
    expect(decodeCalendar(a)).toBeUndefined();
  const w = { player: { serial: 17 }, mapId: 1 };
  acceptRegionalScene(w, { ...weather, at: clock, calendar: { index: 2, span: 0, at: 0 } }, clock);
  expect(cycleAt(w, clock + 5000).autumn).toBe(1);
  acceptRegionalScene(w, { ...weather, at: clock + 6000 }, clock + 6000);
  expect(cycleAt(w, clock + 6000).strength).toBe(0);
});
it('shares wet gear across perspective changes, dries under real roof cover and expires after four prints', () => {
  const mob = { serial: 2 },
    world = { mobiles: new Map([[2, mob]]) };
  const playerFigure = { serial: 2, x: 0, y: 0, z: 0, humanoid: true, self: true };
  const view = { climate: { rain: 1 }, time: 0, playerFigure };
  const field = new Uint8Array(64 * 64 * 4),
    samples = new Float32Array(32);
  for (let t = 0; t < 3100; t += 100) wearWeather(mob, t, 1, 0, false);
  const c = garmentState(mob);
  expect(c.wet).toBe(1);
  field[4 * (32 * 64 + 32) + 2] = 145;
  view.time = 4000;
  expect(sampleCoats(samples, view, field, false, world)).toBe(1);
  expect(samples[2]).toBeLessThan(1);
  expect(samples[2]).toBeGreaterThan(0.9);
  const steps = Array.from({ length: 5 }, () => takePrint(c));
  expect(steps[0]).toBeGreaterThan(steps[1]);
  expect(steps[3]).toBeGreaterThan(0);
  expect(steps[4]).toBe(0);
  expect(garmentState({ ...mob })).toBeUndefined();
  expect(wearWeather(mob, 45000, 1, 0, true)).toBeUndefined();
});
it('keeps indoor cloth dry, clears accumulated snow in rain and bounds crowd work', () => {
  const all = Array.from({ length: 19 }, (_, serial) => ({ serial, humanoid: true, x: 0, y: 0, z: 0 }));
  const world = { mobiles: new Map(all.map((m) => [m.serial, m])) };
  const view = { climate: { snow: 1 }, time: 3000, travellers: all };
  const out = new Float32Array(32);
  expect(sampleCoats(out, view, null, true, world)).toBe(0);
  expect(sampleCoats(out, view, null, false, world)).toBe(8);
  expect(out[3]).toBeGreaterThan(0);
  expect(wearWeather(all[0], 3200, 1, 0, false).snow).toBe(0);
});
it('limits feathering to the shared edge and keeps water and hazards out', () => {
  expect(edgeWeight(0, 11, 11, 0.6)).toBeCloseTo(0.416);
  expect(edgeWeight(0, -11, -11, 0.6)).toBe(0);
  expect(edgeWeight(0, 12, 12, 0.6)).toBe(0);
  expect(edgeWeight(0, 0, 0, 0.8)).toBe(0);
  expect(landMaterial(3, { flags: FLAG_WET })).toBe(0);
  expect(landMaterial(123, { name: 'grass' })).not.toBe(landMaterial(123, { name: 'cobblestone' }));
  expect(landMaterial(123, { name: 'acid marsh' })).toBe(0);
});
