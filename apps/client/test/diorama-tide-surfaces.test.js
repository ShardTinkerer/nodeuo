import { describe, it, expect } from 'vitest';
import { beginBoatMotion, endBoatMotion } from '../src/managers/boat-motion.js';
import { ghostWaters, movingKeels, waterParticles } from '../src/renderer/diorama-harbour.js';
import { createFleet } from '../src/renderer/diorama-boats.js';
import { createGeometry } from '../src/renderer/diorama-geometry.js';
import { drawFigures, sampleFigure } from '../src/renderer/diorama-figures.js';
import { drawFloors } from '../src/renderer/diorama-floors.js';
import { signs } from '../src/renderer/diorama-interiors.js';
import { contactField } from '../src/renderer/diorama-ground.js';
import { lightField } from '../src/renderer/diorama-light-field.js';
import { sceneLamps } from '../src/renderer/diorama-mesh.js';
import { airField, atmosphereKinds as K } from '../src/renderer/diorama-air-field.js';
import { deviceBudget, weatherBudget, trackedBytes } from '../src/renderer/diorama-residency.js';
import { halfSheet } from '../src/renderer/diorama-materials.js';
import { canopyTier } from '../src/renderer/diorama-life.js';
import { adaptEyes } from '../src/renderer/diorama-optics.js';
import { rainLeak, soundField } from '../src/renderer/diorama-soundscape.js';
import { footprint, supportHeight } from '../src/renderer/diorama-footing.js';
import { secondaryMotion } from '../src/renderer/diorama-performance.js';
import { FLAG_LIGHT_SRC } from '../src/shared/tiledata-flags.js';
import { groupScenery } from '../src/renderer/diorama-visibility.js';
const origin = { x: 0, y: 0, z: 0 };
const sea = () => {
  const tiles = Array.from({ length: 11 }, (_, i) => ({ x: 1, y: 0, z: i - 5, name: 'deck', height: 3 }));
  const h = { ...origin, id: 4, w: 5, d: 11, tiles, boat: true, serial: 278 };
  const model = { ox: 20, oz: 30, height: -5, half: 4, ground: [], objects: [], houses: [h], map: 0 };
  const hull = { serial: h.serial, multiId: 4, itemId: 0x4004, map: 0, x: 20, y: 30, z: -5 };
  const world = { items: new Map([[h.serial, hull]]), maritime: { ghostShip: { ...hull, intensity: 1 } } };
  return { model, hull, world };
};
const channel = (data, i) => data.filter((_, k) => k % 9 === i);
const terrain = () => new Uint8Array(64 * 64 * 4);
const zero = 4 * (32 * 64 + 32);

