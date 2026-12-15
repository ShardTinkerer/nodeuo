import { describe, it, expect } from 'vitest';
import { buildDiorama, sampleNeighbourhood } from '../src/renderer/diorama-model.js';

function snapshot() {
  const player = { serial: 1, x: 80, y: 80, z: 10, body: 0x190 };
  const world = {
    player,
    mobiles: new Map([
      [1, player],
      [2, { ...player, serial: 2 }],
    ]),
    mapId: 1,
    items: new Map(),
  };
  const assets = {
    landAt: (x, y) => ({ id: 3, z: x === 79 && y === 80 ? 17 : 10 }),
    tiledata: {
      land: { 3: { name: 'grass' } },
      statics: { 0xb20: { name: 'lamp post' }, 0x500: { name: 'flagstones' }, 0x204: { name: 'wall' } },
    },
    staticsAt: (x, y) => (x === 10 && y === 10 ? [{ id: 0xb20, x: 3, y: 4, z: 10 }] : []),
    multiTiles: () => [
      { id: 0x204, x: -2, y: -2, z: 0 },
      { id: 0x204, x: 2, y: 2, z: 20 },
    ],
  };
  world.items.set(3, { x: 80, y: 81, z: 10, itemId: 0x500, serial: 3, map: 1 });
  world.items.set(4, { x: 82, y: 83, z: 10, itemId: 0x500, serial: 4, parent: 1 });
  world.items.set(5, { x: 80, y: 80, z: 10, itemId: 0x500, serial: 5, map: 0 });
  world.items.set(6, { x: 74, y: 74, z: 10, multiId: 100, serial: 6, map: 1 });
  world.items.set(7, { x: 15, y: 25, z: 10, itemId: 0x500, serial: 7 });
  return sampleNeighbourhood({}, world, assets, 8);
}
describe('Local 3D neighbourhood', () => {
  it('uses cached corner heights, nearby static art and multi footprints, omitting other facets, bags and hidden people', () => {
    const model = snapshot();
    expect(model.ground).toHaveLength(18 * 18);
    expect(model.ground.find((t) => t.x === -1 && t.z === 0).y).toBe(1);
    // Interactive items precede static decorations when a region hits its cap.
    expect(model.objects.map((t) => t.id)).toEqual([0x500, 0xb20]);
    expect(model.houses).toMatchObject([{ w: 5, d: 5, x: -6, z: -6 }]);
    expect(model.people).toHaveLength(1);
  });
  it('builds a bounded, deterministic stream of triangles without touching source data', () => {
    const model = snapshot(),
      before = JSON.stringify(model);
    const a = buildDiorama(model),
      second = buildDiorama(model).data;
    expect(a.data.length).toBe(a.count * 27);
    expect(a.data.every(Number.isFinite)).toBe(true);
    expect(a.count).toBeGreaterThan(600);
    expect(a.lights).toBe(1);
    expect(a.data.every((x, i) => x === second[i])).toBe(true);
    expect(JSON.stringify(model)).toBe(before);
  });
});
