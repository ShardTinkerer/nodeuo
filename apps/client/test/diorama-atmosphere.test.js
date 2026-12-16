import { describe, it, expect, vi } from 'vitest';
import { airField, undergroundMood, atmosphereKinds as K } from '../src/renderer/diorama-air-field.js';
import { createTrails } from '../src/renderer/diorama-trails.js';
import { createAtmosphere } from '../src/renderer/diorama-atmosphere.js';
import { createSceneryBuilder } from '../src/renderer/diorama-mesh.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { drawProp } from '../src/renderer/diorama-props.js';
import { doorStream } from '../src/renderer/diorama-doors.js';
import { drawBuildings, buildingHints } from '../src/renderer/diorama-buildings.js';

function region(name = 'stone', half = 13) {
  const ground = [];
  for (let x = -half; x <= half + 1; x++)
    for (let z = -half; z <= half + 1; z++) ground.push({ name, x, y: 0, z, id: 3, known: true });
  return { ox: 1349, oz: 1717, height: 0, map: 0, ground, objects: [], houses: [], half };
}
const tile = (name, x, z, y, height = 0, id = 1, flags = 0) => ({ name, x, z, y, height, id, flags });
const cell = (x, z) => ((z + 32) * 64 + x + 32) * 4;
const instances = ({ instances }, kind) => {
  const rows = [];
  for (let i = 0; i < instances.length; i += 4)
    if ((instances[i + 3] & 63) === kind) rows.push(Array.from(instances.subarray(i, i + 4)));
  return rows;
};
const player = (time, x, more = {}, extra = {}) => ({
  time,
  playerFigure: { x, y: 0, z: 0, serial: 3, humanoid: true, ...more },
  ...extra,
});

describe('Ambient scene field', () => {
  it('derives distinct underground lighting only from visible surroundings', () => {
    for (const [name, value] of [
      ['cave', 1],
      ['mushroom', 2],
      ['lava', 3],
      ['coffin', 4],
      ['water', 5],
    ]) {
      const model = region(name, 3);
      expect(undergroundMood(model)).toBe(0);
      model.underground = true;
      model.objects.push({ ...tile('lava', 0, 0, 0), hidden: true }, tile('mushroom hat', 0, 0, 0));
      expect(undergroundMood(model)).toBe(value);
    }
  });
  it('packs a bounded, deterministic palette and keeps paired effects in phase', () => {
    const m = region('cave');
    m.underground = true;
    m.objects.push(tile('mushroom', 0, 0, 0), tile('chimney', 1, 1, 1));
    const a = airField(m);
    expect(a).toEqual(airField(m));
    expect(a.field.byteLength).toBe(16384);
    expect(instances(a, K.smoke)).toHaveLength(0);
    for (const [effect, shadow] of [
      [K.drips, K.dripRing],
      [K.bat, K.wingShadow],
    ]) {
      const one = instances(a, effect),
        two = instances(a, shadow);
      expect(one.length).toBeGreaterThan(0);
      expect(one.map(([x, , z, token]) => [x, z, token >> 6])).toEqual(
        two.map(([x, , z, token]) => [x, z, token >> 6]),
      );
    }
    const rain = region('water', 25);
    for (let j = 0; j < 90; j++)
      rain.objects.push(
        tile('waterfall', j % 15, Math.floor(j / 15), 0),
        tile('chimney', j % 15, Math.floor(j / 15), 1),
      );
    const packed = airField(rain);
    expect(packed.instances).toHaveLength(384 * 4);
    expect(packed.instances.every(Number.isFinite)).toBe(true);
    for (const k of [K.smoke, K.rainRing, K.spray]) expect(instances(packed, k).length).toBeGreaterThan(0);
  });
  it('collects stack tops, exposed gutters, trees and window geometry in the worker', () => {
    const m = region('grass', 5);
    m.objects.push(
      tile('tree', 4, -4, 0, 14, 0xcca),
      tile('window', 0, -2, 0, 20, 0x22, 0x1010),
      tile('banner', 0, 2, 0, 14, 0x15a1),
      tile('chimney', 1, -2, 2.6, 14, 0x8d1, 0x10),
    );
    for (let i = -5; i < 5; i++) m.objects.push(tile('slate roof', i, -2, 3, 2, 0x595, 0x10000000));
    const out = createSceneryBuilder()(m),
      a = out.air;
    expect(a.field[cell(4, -4) + 3]).toBeGreaterThan(180);
    expect(a.field[cell(0, -2) + 2]).toBe(240);
    expect(instances(a, K.gutter).length).toBeGreaterThan(0);
    expect(instances(a, K.smoke)).toHaveLength(6);
    expect(instances(a, K.smoke)[0][1]).toBeGreaterThan(4.6);
    expect(instances(a, K.shafts)[0].slice(0, 3)).toEqual(instances(a, K.pane)[0].slice(0, 3));
    expect(instances(a, K.shafts)[0][2]).toBe(-1.5);
    const grass = [],
      flag = [];
    for (let i = 0; i < out.data.length; i += STRIDE) {
      if (out.data[i + 8] === 35) grass.push(out.data[i + 7]);
      if (out.data[i + 8] === 34) flag.push(out.data[i + 7]);
    }
    for (const weights of [grass, flag]) {
      expect(Math.min(...weights)).toBeLessThan(-1);
      expect(Math.max(...weights)).toBe(-1);
    }
  });
  it('anchors fog seeds in world space even after a worker rebase', () => {
    const m = region('grass');
    for (let i = -6; i <= 6; i++) m.objects.push(tile('tree', i, 0, 0, 12));
    const seeds = (scene) =>
      instances(airField(scene), K.mist)
        .map(([x, , , q]) => [x + scene.ox, q])
        .sort();
    const first = seeds(m);
    expect(first.length).toBeGreaterThan(0);
    m.ox += 3;
    for (const o of m.objects) o.x -= 3;
    expect(seeds(m)).toEqual(first);
  });
});

