import { describe, expect, it, vi } from 'vitest';
import { bus } from '../src/core/event-bus.js';
import { createVista, surveyVista, vistaPage, vistaProfile } from '../src/renderer/diorama-vista.js';
import { airField, atmosphereKinds as K } from '../src/renderer/diorama-air-field.js';
import { terrainField, contactField, drawShore } from '../src/renderer/diorama-ground.js';
import { createGeometry } from '../src/renderer/diorama-geometry.js';
import { drawRapids } from '../src/renderer/diorama-rapids.js';
import { localStone, ridgeCaps } from '../src/renderer/diorama-weathering.js';
import { FLAG_WINDOW, FLAG_WALL, FLAG_SURFACE, FLAG_ROOF } from '../src/shared/tiledata-flags.js';

function facet(items = []) {
  return {
    tiledata: {
      land: [{ name: 'grass' }, { name: 'water' }],
      statics: {
        11: { name: 'oak tree', height: 14 },
        12: { name: 'no draw', height: 22, flags: FLAG_WALL },
        13: { name: 'window', height: 20, flags: FLAG_WINDOW },
        14: { name: 'slate roof', height: 4, flags: FLAG_ROOF },
        15: { name: 'wooden boards', height: 1, flags: FLAG_SURFACE | FLAG_WALL },
        222: { name: 'stone wall', height: 3, flags: FLAG_WALL },
        0x89: { name: 'stone wall', height: 22, flags: FLAG_WALL },
      },
    },
    landAt: () => ({ id: 0, z: -5 }),
    staticsAt: () => items,
  };
}
const item = (id, x = 1, y = 2, z = 0) => ({ id, x, y, z });
const vertexBytes = 10;
const elevation = (data, offset) =>
  (new DataView(data.buffer, data.byteOffset).getUint16(offset + 2, true) - 2048) / 8;
const region = (name = 'grass') => {
  const ground = [];
  for (let x = -6; x <= 7; x++) for (let z = -6; z <= 7; z++) ground.push({ x, y: 0, z, name, known: true });
  return { ox: 120, oz: 480, map: 1, half: 6, ground, objects: [], houses: [] };
};
const effects = (air, kind) =>
  Array.from(air.instances).filter((value, i) => i % 4 === 3 && (value & 63) === kind);

