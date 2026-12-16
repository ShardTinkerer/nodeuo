import { describe, it, expect, vi } from 'vitest';
import { adaptiveDetail, gpuProbe } from '../src/renderer/diorama-load.js';
import { idlePoseCache } from '../src/renderer/diorama-residency.js';
import { materialFiltering } from '../src/renderer/diorama-materials.js';
import { airField, atmosphereKinds as K } from '../src/renderer/diorama-air-field.js';
import { skyConditions } from '../src/renderer/diorama-climate.js';
import { acceptRegionalScene } from '../src/world/regional-scene.js';
import { townActivity } from '../src/renderer/diorama-town.js';
import { stepDirection, stepRise, stepHeight } from '../src/renderer/diorama-steps.js';
import { footHeight, footprint, shoePlane } from '../src/renderer/diorama-footing.js';
import {
  followSaddle,
  weightTransfer,
  secondaryMotion,
  planActors,
} from '../src/renderer/diorama-performance.js';
import { saddleRise } from '../src/renderer/diorama-saddle.js';
import { drawBuildings } from '../src/renderer/diorama-buildings.js';
import { createGeometry } from '../src/renderer/diorama-geometry.js';
import { FLAG_WINDOW, FLAG_WALL } from '../src/shared/tiledata-flags.js';

describe('Adaptive display', () => {
  it('ignores idle gaps and short spikes, distinguishing CPU and GPU load', () => {
    for (const cpu of [3, 34]) {
      const tick = adaptiveDetail();
      const stats = { quality: 'auto', gpuMs: cpu === 3 ? 34 : 5, gpuSamples: 1 };
      for (let i = 0; i < 30; i++) expect(tick(stats, 140, false, cpu)).toBe(false);
      for (let i = 0; i < 9; i++) expect(tick(stats, 42, true, cpu)).toBe(false);
      expect(tick(stats, 42, true, cpu)).toBe(cpu === 3);
      expect(!!stats.easeMirrors).toBe(cpu === 3);
      expect(!!stats.easeActors).toBe(cpu === 34);
      for (let i = 0; i < 180; i++) tick(stats, 16, true, 4);
      expect(stats.easeActors || stats.easeMirrors).toBeFalsy();
    }
  });
  it('uses the fallback governor only after easing mirrors and never on manual presets', () => {
    const sample = adaptiveDetail();
    const stats = { quality: 'auto' };
    for (let i = 0; i < 9; i++) expect(sample(stats, 56, true, 6)).toBe(false);
    expect(sample(stats, 56, true, 6)).toBe(true);
    stats.quality = 'ultra';
    for (let i = 0; i < 30; i++) expect(sample(stats, 56, true, 6)).toBe(false);
    expect(stats.easeMirrors).toBe(false);
  });
  it('never waits for GPU completion and drops disjoint timings', () => {
    const own = vi.fn(),
      stats = { frames: 0 };
    expect(gpuProbe({ getExtension: () => null }, own, stats)).toBeUndefined();
    const gl = {
      getExtension: () => ({ TIME_ELAPSED_EXT: 13, GPU_DISJOINT_EXT: 14 }),
      createQuery: () => ({}),
      beginQuery: vi.fn(),
      endQuery: vi.fn(),
      getParameter: vi.fn(() => false),
      QUERY_RESULT_AVAILABLE: 1,
      QUERY_RESULT: 2,
      getQueryParameter: vi.fn((_, k) => (k === 1 ? false : 12000000)),
    };
    const probe = gpuProbe(gl, own, stats);
    expect(probe.begin()).toBe(true);
    probe.end();
    stats.frames = 3;
    expect(probe.begin()).toBe(false);
    stats.frames = 8;
    expect(probe.begin()).toBe(false);
    expect(gl.getQueryParameter).toHaveBeenCalledTimes(1);
    gl.getQueryParameter.mockImplementation((_, k) => (k === 1 ? true : 12000000));
    stats.frames = 16;
    expect(probe.begin()).toBe(true);
    probe.end();
    expect(stats.gpuMs).toBeCloseTo(12);
    gl.getParameter.mockReturnValue(true);
    stats.frames = 24;
    if (probe.begin()) probe.end();
    expect(stats.gpuMs).toBeNull();
    expect(own).toHaveBeenCalledTimes(1);
  });
  it('caps anisotropy to the card and only uploads state on change', () => {
    const gl = { getExtension: () => null };
    expect(materialFiltering(gl, {})('high')).toBe(1);
    Object.assign(gl, {
      getExtension: () => ({}),
      getParameter: vi.fn(() => 3),
      activeTexture: vi.fn(),
      bindTexture: vi.fn(),
      texParameterf: vi.fn(),
    });
    const filter = materialFiltering(gl, {});
    expect(filter('auto')).toBe(2);
    expect(filter('auto')).toBe(2);
    expect(filter('high')).toBe(3);
    expect(filter('auto', true)).toBe(1);
    expect(gl.getParameter).toHaveBeenCalledTimes(1);
    expect(gl.texParameterf).toHaveBeenCalledTimes(3);
  });
  it('retains the close detail profile and current focus during a CPU downgrade', () => {
    const actor = (x) => ({ serial: x + 1, x, y: 0, z: 0, body: 401, humanoid: true });
    const group = [actor(0), actor(1), actor(6), actor(7)];
    planActors(group, new Map(), { easeActors: true, hideSelf: true, focus: 8 });
    expect(group[1].detailTier).toBe(3);
    expect(group[2].detailTier).toBe(0);
    expect(group[3].detailTier).toBeGreaterThan(0);
  });
  it('under CPU pressure only reuses distant, idle, unchanged poses', () => {
    const cache = idlePoseCache(),
      model = {},
      view = { eye: { x: 0, z: 0 }, yaw: 0 };
    const stats = { easeActors: true, reusedPoses: 0 };
    const actor = { serial: 1, x: 0, y: 0, z: -8, dir: 1, body: 401, gear: { 1: { id: 3 } } };
    const tick = (m, t) => cache([m], t, model, view, stats)[0];
    expect(tick(actor, 0)).toBe(actor);
    expect(tick({ ...actor }, 40)).toBe(actor);
    for (const update of [
      { dir: 4 },
      { gear: { 1: { id: 4 } } },
      { z: -3 },
      { talking: true },
      { focused: true },
      { flinch: 0.3 },
      { action: 'cast' },
    ]) {
      tick(actor, 80);
      const m = { ...actor, ...update };
      expect(tick(m, 95)).toBe(m);
    }
  });
});