describe('Short lived foot and hoof tracks', () => {
  it('does not stamp idle, hidden, dead, airborne or teleporting figures', () => {
    const t = createTrails();
    t.rebase(region());
    for (const view of [
      player(0, 0),
      player(100, 0),
      player(200, 7),
      player(300, 8, { y: 2 }),
      player(400, 9, { ghost: true }),
      player(500, 10, { humanoid: false }),
      player(600, 11, { hidden: true }),
    ]) {
      expect(t.frame(view)).toBe(false);
      expect(t.active).toBe(false);
    }
  });
  it('rasterises alternating footprints, attenuates uploads, preserves depth and changes to a paired hoof gait', () => {
    const t = createTrails();
    const m = region();
    t.rebase(m);
    t.frame(player(0, 0));
    expect(t.frame(player(112, 0.7))).toBe(true);
    expect(t.count).toBe(1);
    expect(t.data.byteLength).toBe(131072);
    expect(t.data.some((v, i) => !(i % 2) && v === 255 && t.data[i + 1] === 128)).toBe(true);
    expect(t.frame(player(120, 1.3))).toBe(false);
    expect(t.count).toBe(2);
    m.ox += 2;
    m.height += 7;
    t.rebase(m);
    t.frame(player(250, -0.7, { y: -1 }));
    expect(t.count).toBe(2);
    expect(t.data.some((v, i) => !(i % 2) && v === 255 && t.data[i + 1] === 121)).toBe(true);
    t.frame(player(321, -0.7, { mounted: true, y: -1 }));
    t.frame(player(465, 0.3, { mounted: true, y: -1 }));
    expect(t.count).toBe(4);
    expect(t.frame(player(18110, 0.3, { mounted: true }))).toBe(false);
    expect(t.active).toBe(false);
  });
  it('bounds local history and drops it on facet, avatar or reduced motion changes', () => {
    const t = createTrails();
    const m = region();
    t.rebase(m);
    for (let i = 0; i < 100; i++) t.frame(player(101 * i, i % 2, { mounted: true }));
    expect(t.count).toBe(72);
    t.rebase({ ...m, map: 1 });
    expect(t.count).toBe(0);
    t.frame(player(11200, 1));
    t.frame(player(11300, 2));
    expect(t.active).toBe(true);
    t.frame(player(11500, 3, { serial: 8 }));
    expect(t.count).toBe(0);
    t.frame(player(11700, 4, { serial: 8 }));
    expect(t.active).toBe(true);
    t.frame(player(11800, 3, { serial: 8 }, { still: true }));
    expect(t.count).toBe(0);
    expect(t.uniform[2]).toBe(0);
  });
});