describe('The far landscape', () => {
  it('uses the exact UO elevation and shares flat patches without stretching a shore or ridge', () => {
    const a = facet(),
      flat = vistaPage(a, 2, 1, 1);
    expect(flat.landBytes).toBe(4 * 6 * vertexBytes);
    for (let i = 0; i < flat.data.length; i += vertexBytes) expect(elevation(flat.data, i)).toBe(-5);
    a.landAt = (x, z) => ({ id: z > 12 ? 1 : 0, z: x === 13 && z === 11 ? 73 : -5 });
    const page = vistaPage(a, 2, 1, 1);
    expect(page.water).toBe(24);
    expect(page.landBytes).toBeGreaterThan(flat.landBytes);
    const heights = [];
    for (let i = 0; i < page.landBytes; i += vertexBytes) heights.push(elevation(page.data, i));
    expect(Math.max(...heights)).toBe(73);
    expect(Math.min(...heights)).toBe(-5);
  });
  it('omits missing terrain, invisible markers and stacked duplicate trees and roofs', () => {
    const a = facet([item(12), item(11), item(11), item(13), item(14, 3, 3, 12), item(14, 3, 3, 21)]);
    expect(vistaPage(a, 1, 1, 2)).toMatchObject({ trees: 1, buildings: 2, water: 0 });
    a.landAt = () => null;
    expect(vistaPage(a, 1, 1, 2)).toBeNull();
  });
  it('keeps low bridge boards flat and castle lintels above the passage', () => {
    const deck = vistaPage(facet([item(15, 1, 2, 28)]), 0, 1, 1);
    expect(deck.buildings).toBe(0);
    for (let i = deck.landBytes; i < deck.data.length; i += vertexBytes)
      expect(elevation(deck.data, i)).toBe(29);
    const support = vistaPage(facet([item(222, 0, 0, 20), item(222, 0, 0, 23)]), 1, 82, 103);
    expect(support.buildings).toBe(2);
    const arch = vistaPage(facet([item(0x89)]), 0, 1, 1);
    expect(arch.buildings).toBe(1);
    for (let i = arch.landBytes; i < arch.data.length; i += vertexBytes)
      expect(elevation(arch.data, i)).toBeGreaterThanOrEqual(18);
  });
  it('reuses overlapping map pages, skips the central square and caps dense cities', async () => {
    const rows = Array.from({ length: 64 }, (_, i) => item(13, i % 8, i >> 3));
    const a = facet(rows),
      cache = new Map();
    a.staticsAt = vi.fn(a.staticsAt);
    const centre = { map: 2, x: 16, z: 10, range: 44 };
    const first = await surveyVista(a, centre, cache, () => false);
    expect(first.bytes.byteLength).toBeLessThanOrEqual(29000 * 3 * vertexBytes);
    expect(first.buildings).toBeGreaterThan(0);
    expect(a.staticsAt).not.toHaveBeenCalledWith(16, 10, 2);
    a.staticsAt.mockClear();
    const next = await surveyVista(a, { ...centre, x: 17 }, cache, () => false);
    expect(next.pages).toBe(first.pages);
    expect(a.staticsAt.mock.calls.length).toBeLessThan(first.pages);
    expect(cache.size).toBe(next.pages);
    expect(await surveyVista(a, centre, cache, () => true)).toBeNull();
  });
  it('honours low quality and cancels in-flight terrain when changing facet or closing the view', async () => {
    expect([1024, 1440, 1920, 2880, 3840].map(vistaProfile)).toEqual([0, 44, 64, 80, 80]);
    const a = facet(),
      lifetime = new AbortController();
    const changed = vi.fn(),
      program = vi.fn(() => ({})),
      stats = { uploadBytes: 0, triangles: 0, draws: 0 };
    const gl = new Proxy(
      {},
      {
        get(target, key) {
          return (target[key] ??= vi.fn(() => ({})));
        },
      },
    );
    const v = createVista(
      gl,
      { program, stats, signal: lifetime.signal, own: (o) => o },
      { assets: a, changed },
    );
    const model = { map: 1, ox: 438, oz: 201, half: 25 },
      view = { first: true };
    v.scene(model);
    expect(v.frame(view, 1024)).toBe(0);
    expect(v.frame({ first: false }, 1440)).toBe(0);
    expect(v.frame({ ...view, horizon: false }, 1920)).toBe(0);
    expect(v.frame(view, 1440)).toBe(0);
    v.scene({ ...model, map: 3, underground: true });
    await new Promise((resolve) => setTimeout(resolve, 14));
    expect(changed).not.toHaveBeenCalled();
    expect(v.frame(view, 1440)).toBe(0);
    v.scene(model);
    v.frame(view, 1440);
    await vi.waitFor(() => expect(changed).toHaveBeenCalledOnce());
    expect(v.frame(view, 1440)).toBe(44);
    v.draw(() => {});
    expect(gl.drawArrays).toHaveBeenCalledOnce();
    expect(stats.vistaBytes).toBeGreaterThan(0);
    bus.emit('chunk:invalidate', { facet: 2 });
    expect(stats.vistaRadius).toBe(44);
    bus.emit('chunk:invalidate', { facet: 1 });
    expect(stats.vistaRadius).toBe(0);
    expect(stats.vistaBytes).toBe(0);
    v.frame(view, 1440);
    lifetime.abort();
    await new Promise((resolve) => setTimeout(resolve, 14));
    expect(program).toHaveBeenCalledOnce();
  });
});

