// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { assets } from '../src/assets/asset-manager.js';
import { bus } from '../src/core/event-bus.js';
import { world } from '../src/world/world.js';
import { boatMovingManager } from '../src/managers/boat-moving-manager.js';
import { doorStream } from '../src/renderer/diorama-doors.js';
import { STRIDE } from '../src/renderer/diorama-geometry.js';
import { sampleBuilding } from '../src/renderer/diorama-buildings.js';
import {
  buildDiorama,
  sampleNeighbourhood,
  samplePeople,
  sameScenery,
} from '../src/renderer/diorama-model.js';
import { createEyeWalk, mobilePosition } from '../src/renderer/diorama-walk.js';
import { indexModels, workerModels } from '../src/renderer/diorama-overrides.js';

const tiles = {
  tiledata: { land: { 3: { name: 'water' } }, statics: { 0x3eac: { name: 'deck', height: 3 } } },
  landAt: () => ({ id: 3, z: 0 }),
  staticsAt: () => [],
  multiTiles: (id) =>
    [-2, -1, 0, 1, 2, 3].map((i) => ({
      id: 0x3eac,
      x: id % 2 ? i : 0,
      y: id % 2 ? 0 : i,
      z: 0,
    })),
};
boatMovingManager.install();
function setup() {
  world.reset();
  vi.spyOn(assets, 'multiTiles').mockImplementation(tiles.multiTiles);
  const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
  const pos = { x: 80, y: 80, z: 0, map: 1 };
  const hull = Object.assign(world.ensureItem(0x40000010), pos, { multiId: 0, itemId: 0x4000 });
  const player = Object.assign(world.ensureMobile(12), pos, { z: 3, body: 400, isPlayer: true });
  world.player = player;
  const scene = { map: 1, ox: 80, oz: 80, height: 0, half: 6, objects: [] };
  const layer = doorStream(tiles);
  const rebase = () => {
    scene.houses = [sampleBuilding(hull, tiles, scene)];
    layer.setScene(scene);
  };
  rebase();
  const advance = (dx = 1, dy = 0, dz = 0) => {
    const from = { fromX: hull.x, fromY: hull.y, fromZ: hull.z };
    // Mirror 0xF6. Explicit passenger coordinates change before dispatch.
    for (const entity of [player, hull]) {
      entity.x += dx;
      entity.y += dy;
      entity.z += dz;
    }
    bus.emit('boat:moving', {
      ...from,
      serial: hull.serial,
      x: hull.x,
      y: hull.y,
      z: hull.z,
      speed: 3,
      facing: 0,
      passengers: [{ serial: player.serial, logicalMoved: true }],
    });
  };
  return { layer, scene, hull, player, advance, clock, rebase };
}
afterEach(() => {
  bus.emit('net:session-reset');
  world.reset();
  vi.restoreAllMocks();
});

