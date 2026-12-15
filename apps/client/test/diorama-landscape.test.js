import { describe, it, expect } from 'vitest';
import { createGeometry } from '../src/renderer/diorama-geometry.js';
import { drawRapids } from '../src/renderer/diorama-rapids.js';
import { groupScenery, visibleGroups } from '../src/renderer/diorama-visibility.js';
import { classify, terrainField, drawTerrain } from '../src/renderer/diorama-ground.js';
import { skyConditions } from '../src/renderer/diorama-climate.js';
import { lightField } from '../src/renderer/diorama-light-field.js';
import { cameraFrame } from '../src/renderer/diorama-gl.js';
import { surveyPlace } from '../src/managers/acoustic-places.js';
import { FLAG_IMPASSABLE } from '../src/shared/tiledata-flags.js';
import { sampleNeighbourhood, buildDiorama } from '../src/renderer/diorama-model.js';

function sample(name, id = 3) {
  const world = { player: { x: 51, y: 77, z: 0 }, items: new Map(), mapId: 1 };
  const assets = {
    tiledata: { land: { [id]: { name } } },
    landAt: () => ({ id, z: 0 }),
    staticsAt: () => [],
  };
  const model = sampleNeighbourhood({}, world, assets, 6, null, { includePeople: false });
  return { model, assets, player: world.player };
}
describe('Trammel land, cover, acoustics and precipitation', () => {
  it('joins a stacked spray column to the water surface on each side', () => {
    const g = createGeometry();
    const objects = [
      [-1, 3],
      [0, 2],
      [0, 1],
      [1, 0],
    ].map(([x, y]) => ({ name: x ? 'water' : 'waterfall', x, y, z: 0 }));
    const consumed = new Set();
    drawRapids(g, { objects, ox: 0, oz: 0 }, consumed);
    expect(consumed.size).toBe(2);
    const { animated, data } = g.finish();
    expect(animated).toBe(true);
    expect(data.every(Number.isFinite)).toBe(true);
    let vertices = 0;
    for (let i = 0; i < data.length; i += 9)
      if (data[i + 8] === 28) {
        expect(data[i + 1]).toBeCloseTo(data[i] < 0 ? 3.012 : 0.012);
        vertices++;
      }
    expect(vertices).toBe(6);
  });
  it('distinguishes natural cliffs, roads, wood, shores and marshes without a private pack', () => {
    const result = ['rock', 'stone', 'wooden floor', 'sand', 'swamp', 'water', 'grass', 'dirt', 'cave'].map(
      (name) => classify({ name, known: true })[1],
    );
    expect(result).toEqual([21, 11, 3, 22, 23, 2, 12, 14, 21]);
  });
  it('cuts a passage through a marked mountain edge, leaving unmarked slopes intact', () => {
    const { model } = sample('rock', 556);
    for (const t of model.ground) {
      if (t.x <= 0) t.y = 3;
      if (t.x === 0 && Math.abs(t.z) < 2) {
        t.id = 0x1db;
        t.name = 'noname';
      }
    }
    const g = createGeometry();
    drawTerrain(g, model);
    const { data } = g.finish();
    expect(data.every(Number.isFinite)).toBe(true);
    let bore = 0;
    for (let i = 0; i < data.length; i += 9)
      if (data[i] < -3 && data[i + 1] === 0 && Math.abs(data[i + 2]) <= 1.5) bore++;
    expect(bore).toBeGreaterThan(0);
  });
  it('detects an underground scene and produces a roof for the immersive view, also on plain UO', () => {
    const { model, assets, player } = sample('cave', 581);
    expect(model.underground).toBe(true);
    expect(surveyPlace(player, assets, null, false, null)).toBe('dungeon');
    const m = buildDiorama(model);
    expect(m.data.some((v, i) => i % 9 === 8 && v === 24)).toBe(true);
    expect(m.data.every(Number.isFinite)).toBe(true);
    expect(m.data.some((v, i) => i % 9 === 8 && v === 12)).toBe(false);
  });
  it('preserves water depth, decking and roof masks independently of iteration order', () => {
    const { model } = sample('NoName', 100);
    model.objects = ['water', 'wooden plank', 'slate roof'].map((name) => ({ x: 0, z: 0, y: 1.43, name }));
    const k = (32 * 64 + 32) * 4;
    const field = terrainField(model);
    expect([...field.slice(k, k + 4)]).toEqual([2, 204, 255, 255]);
    model.objects.reverse();
    expect(terrainField(model)).toEqual(field);
  });
  it('shades the far side of a closed wall but leaves an open door unobstructed', () => {
    const wall = { id: 0x241, name: 'dungeon wall', x: 0, z: 1, y: 0, height: 20, flags: FLAG_IMPASSABLE };
    const scene = { houses: [], objects: [wall] },
      lamps = [{ x: 0, y: 1.3, z: 0 }];
    const slice = lightField(scene, lamps);
    expect(slice[24 + 26 * 48]).toBe(255);
    expect(slice[24 + 35 * 48]).toBe(0);
    wall.doorOpen = true;
    expect(lightField(scene, lamps)[24 + 35 * 48]).toBe(255);
    expect(lightField(scene, [])).toBeNull();
  });
  it('follows changes to shard weather and light while keeping the underground sky sheltered', () => {
    const world = { skyClock: { hour: 19, period: 0, at: 0 }, localWeather: { kind: 1, particles: 64 } };
    expect(skyConditions(world, 0, false)).toMatchObject({ rain: 1, storm: 1, sunset: 1 });
    expect(skyConditions(world, 0, true)).toMatchObject({ rain: 0, snow: 0, storm: 0, sunset: 0 });
    expect(skyConditions(world, 1, false)).toMatchObject({ rain: 1, storm: 1, sunset: 0 });
    expect(world.localWeather).toEqual({ kind: 1, particles: 64 });
    world.localWeather = { kind: 2, particles: 55 };
    expect(skyConditions(world, 0, false)).toMatchObject({ rain: 0, snow: 1, storm: 0 });
    world.localWeather = null;
    expect(skyConditions(world, 0, false)).toMatchObject({ rain: 0, snow: 0, haze: 0 });
  });
});
describe('static draw groups', () => {
  it('keeps every triangle, culls behind the camera and keeps long geometry straddling a plane', () => {
    const g = createGeometry();
    for (let i = 0; i < 180; i++) for (const z of [-17, 16, -7]) g.box(0, 0, z, 1, 1, 1, 0x444444);
    g.face([32, 1, -7], [32, 0, -7], [0, 1, -7], 0xff0000);
    const mesh = groupScenery(g.finish());
    expect(mesh.groups.reduce((n, x) => n + x.count, 0)).toEqual(mesh.count * 3);
    const view = cameraFrame(
      { first: true, eye: { x: 0, y: 1, z: 0 }, yaw: 0, pitch: 0, zoom: 1 },
      1440,
      940,
    );
    const list = visibleGroups(mesh.groups, view);
    expect(list.every((g) => g.center[2] < 0)).toBe(true);
    expect(list.some((g) => g.hi[0] === 32)).toBe(true);
    expect(list.every((g, i) => !i || g.depth >= list[i - 1].depth)).toBe(true);
  });
});