describe('Close architecture and outdoor detail', () => {
  it('carries the downhill current over the lip and embeds the exposed banks in the terrain', () => {
    for (const sign of [-1, 1]) {
      const m = region('water');
      m.objects = [-1, 0, 1, 2].map((x) => ({
        name: x === 0 || x === 1 ? 'waterfall' : 'water',
        x,
        y: 7 - sign * x,
        z: 0,
      }));
      const g = createGeometry();
      const flat = { name: 'water', x: 0, z: 0, y: 7 };
      const floating = { ...flat, serial: 123 };
      for (const z of [-1, 0, 1]) {
        m.objects.push({ name: z === 0 ? 'waterfall' : 'water', x: 4, y: 5 + sign * z, z });
      }
      m.objects.push(flat, floating);
      const consumed = new Set();
      drawRapids(g, m, consumed);
      expect(consumed.has(flat)).toBe(true);
      expect(consumed.has(floating)).toBe(false);
      const { data } = g.finish();
      expect(data.every(Number.isFinite)).toBe(true);
      const shared = new Map();
      let perpendicular = 0;
      let bank = Infinity;
      for (let i = 0; i < data.length; i += 9) {
        if (data[i + 8] === 21) bank = Math.min(bank, data[i + 1]);
        if (data[i + 8] === 29) {
          expect(data[i + 6]).toBe(sign > 0 ? 0.5 : 1);
          perpendicular++;
        }
        if (data[i + 8] !== 28) continue;
        expect(data[i + 6]).toBe(sign > 0 ? 1 : 0.5);
        const k = [data[i], data[i + 2]].join('/');
        expect(data[i + 7]).toBeLessThan(0);
        if (shared.has(k)) expect(shared.get(k)).toEqual([data[i + 1], data[i + 7]]);
        shared.set(k, [data[i + 1], data[i + 7]]);
      }
      expect(shared.size).toBe(6);
      expect(perpendicular).toBe(6);
      expect(bank).toBeLessThan(0);
    }
  });
  it('uses local geology and keeps the finish stable across an origin change', () => {
    const t = { x: 0, z: 0, y: 0 };
    const a = region('forest'),
      b = region('forest');
    b.ox += 3;
    const finish = localStone(a)(t, 0x998877, true);
    expect(localStone(b)({ ...t, x: -3 }, 0x998877, true)).toEqual(finish);
    expect(localStone(region('snow'))(t, 0x998877, true).tone).not.toBe(finish.tone);
    const g = createGeometry();
    ridgeCaps(g, [0, 3, 0], [0, 3, 1], 0x773322);
    expect(g.count).toBeGreaterThan(12);
    expect(g.finish().data.every(Number.isFinite)).toBe(true);
    const tiny = createGeometry(500);
    ridgeCaps(tiny, [0, 3, 0], [0, 3, 1], 0x773322);
    expect(tiny.count).toBe(0);
  });
  it('casts distinct small leg shadows only on the occupied floor', () => {
    const table = { name: 'wooden table', x: 0, y: 0, z: 0, height: 6 };
    const scene = { houses: [], objects: [table] };
    const mask = contactField(scene);
    expect(mask[129 * 256 + 130]).toBeGreaterThan(mask[127 * 256 + 127]);
    table.y = 3;
    expect(contactField(scene).some(Boolean)).toBe(false);
  });
  it('confines grit to exposed natural shoreline and keeps the central ocean clear', () => {
    const m = region('water');
    function coast() {
      const g = createGeometry(10000);
      drawShore(g, m, terrainField(m, true));
      expect(g.finish().data.every(Number.isFinite)).toBe(true);
      return g.count;
    }
    expect(coast()).toBe(0);
    for (const t of m.ground) if (t.z > 0) t.name = 'sand';
    expect(coast()).toBeGreaterThan(0);
    m.underground = true;
    expect(coast()).toBe(0);
  });
  it('sends dust only into covered rooms and keeps butterflies outdoors', () => {
    const m = region();
    const sample = () =>
      airField(m, { field: terrainField(m, true), windows: [{ x: 0, y: 1.55, z: 0.5, along: true }] });
    expect(effects(sample(), K.sunDust)).toHaveLength(0);
    m.objects.push({ name: 'slate roof', height: 3, x: 0, y: 3, z: 1, flags: FLAG_ROOF });
    const air = sample();
    expect(effects(air, K.sunDust)).toHaveLength(6);
    expect(effects(air, K.shafts)[0] >> 16).toBe(3);
    expect(effects(air, K.butterfly).length).toBeGreaterThan(0);
    m.underground = true;
    for (const kind of [K.sunDust, K.butterfly, K.smoke]) expect(effects(sample(), kind)).toHaveLength(0);
  });
});
