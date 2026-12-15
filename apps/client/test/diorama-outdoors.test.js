import { describe, it, expect } from 'vitest';
import { drawBuildings } from '../src/renderer/diorama-buildings.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { collectFountain } from '../src/renderer/diorama-fountains.js';

function tile(id, name, x = 0, z = 0, height = 0, y = 0, flags = 0) {
  return { x, y, z, id, name, height, flags };
}
function draw(objects, budget = 210000) {
  const g = createGeometry(budget);
  const model = { map: 1, ox: 1369, oz: 1651, height: 30, houses: [], ground: [], objects };
  const handled = drawBuildings(g, model);
  expect(handled.size).toBe(objects.length);
  const mesh = g.finish();
  expect(mesh.limited).toBe(false);
  expect(mesh.data.every(Number.isFinite)).toBe(true);
  return mesh;
}
function bounds({ data }, k) {
  const v = [];
  for (let i = k; i < data.length; i += STRIDE) v.push(data[i]);
  return [Math.min(...v), Math.max(...v)];
}

describe('outdoor UO structures', () => {
  it('joins real Trammel dock crane art and track curves once per structure and storey', () => {
    const crane = [
      tile(0x49df, 'pulley crane north', 0, 0, 10),
      tile(0x49e0, 'pulley crane north', 0, 1, 10),
      tile(0x49e3, 'pulley crane north', 1, 0, 1),
      tile(0x49e6, 'pulley crane north', 0, -3, 1),
    ];
    expect(draw(crane).count).toBe(draw([crane[0]]).count);
    expect(draw([...crane, { ...crane[0], y: 4 }]).count).toBe(draw(crane).count * 2);
    const curve = [
      tile(0xae48, 'tracks curve 01 nort', 0, 0, 1),
      tile(0xae49, 'tracks curve 02 nort', 1, 0, 1),
      tile(0xae4a, 'tracks curve 03 nort', 1, -1, 1),
    ];
    expect(draw(curve).count).toBe(draw([curve[1]]).count);
    const west = [
      tile(0xae51, 'tracks curve 01 west', 1, 1),
      tile(0xae52, 'tracks curve 02 west', 1, 1),
      tile(0xae53, 'tracks curve 03 west', 0, 0),
    ];
    expect(draw(west).count).toBe(draw(curve).count);
    const turn = [
      tile(0xae58, 'tracks north switch', 0, 1),
      tile(0xae59, 'tracks north switch'),
      tile(0xae5a, 'tracks north switch', 1, 0),
      tile(0xae5b, 'tracks north switch', 1, 1),
    ];
    expect(draw(turn).count).toBe(draw(turn.slice(0, 2)).count);
    const tracks = draw([
      tile(0xae46, 'tracks straight sout', 0, 0, 1),
      tile(0xae47, 'tracks straight east', 1, 0, 1),
    ]);
    expect(bounds(tracks, 1)[1]).toBeLessThan(0.145);
  });
  it('models mechanical fittings at retail heights and preserves the dock rope dispatcher', () => {
    const fittings = [
      tile(0x880, 'wooden rail', 0, 0, 5),
      tile(0x8fa, 'stone rail', 0, 0, 5),
      tile(0x8a4, 'wooden ladder', 0, 0, 12),
      tile(0x8a5, 'rope ladder', 0, 0, 22),
      tile(0x146, 'log post', 1, 1, 20),
      tile(0xa9d, 'wooden shelf'),
      tile(0x14fa, 'rope'),
      tile(0x1ea4, 'net'),
      tile(0x1e9e, 'pulley'),
      tile(0x1ea9, 'winch'),
      tile(0x1bde, 'logs'),
    ];
    for (const obj of fittings) expect(draw([obj]).count).toBeGreaterThan(10);
    expect(bounds(draw([fittings[3]]), 1)[1]).toBeCloseTo(22 / 7);
    const dock = tile(0x3a6, 'rope');
    expect(drawBuildings(createGeometry(), { objects: [dock], ground: [], houses: [] })).not.toContain(dock);
  });
  it('joins real Trammel fountain fragments even at a clipped boundary, respecting floors', () => {
    const pool = new Map();
    const corners = [
      tile(0x1741, 'fountain', -1, -1, 6),
      tile(0x1737, 'fountain', 2, -1, 6),
      tile(0x1731, 'fountain', -1, 2, 6),
    ];
    for (const o of corners) collectFountain(pool, o);
    expect(pool.size).toBe(1);
    expect([...pool.values()][0]).toMatchObject({ cx: 0.5, cz: 0.5, count: 3 });
    collectFountain(pool, { ...corners[1], y: 20 / 7 });
    expect(pool.size).toBe(2);
    const mesh = draw(corners, 2400);
    // Stray repeat of the SE corner one tile west and south in Britain.
    expect(draw([...corners, tile(0x1734, 'fountain', 1, 3, 6)], 2400).count).toBe(mesh.count);
    expect(mesh.count).toBe(draw([corners[1]]).count);
    expect(mesh.animated).toBe(true);
    expect(bounds(mesh, 1)[1]).toBeGreaterThan(2.4);
  });
  it('renders the wooden bridge, deck and gang plank horizontally even with the retail wall flag', () => {
    const objects = [
      tile(0x7ca, 'wooden bridge', 0, 0, 1, 0, 0x4006201),
      tile(0x7c9, 'wooden plank', 1, 0, 1, 0, 0x6201),
      tile(0x3e8b, 'deck', 2, 0, 3, 0, 0x80004201),
      tile(0x3e89, 'gang plank', 3, 0, 3, 0, 0x4600),
    ];
    const result = draw(objects, 64);
    expect(bounds(result, 0)).toEqual([-0.5, 3.5]);
    expect(bounds(result, 2)).toEqual([-0.5, 0.5]);
    expect(bounds(result, 1)[1]).toBeCloseTo(3 / 7);
  });
  it('uses the four ascending ramp directions instead of two identical tiledata flags', () => {
    for (const [id, x, z] of [
      [0x87a, -0.5, 0],
      [0x87b, 0, -0.5],
      [0x87c, 0.5, 0],
      [0x87d, 0, 0.5],
    ]) {
      const { data } = draw([tile(id, 'wooden ramp', 0, 0, 5, 0, 0x6600)], 90);
      let count = 0;
      for (let i = 0; i < data.length; i += STRIDE)
        if (data[i + 1] > 0.709) {
          expect(data[i + (x ? 0 : 2)]).toBeCloseTo(x || z);
          count++;
        }
      expect(count).toBeGreaterThan(0);
    }
  });
  it('reconstructs adjacent sail strips and wagon slices and leaves idle fittings inexpensive', () => {
    const mast = tile(0x3e6c, 'mast');
    const sail = tile(0x3e6a, 'sail', 1, -1);
    expect(draw([mast, sail]).count).toBe(draw([mast]).count);
    const wagon = tile(0xaa01, 'wagon east');
    const group = [
      wagon,
      tile(0xaa02, 'wagon east', 1),
      tile(0xaa03, 'wagon east', 2),
      tile(0xaa04, 'wagon east', 3),
    ];
    expect(draw(group).count).toBe(draw([wagon]).count);
    const scenery = [
      tile(0x10ac, 'hanging pole'),
      tile(0x1296, 'post'),
      tile(0x14e8, 'hitching post'),
      tile(0x478a, 'stone ruin', 1, 0, 20),
      tile(0x3bd, 'stone ruins', 4, 0, 3),
      tile(0x1cb, 'dock pole'),
      tile(0xdd2, 'fishing net'),
      tile(0x7fe, 'suspension bridge'),
      tile(0x801, 'suspension bridge', 1),
      tile(0xa301, 'wishing_well_south'),
      tile(0xad30, 'large cart east'),
    ];
    expect(draw(scenery, 3900).count).toBeGreaterThan(600);
  });
});