describe('The Meridian and UO vessels', () => {
  it('binds spectral canvas to the matching hull only and lets the encounter expire in place', () => {
    const { model, world } = sea();
    const fleet = createFleet(model);
    function draw() {
      expect(fleet.update(world, 100)).toBe(true);
      const g = createGeometry(8200),
        ends = [];
      fleet.draw(g, ends);
      expect(ends[0].object).toMatchObject({ serial: 278, ...origin });
      const { data, limited } = g.finish();
      expect(limited).toBe(false);
      expect(data.every(Number.isFinite)).toBe(true);
      return channel(data, 8);
    }
    expect(draw()).toContain(47);
    expect(fleet.update(world, 101)).toBe(false);
    world.maritime.ghostShip.serial++;
    const standard = draw();
    expect(standard).toContain(46);
    expect(standard).not.toContain(47);
    delete world.maritime;
    expect(fleet.update(world, 102)).toBe(false);
  });
  it('rebases event water and rejects another facet, a cavern or stale distant data', () => {
    const { world, model } = sea();
    expect(ghostWaters(world, { ...model, ox: 14, oz: 31, height: 2 })).toEqual([6, -1, -1, 1]);
    for (const opt of [{ map: 3 }, { underground: true }, { ox: -43 }])
      expect(ghostWaters(world, { ...model, ...opt })).toBeUndefined();
    expect(ghostWaters({}, model)).toBeUndefined();
    world.items.get(278).hidden = true;
    expect(ghostWaters(world, model)).toBeUndefined();
    world.items.delete(278);
    expect(ghostWaters(world, model)).toBeUndefined();
  });
  it('coordinates the glow and wake with a live UO step and never moves the logical multi', () => {
    const { world, model, hull } = sea();
    const step = {
      hull,
      startedAt: 400,
      durationMs: 200,
      fromX: 19,
      fromY: 30,
      fromZ: -5,
      toX: 20,
      toY: 30,
      toZ: -5,
      riders: [],
    };
    expect(movingKeels(model, world, 490)).toBeUndefined();
    beginBoatMotion(step);
    try {
      expect(ghostWaters(world, model, 500)[0]).toBeCloseTo(-0.5);
      const wakes = movingKeels(model, world, 500);
      expect(wakes).toHaveLength(1);
      expect(wakes[0][0]).toBeLessThan(-0.5);
      expect(wakes[0][4]).toEqual(0);
      expect(hull.x).toEqual(20);
      expect(movingKeels(model, world, 601)).toBeUndefined();
    } finally {
      endBoatMotion(step);
    }
  });
  it('clips spray and spectral mist to open water and the provided instance buffer', () => {
    const field = terrain(),
      out = new Float32Array(40);
    const view = { ghostShip: [0, 0, 0, 1], keels: [[0, 0, 0, 1, 128]] };
    expect(waterParticles(view, field, out, 0, 24)).toBe(0);
    for (let i = 0; i < field.length; i += 4) field[i] = 2;
    expect(waterParticles({ ...view, still: true }, field, out, 0, 24)).toBe(0);
    expect(waterParticles(view, field, out, 0, 24)).toBe(10);
    expect(out[3] & 63).toBe(31);
    expect(out[39] & 63).toBe(32);
    for (let i = 3; i < field.length; i += 4) field[i] = 255;
    expect(waterParticles(view, field, out, 0, 24)).toBe(0);
  });
  it('keeps the hood and collar local to dressed, non-player crew on the event deck', () => {
    const { model, world } = sea();
    const npc = {
      x: 21,
      y: 28,
      z: -2,
      body: 401,
      serial: 309,
      equipment: new Map([[22, { itemId: 0x1f03, hue: 0x47e }]]),
    };
    const sample = (m) => sampleFigure(m, world, {}, model, null, 100);
    const officer = sample(npc);
    expect(officer.mariner).toBe(true);
    expect(officer.gear[22].hue).toBe(0x47e);
    expect(sample({ ...npc, x: 29 }).mariner).toBeUndefined();
    expect(sample({ ...npc, equipment: new Map() }).mariner).toBeUndefined();
    world.player = npc;
    expect(sample(npc).mariner).toBeUndefined();
    const g = createGeometry(32000);
    drawFigures(g, [officer]);
    expect(g.count).toBeGreaterThan(100);
    expect(g.finish().data.every(Number.isFinite)).toBe(true);
  });
  it('marks only low wooden decking over actual water and keeps walk height unchanged', () => {
    const tile = { ...origin, name: 'wooden boards', height: 0, id: 1 };
    function run(name) {
      const g = createGeometry(2200);
      drawFloors(g, [tile], () => [0xc0ad68, 3], new Map([['0,0', -0.43]]), {
        objects: [],
        ground: [{ ...origin, y: -0.43, name }],
        ox: 10,
        oz: 42,
      });
      return g.finish().data;
    }
    const wet = run('water');
    expect(channel(wet, 7)).toContain(6);
    expect(wet[1]).toBe(0);
    expect(channel(run('grass'), 7)).not.toContain(6);
  });
});