const point = (x, z, y = 0) => ({ x, y, z, known: true, id: 3, name: 'grass' });
const surface = () => {
  const ground = [];
  for (let x = -12; x <= 13; x++) for (let z = -12; z <= 13; z++) ground.push(point(x, z));
  return { ground, half: 12, ox: 1300, oz: 1500, houses: [], objects: [] };
};
const cell = (x, z) => ((z + 32) * 64 + x + 32) * 4;
describe('Weather, sites and architecture', () => {
  it('adds a moving front to local weather without touching packets or leaking underground', () => {
    const world = {
      mapId: 0,
      player: { serial: 1, x: 10, y: 15, z: 0 },
      localWeather: { kind: 0, particles: 11 },
    };
    const p = {
      viewer: 1,
      map: 0,
      at: 5000,
      scars: [],
      fronts: [
        {
          id: 'north',
          kind: 'storm',
          map: 0,
          x: 10,
          y: 10,
          z: 0,
          radius: 12,
          intensity: 0.8,
          dx: 0,
          dy: 1,
          startedAt: 0,
          expiresAt: 30000,
        },
      ],
    };
    expect(acceptRegionalScene(world, p, 5000)).toBe(true);
    expect(skyConditions(world, 0, false, 5000)).toMatchObject({
      rain: 0.8,
      storm: 0.8,
      windX: 0,
      windY: 0.8,
      wetness: 0.8,
    });
    expect(skyConditions(world, 0, true, 5000)).toMatchObject({ rain: 0, storm: 0 });
    expect(skyConditions(world, 0, false, 26000).rain).toBeCloseTo(0.2);
    expect(world.localWeather).toEqual({ kind: 0, particles: 11 });
  });
  it('encodes basin mist, water gnats and fireflies in the original instance budget', () => {
    const model = surface();
    const field = new Uint8Array(64 * 64 * 4);
    for (const t of model.ground) {
      if (Math.abs(t.x) === 4) t.y = 1.5;
      field[cell(t.x, t.z)] = t.z > 0 ? 2 : 12;
    }
    const result = airField(model, { field });
    const kinds = new Set();
    for (let j = 3; j < result.instances.length; j += 4) kinds.add(result.instances[j] & 63);
    expect(result.field[cell(0, -2) + 3]).toBeGreaterThan(0);
    expect(result.field[cell(6, -2) + 3]).toBe(0);
    expect(kinds.has(K.gnat)).toBe(true);
    expect(kinds.has(K.firefly)).toBe(true);
    expect(result.instances.length / 4).toBeLessThanOrEqual(384);
    expect(airField(model, { field }).instances).toEqual(result.instances);
  });
  it('uses a visible resident task before occupation guesses and never repositions anyone', () => {
    const m = { serial: 5, x: 1, y: 0, z: 0 };
    const resident = { serial: 5, task: 'read' };
    const world = {
      player: { serial: 1 },
      mapId: 0,
      mobiles: new Map([[5, { name: 'a smith' }]]),
      nodeUOLiving: { viewer: 1, map: 0, expires: Date.now() + 5000, residents: [resident] },
    };
    expect(townActivity(world, {}, m, 5)).toBe('reading');
    resident.task = 'sleep';
    expect(townActivity(world, {}, m, 5)).toBe('resting');
    expect(townActivity(world, { objects: [{ ...m, name: 'bed' }] }, m, 5)).toBe('sleeping');
    expect(townActivity(world, {}, { ...m, stride: 0.13 }, 5)).toBeUndefined();
    expect(m).toEqual({ serial: 5, x: 1, y: 0, z: 0 });
  });
  it('spends reveal geometry only on close windows with budget to spare', () => {
    const build = (x, budget) => {
      const g = createGeometry(budget);
      const model = {
        ...surface(),
        objects: [
          { x, y: 0, z: 0, name: 'stone window', height: 20, id: 10, flags: FLAG_WALL | FLAG_WINDOW },
        ],
      };
      drawBuildings(g, model);
      const mesh = g.finish();
      expect(mesh.data.every(Number.isFinite)).toBe(true);
      return mesh.data.length;
    };
    expect(build(0, 210000)).toBeGreaterThan(build(0, 30000));
    expect(build(0, 210000)).toBeGreaterThan(build(17, 210000));
  });
});