describe('Moving 3D boats', () => {
  it('moves hull, passenger, third-person body and eyes together without introducing walking bob', () => {
    const { layer, scene, hull, player, advance, rebase } = setup();
    const walk = createEyeWalk({}, world);
    try {
      const start = layer.frame(world, 990).data.slice();
      expect(layer.frame(world, 991)).toBeUndefined();
      advance(1, -1, 1);
      // The first interpolated pose still looks stationary, but the
      // interaction target already belongs to the destination tile.
      expect(layer.frame(world, 1000).ends[0].object).toMatchObject({ x: 1, z: -1 });
      const mid = layer.frame(world, 1100);
      expect(mid.boatsChanged).toBe(true);
      expect(mid.ends[0].object).toMatchObject({ serial: hull.serial, x: 1, z: -1 });
      for (let k = 0; k < mid.data.length; k += STRIDE * 65) {
        expect(mid.data[k] - start[k]).toBeCloseTo(0.5);
        expect(mid.data[k + 1] - start[k + 1]).toBeCloseTo(0.5 / 7);
        expect(mid.data[k + 2] - start[k + 2]).toBeCloseTo(-0.5);
      }
      expect(walk.tick(1100, 0, scene)).toMatchObject({ x: 0.5, y: 2.1, z: -0.5, moving: false });
      expect(samplePeople({}, world, tiles, scene, 1100)[0]).toMatchObject({
        x: 0.5,
        y: 0.5,
        z: -0.5,
        stride: 0,
      });
      expect(player.x).toBe(81);
      scene.ox++;
      rebase();
      expect(layer.frame(world, 1100).data[0] - start[0]).toBeCloseTo(-0.5);
      expect(walk.tick(1100, 0, scene).x).toBe(-0.5);
      bus.emit('frame:tick', 1201);
      expect(layer.frame(world, 1201).data[0] - start[0]).toBeCloseTo(0);
      expect(layer.frame(world, 1210)).toBeUndefined();
      expect(mobilePosition(player, 1210)).toEqual({ x: 81, y: 79, z: 4, moving: false });
    } finally {
      walk.dispose();
    }
  });
  it('continues from the current visual position if a packet arrives early, then clears on reset', () => {
    const { player, advance, clock } = setup();
    advance();
    expect(mobilePosition(player, 1100).x).toBe(80.5);
    clock.mockReturnValue(1100);
    advance();
    expect(mobilePosition(player, 1100).x).toBe(80.5);
    expect(mobilePosition(player, 1200).x).toBe(81.25);
    bus.emit('net:session-reset');
    expect(mobilePosition(player, 1200).x).toBe(82);
  });
  it('moves footprint riders forward from their source, preserving independent walking offsets', () => {
    const { advance } = setup();
    const rider = Object.assign(world.ensureMobile(44), { x: 80, y: 81, z: 3, map: 1 });
    world.reindexMobile(rider, 0, 0, 1);
    advance();
    expect(mobilePosition(rider, 1100).x).toBe(80.5);
    expect(rider.x).toBe(80);
    rider.beginMoveStep(0, 1, 0, 200, 1000);
    expect(mobilePosition(rider, 1100)).toMatchObject({ x: 80.5, y: 80.5, moving: true });
    bus.emit('frame:tick', 1202);
    expect(mobilePosition(rider, 1202).x).toBe(81);
  });
  it('turns the actual multi, keeps replacements dynamic and clears removed or off-facet ships', () => {
    const { layer, scene, hull, rebase } = setup();
    const extent = (data) => {
      const x = [],
        z = [];
      for (let i = 0; i < data.length; i += STRIDE) {
        x.push(data[i]);
        z.push(data[i + 2]);
      }
      return Math.max(...x) - Math.min(...x) - Math.max(...z) + Math.min(...z);
    };
    expect(extent(layer.frame(world, 10).data)).toBeLessThan(0);
    hull.multiId = 1;
    expect(extent(layer.frame(world, 20).data)).toBeGreaterThan(0);
    scene.overrides = indexModels({
      schema: 1,
      entries: [
        {
          kind: 'multi',
          id: 1,
          shape: 'shrine',
          material: 'iron',
          color: '#ffffff',
          yaw: 0,
          lift: 0,
          scale: 1,
        },
      ],
    });
    rebase();
    const replacement = layer.frame(world, 30);
    expect(extent(replacement.data)).toBeCloseTo(0);
    hull.map = 2;
    expect(layer.frame(world, 40).count).toBe(0);
    hull.map = 1;
    expect(layer.frame(world, 50).count).toBe(replacement.count);
    world.items.delete(hull.serial);
    expect(layer.frame(world, 60).count).toBe(0);
  });
  it('omits live ships from static terrain and ignores deck translations in the streaming signature', () => {
    const { hull, player } = setup();
    const local = { player, mapId: 1, items: new Map([[hull.serial, hull]]) };
    const capture = [];
    const model = sampleNeighbourhood({}, local, tiles, 6, null, { includePeople: false, capture });
    expect(model.houses).toHaveLength(1);
    expect(workerModels(model).houses).toHaveLength(0);
    const live = buildDiorama(model, false);
    const empty = buildDiorama({ ...model, houses: [] }, false);
    expect(live.data).toEqual(empty.data);
    expect(buildDiorama(model, true).count).toBeGreaterThan(live.count);
    hull.x++;
    expect(sameScenery(local, model, capture)).toBe(true);
    hull.multiId++;
    expect(sameScenery(local, model, capture)).toBe(false);
  });
});