describe('Shelter, movement and local effects', () => {
  const fireplace = { ...origin, name: 'fireplace', flags: FLAG_LIGHT_SRC, height: 8 };
  it('reuses light visibility for contact shadows and emits cinders only from a lit hearth', () => {
    const base = { ...sea().model, houses: [] };
    const furniture = { ...origin, x: 2, name: 'chair' };
    function render(flags, wall = []) {
      const model = { ...base, objects: [{ ...fireplace, flags }, furniture, ...wall] };
      const lamps = sceneLamps(model.objects);
      const light = lightField(model, lamps);
      const mask = contactField(model, null, lamps, light);
      const kinds = airField(model)
        .instances.filter((_, i) => i % 4 === 3)
        .map((n) => n & 63);
      return { mask, kinds };
    }
    const off = render(0),
      lit = render(FLAG_LIGHT_SRC);
    expect(lit.kinds).toContain(K.spark);
    expect(lit.kinds).toContain(K.ash);
    expect(off.kinds).not.toContain(K.spark);
    const farSide = 128 * 256 + 145;
    expect(lit.mask[farSide]).toBeGreaterThan(off.mask[farSide]);
    const occluded = render(FLAG_LIGHT_SRC, [
      { ...origin, role: 'door', name: 'door', height: 14, axis: 'z' },
    ]);
    expect(occluded.mask[farSide]).toBe(off.mask[farSide]);
  });
  it('reduces eye gain beside a lit hearth and towards an open threshold', () => {
    const field = terrain();
    const view = { first: true, eye: { ...origin, y: 1.55 }, time: 500, climate: {} };
    const read = (lamps) => adaptEyes({ time: 0, value: 1 }, view, field, false, lamps);
    expect(read([])).toBe(1);
    for (const i of [0, 4, -4, -256, 256]) field[zero + i + 2] = 148;
    const dark = read([]);
    expect(read(sceneLamps([fireplace]))).toBeLessThan(dark);
    field[zero + 4 + 2] = 0;
    expect(read([])).toBeLessThan(dark);
  });
  it('reads the live door for rain leakage and locates creaking rigging on boats', () => {
    const { model, world } = sea();
    model.objects = [{ ...origin, serial: 10, id: 12, name: 'door', role: 'door', height: 14 }];
    const scene = soundField(model, origin);
    expect(scene.nearest.rigging.dist).toBe(0);
    const before = rainLeak(scene.doors, origin, world, model);
    world.items.set(10, { itemId: 13, map: 0 });
    expect(rainLeak(scene.doors, origin, world, model)).toBeGreaterThan(before);
  });
  it('gathers a free cloak in driving rain only outside', () => {
    const terrainMask = terrain();
    const solve = () => {
      const actor = { ...origin, serial: 7, detailTier: 2, gear: { 20: {} } };
      secondaryMotion(actor, {}, 240, 0.08, { rain: 1, windX: 1, windY: 0 }, terrainMask);
      return actor;
    };
    const wet = solve();
    expect(wet.gather).toBeGreaterThan(0);
    terrainMask[zero + 2] = 150;
    const dry = solve();
    expect(dry.gather).toBeUndefined();
    expect(Math.abs(dry.drape)).toBeLessThan(Math.abs(wet.drape));
  });
  it('lifts a swinging toe ahead of a stair but never displaces a planted foot', () => {
    const model = {
      ...sea().model,
      houses: [],
      ground: Array.from({ length: 100 }, (_, i) => ({
        known: true,
        x: Math.floor(i / 10) - 4,
        y: 0,
        z: (i % 10) - 4,
      })),
      objects: [{ ...origin, height: 5, name: 'stone stairs', stair: 2, role: 'stair' }],
    };
    const actor = { ...origin, y: 10 / 21 };
    actor.footing = footprint(model, actor);
    const toe = (lift) => supportHeight(actor, 0, 0.048, 0, 0, lift);
    expect(toe(0)).toBeCloseTo(0);
    expect(toe(0.1)).toBeGreaterThan(toe(0.05));
    expect(toe(0.1)).toBeLessThan(5 / 21);
  });
  it('animates suspended signboards while leaving their posts rigid', () => {
    const g = createGeometry(1800);
    signs(g, [{ ...origin, name: 'inn sign', id: 0xb95 }]);
    const tag = channel(g.finish().data, 7);
    expect(tag).toContain(1);
    expect(tag.some((x) => x >= 30 && x < 34)).toBe(true);
  });
});

describe('Bounded resources', () => {
  it('partitions dense floors independently and pads only the moving canopy', () => {
    const g = createGeometry(12100);
    for (let i = 0; i < 12000; i++) g.face([2, 0, 2], [2, 0, 2.2], [2.2, 0, 2], 0x552c1d, 1, 3);
    g.face([2, 4, 2], [2, 4, 2.2], [2.2, 4.1, 2], 0x75802a, 1, 45);
    const { groups } = groupScenery(g.finish());
    expect(groups).toHaveLength(2);
    const [floor, crown] = groups;
    expect(floor.displacement).toBeLessThan(0.02);
    expect(crown.extent[0]).toBeGreaterThan(0.5);
    expect(crown.extent[2]).toBeGreaterThan(0.5);
  });
  it('reduces persistent allocations independently from the manual effect preset', () => {
    const low = deviceBudget(2, 8192),
      mid = deviceBudget(4, 8192),
      high = deviceBudget(undefined, 16384);
    expect(deviceBudget(8, 2048)).toEqual(low);
    expect(trackedBytes(low)).toBeLessThan(trackedBytes(mid));
    expect(trackedBytes(mid)).toBeLessThan(trackedBytes(high));
    expect(weatherBudget({ ...low, quality: 'auto' }, 1)).toBe(0.65);
    expect(weatherBudget({ ...low, quality: 'high', pressure: true }, 1)).toBe(1);
    expect(weatherBudget({ ...high, quality: 'auto', pressure: true }, 1)).toBeLessThan(0.65);
  });
  it('averages all four material channels including the bias channel', () => {
    const input = Uint8Array.from({ length: 16 }, (_, i) => i);
    expect([...halfSheet(input, 2)]).toEqual([6, 7, 8, 9]);
  });
  it('eases folding foliage by both projected distance and remaining worker budget', () => {
    const ample = { count: 0, remaining: 10000 };
    expect([0, 10, 14].map((x) => canopyTier(ample, x, 0))).toEqual([2, 1, 0]);
    expect(canopyTier({ count: 9200, remaining: 800 }, 0, 0)).toBe(0);
  });
});