describe('Ground and load response', () => {
  it('shares all four stair orientations with the mesh and keeps soles flat on a tread', () => {
    for (const [direction, x, z] of [
      [0, 0, -1],
      [1, 1, 0],
      [2, 0, 1],
      [3, -1, 0],
    ]) {
      const tile = { x: 0, y: 0, z: 0, height: 5, name: 'stone stairs', stair: direction, role: 'stair' };
      const step = [stepDirection(tile), tile.y, stepRise(tile)];
      expect(stepHeight(step, x * 0.31, z * 0.31)).toBeCloseTo(5 / 7);
      expect(stepHeight(step, -x * 0.31, -z * 0.31)).toBeCloseTo(5 / 21);
      const model = surface();
      model.objects = [tile, { ...tile, y: 3 }];
      const actor = { x: 0, y: 10 / 21, z: 0 };
      actor.footing = footprint(model, actor);
      expect(footHeight(actor, x * 0.31, z * 0.31, 0)).toBeCloseTo(5 / 21);
      expect(footHeight(actor, -x * 0.31, -z * 0.31, 0)).toBeCloseTo(-5 / 21);
      expect(shoePlane(actor, 0, 0, 0, 0, 1)).toBeUndefined();
    }
  });
  it('finds stairs within a house and rejects unrelated storeys or flat decks', () => {
    const model = surface(),
      actor = { x: 0, z: 0, y: 2 / 7 };
    const tile = { x: 0, z: 0, y: 0, name: 'stone stairs', height: 5 };
    model.houses = [{ x: 0, z: 0, w: 4, d: 4, tiles: [tile] }];
    expect(footprint(model, actor)?.cells?.[4]).toBeDefined();
    expect(footprint(model, { ...actor, y: 2 })).toBeUndefined();
    model.houses = [{ ...model.houses[0], tiles: [{ ...tile, name: 'wooden bridge' }] }];
    expect(footprint(model, actor)).toBeUndefined();
  });
  it('damps loaded hands after a turn, keeps stopping impact bounded and responds to armour', () => {
    const gear = { 2: { name: 'shield' }, 13: { name: 'plate chest' }, 19: { name: 'chain arms' } };
    const m = { serial: 42, detailTier: 2, gear };
    const state = {};
    secondaryMotion({ ...m }, state, 0, 16);
    const turning = { ...m, turn: 0.89 };
    secondaryMotion(turning, state, 20, 20);
    expect(Math.abs(turning.gripLag)).toBeGreaterThan(0);
    const light = { flinch: 1 },
      heavy = { flinch: 1, gear };
    weightTransfer(light, {}, 33);
    weightTransfer(heavy, {}, 33);
    expect(heavy.brace).toBeGreaterThan(light.brace);
    expect(heavy.brace).toBeLessThan(0.08);
    let resting;
    for (let i = 1; i <= 40; i++) {
      resting = { ...m };
      secondaryMotion(resting, state, i * 30 + 20, 30);
    }
    expect(resting.gripLag).toBeUndefined();
  });
  it('deflects clothing in the same world direction when a wearer faces the other way', () => {
    const swing = (dir) => {
      const actor = { serial: 42, detailTier: 2, dir, gear: { 20: { name: 'cloak' } } };
      secondaryMotion(actor, {}, 100, 33, { windX: 1, windY: 0 });
      return actor.drape;
    };
    expect(swing(0)).toBeLessThan(0);
    expect(swing(4)).toBeGreaterThan(0);
  });
  it('keeps rider and saddle within a small offset at contact and through braking', () => {
    const state = {};
    for (const lift of [0.09, 0.074, 0, -0.08, -0.095, 0, 0]) {
      const actor = { mounted: true, lift, brace: lift === 0 ? 0.045 : 0 };
      followSaddle(actor, state, 21);
      expect(Math.abs(actor.seatBob - saddleRise(actor))).toBeLessThan(0.02);
    }
  });
});
