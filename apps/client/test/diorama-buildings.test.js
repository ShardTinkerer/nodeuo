import { describe, it, expect } from 'vitest';
import { buildingHints, sampleBuilding, drawBuildings } from '../src/renderer/diorama-buildings.js';
import { createGeometry } from '../src/renderer/diorama-geometry.js';
import { FLAG_DOOR, FLAG_SURFACE, FLAG_WINDOW, FLAG_ROOF, FLAG_WALL } from '../src/shared/tiledata-flags.js';

// Hand-built fixtures, runnable without extracted graphics or map files.
const origin = { ox: 500, oz: 1000, height: 7 };
const foundation = { x: 503, y: 998, z: 14, multiId: 100, serial: 808 };
const pieces = [
  { id: 0x203, x: 0, y: -1, z: 7 },
  { id: 0x204, x: -2, y: 0, z: 7 },
  { id: 0x208, x: -2, y: 1, z: 7 },
  { id: 0x204, x: 2, y: 1, z: 7 },
  { id: 0x6a5, x: 0, y: 2, z: 7, visible: false },
  { id: 0x4ac, x: 0, y: 0, z: 7 },
  { id: 0x4ac, x: 1, y: 0, z: 27 },
  { id: 0x751, x: 0, y: 3, z: 2 },
  { id: 0x5b4, x: 0, y: 0, z: 27 },
  { id: 0x5b3, x: 1, y: 0, z: 30 },
  { id: 0x5b5, x: 2, y: 0, z: 27 },
];
const assets = {
  tiledata: {
    statics: {
      0x203: { name: 'plaster wall', height: 19, flags: FLAG_WALL },
      0x204: { name: 'plaster wall', height: 19, flags: FLAG_WALL },
      0x208: { name: 'window', height: 19, flags: FLAG_WALL | FLAG_WINDOW },
      0x6a5: { name: 'wooden door', height: 20, flags: FLAG_DOOR },
      0x6a6: { name: 'wooden door', height: 20, flags: FLAG_DOOR },
      0x4ac: { name: 'wooden boards', height: 0, flags: FLAG_SURFACE },
      0x751: { name: 'stone stairs', height: 5, flags: FLAG_SURFACE },
      0x5b3: { name: 'tile roof', height: 3, flags: FLAG_ROOF },
      0x5b4: { name: 'tile roof', height: 3, flags: FLAG_ROOF },
      0x5b5: { name: 'tile roof', height: 3, flags: FLAG_ROOF },
      0x3eac: { name: 'deck', height: 3 },
    },
  },
  multiTiles: () => pieces,
  doorPiece: (id) => (id === 0x6a5 ? { pieceIdx: 2 } : null),
  suppInfo: (id) => ({ symbol: id === 0x203 ? '\\' : './' }),
};
function mesh(houses = [], objects = []) {
  const g = createGeometry();
  const boxes = [];
  const box = g.box;
  g.box = (...args) => {
    boxes.push(args);
    box(...args);
  };
  const handled = drawBuildings(g, { ground: [], houses, objects });
  const { data } = g.finish();
  return { boxes, handled, data };
}
function live(id, x, z, serial) {
  return {
    id,
    x,
    z,
    y: 2,
    name: 'wooden door',
    flags: FLAG_DOOR,
    height: 20,
    serial,
    ...buildingHints(id, assets),
  };
}