describe('Rendering limits and state ownership', () => {
  it('keeps ambient instances in one static stream and restores depth and blend state', () => {
    const gl = new Proxy(
      {},
      {
        get(target, key) {
          return (target[key] ??= /^[A-Z_0-9]+$/.test(key) ? key : vi.fn());
        },
      },
    );
    const stats = { uploadBytes: 0, triangles: 0, draws: 0 },
      own = vi.fn((v) => v);
    const air = createAtmosphere(gl, { own, stats, program: () => ({}) });
    const m = region('mud');
    air.setScene(m, {});
    expect(gl.bufferData).toHaveBeenCalledTimes(1);
    const view = { ...player(1, 0), climate: { rain: 1 }, flashes: true, fxFlash: 1 };
    air.frame(view, { weather: 0.35 });
    const low = stats.airInstances;
    air.draw(vi.fn());
    expect(stats.draws).toBe(1);
    expect(gl.drawArraysInstanced).toHaveBeenLastCalledWith('TRIANGLE_STRIP', 0, 4, low);
    expect(gl.depthMask).toHaveBeenLastCalledWith(true);
    expect(gl.disable).toHaveBeenLastCalledWith('BLEND');
    expect(gl.bindVertexArray).toHaveBeenLastCalledWith(null);
    air.frame({ ...player(1111, 1.1), flashes: false, fxFlash: 1 }, { weather: 1 });
    air.bind({ air: 'air' });
    const values = gl.uniform4fv.mock.lastCall[1];
    expect(values[3]).toBe(0);
    expect(values[1]).toBeGreaterThan(0.8);
    expect(values[1]).toBeLessThan(1);
    expect(stats.airInstances).toBeGreaterThan(low);
    expect(stats.imprints).toBe(2);
    expect(gl.bufferData).toHaveBeenCalledTimes(1);
    expect(gl.texSubImage2D).toHaveBeenCalledTimes(2);
    air.frame({ ...view, still: true }, { weather: 1 });
    air.draw(vi.fn());
    expect(stats.draws).toBe(1);
    expect(stats.atmosphereActive).toBe(false);
  });
  it('follows all three server switch pairs, keeps pick IDs and hides removed objects immediately', () => {
    for (const base of [0x108c, 0x1090, 0x1093]) {
      const serial = 0x4000000f;
      const o = { ...tile(base === 0x1090 ? 'switch' : 'lever', 0, 0, 0, 2, base), serial };
      const model = region('stone', 1),
        leaves = [],
        stream = doorStream();
      expect(drawProp(createGeometry(), o, leaves)).toBe(true);
      stream.setScene(model, leaves);
      const item = { serial, itemId: base, x: model.ox, y: model.oz, z: 0 };
      const world = { items: new Map([[serial, item]]), mapId: model.map };
      const first = stream.frame(world, 0);
      const before = first.data.slice();
      expect(first.ends[0].object.serial).toBe(serial);
      expect(stream.frame(world, 80)).toBeUndefined();
      item.itemId++;
      expect(stream.frame(world, 150).data).toEqual(before);
      const mid = stream.frame(world, 324).data.slice();
      expect(mid).not.toEqual(before);
      expect(stream.frame(world, 610).data).not.toEqual(mid);
      item.hidden = true;
      expect(stream.frame(world, 665).count).toBe(0);
    }
  });
  it('never applies the exposed hinge material to closed secret doors', () => {
    const model = region('stone', 1);
    const id = 0x324;
    const o = { ...tile('', 0, 0, 0, 20, id), ...buildingHints(id, {}) };
    function metal(open) {
      const g = createGeometry();
      drawBuildings(g, { ...model, objects: [{ ...o, doorOpen: open }] });
      return g.finish().data.some((v, i) => i % STRIDE === 8 && v === 16);
    }
    expect(metal(false)).toBe(false);
    expect(metal(true)).toBe(true);
  });
});