describe('UO building reconstruction', () => {
  it('recognises unnamed straight stairs without the house catalogue', () => {
    const raw = [];
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < i; j++) raw.push({ x: i, y: 0, z: j * 5, id: 91 });
      if (i < 3) raw.push({ x: i, y: 0, z: i * 5, id: 92 });
    }
    const h = sampleBuilding(
      foundation,
      { multiTiles: () => raw, tiledata: { statics: { 91: { height: 10 }, 92: { height: 5 } } } },
      origin,
    );
    expect(h.tiles.filter((t) => t.stair === 1)).toHaveLength(3);
    const { boxes } = mesh([h]);
    expect(boxes.filter((b) => b[3] === 1)).toHaveLength(6);
    expect(boxes.filter((b) => b[3] === 0.34)).toHaveLength(9);
  });
  it('joins complete cottage pitches along a single ridge even with a missing far tile', () => {
    const tiles = [];
    for (let x = -2; x <= 4; x++)
      for (let z = -2; z <= 4; z++) {
        if (x === 4 && z === 4) continue;
        tiles.push({
          id: 0x5b3,
          x,
          z,
          y: (36 - Math.abs(x - 1) * 3) / 7,
          name: 'tile roof',
          flags: FLAG_ROOF,
          height: 3,
        });
      }
    const house = { id: 100, w: 7, d: 7, x: 0, z: 0, tiles };
    const { boxes, data } = mesh([house]);
    const planes = [];
    for (let i = 0; i < data.length; i += 9) if (data[i + 8] === 6) planes.push(data.slice(i, i + 3));
    expect(planes).toHaveLength(12);
    expect(planes.some((p) => p[0] > 4 && p[2] > 4)).toBe(true);
    expect(boxes.filter((b) => b[0] === 0.5 && b[5] > 7)).toHaveLength(1);
    expect(house.tiles).toHaveLength(48);
  });
  it('uses the designed storeys and two-sided roof without filling the walkable interior', () => {
    const h = sampleBuilding(foundation, assets, origin);
    expect(h).toMatchObject({ w: 5, d: 3, x: 3, z: -2, y: 1 });
    expect(h.tiles.some((t) => t.id === 0x6a5)).toBe(false);
    expect(h.openings).toEqual([expect.objectContaining({ x: 3, z: 0, frameOnly: true })]);
    const { boxes, data } = mesh([structuredClone(h)]);
    expect(boxes.some((b) => b[6] === 0x476965)).toBe(false);
    expect(mesh([h], [live(0x6a5, 3, 0, 42)]).boxes.filter((b) => b[6] === 0x476965)).toHaveLength(1);
    expect(data.every(Number.isFinite)).toBe(true);
    const ys = new Set(),
      surface = new Set();
    for (let i = 0; i < data.length; i += 9) {
      if (data[i + 8] === 6) ys.add(data[i + 1]);
      if (data[i + 8] === 3) surface.add(data[i + 1]);
    }
    expect(ys.size).toBeGreaterThan(2);
    expect(surface.has(2)).toBe(true);
    expect(surface.has(Math.fround(1 + 27 / 7))).toBe(true);
    expect(boxes.some(([x, , z, w, , d]) => x === 3 && z === -2.5 && w === 1 && d === 0.2)).toBe(true);
    expect(boxes.some(([x, , z, w, , d]) => x === 1.5 && z === -2 && w === 0.2 && d === 1)).toBe(true);
    expect(boxes.some((b) => b[8] === 9)).toBe(true);
    expect(boxes.some((b) => b[3] > 2 && b[5] > 2)).toBe(false);
    expect(boxes.filter((b) => b[2] > 0.5 && b[5] === 0.34)).toHaveLength(3);
  });
  it('merges current custom house tiles and ignores stale preview after editor exit', () => {
    const custom = {
      tiles: [
        { graphic: 0x203, x: -1, y: 0, z: 27 },
        { graphic: 0x4ac, x: 0, y: 0, z: 7 },
      ],
    };
    const h = sampleBuilding(foundation, assets, origin, custom);
    expect(h.tiles).toHaveLength(pieces.length);
    expect(h.tiles.at(-1)).toMatchObject({ id: 0x203, x: 2, z: -2 });
    for (const flag of ['editing', 'editingPayload']) {
      expect(sampleBuilding(foundation, assets, origin, { ...custom, [flag]: true }).tiles).toHaveLength(
        pieces.length - 1,
      );
    }
  });
  it('uses the hinge offset and replaces the baked leaf at the original threshold', () => {
    const closed = live(0x6a5, 0, 0),
      open = live(0x6a6, -1, 1, 71);
    const door = (result) => result.boxes.filter((b) => b[6] === 0x476965);
    expect(door(mesh([], [closed]))[0]).toMatchObject({ 0: 0, 2: 0.5, 3: 0.83, 5: 0.09 });
    const moved = mesh([], [closed, open]);
    expect(moved.handled.size).toBe(2);
    expect(door(moved)).toHaveLength(1);
    expect(door(moved)[0]).toMatchObject({ 0: -0.405, 3: 0.09, 5: 0.83 });
  });
  it('leaves a ground path and raised table for the prop renderer', () => {
    const flags = FLAG_SURFACE;
    const path = { x: 0, z: 0, y: 0, id: 0x519, flags, name: 'pavers', height: 0 };
    const table = { x: 0, z: 0, y: 2, id: 0xb34, flags, name: 'table', height: 6 };
    const upper = { ...path, y: 3 };
    const props = ['signpost', 'lamp post', 'wall banner', 'moongate', 'fence'].map((name) => ({
      ...table,
      name,
      flags: FLAG_WALL,
    }));
    expect([...mesh([], [path, table, upper, ...props]).handled]).toEqual([upper]);
  });
  it('keeps ship hulls and masts aligned to the multi extent', () => {
    for (const [id, vertical] of [
      [0, true],
      [1, false],
    ]) {
      const boat = sampleBuilding(
        { ...foundation, multiId: id },
        {
          ...assets,
          multiTiles: () =>
            [-2, -1, 0, 1, 2].map((i) => ({ x: vertical ? 0 : i, y: vertical ? i : 0, z: 0, id: 0x3eac })),
        },
        origin,
      );
      const { boxes, data } = mesh([boat]);
      expect(boxes.some((b) => (vertical ? b[3] > 1 : b[5] > 1))).toBe(true);
      expect(data.every(Number.isFinite)).toBe(true);
    }
  });
});
