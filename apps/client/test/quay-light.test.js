import { describe, it, expect } from 'vitest';
import {
  coveredWater,
  harbourFallback,
  quayLights,
  signalTarget,
  signalRune,
  traceSignal,
} from '../src/renderer/quay-light.js';
import { FLAG_WET, FLAG_SURFACE } from '../src/shared/tiledata-flags.js';
const key = (x, y) => (y << 16) | (x & 65535);
const data = {
  statics: [
    { name: 'water', flags: FLAG_WET },
    { name: 'wooden plank', flags: FLAG_SURFACE },
  ],
};
const brush = () => ({
  paths: [],
  circle(...p) {
    this.paths.push(['dot', ...p]);
    return this;
  },
  ellipse(...p) {
    this.paths.push(['ellipse', ...p]);
    return this;
  },
  lineTo(...p) {
    this.paths.push(['line', ...p]);
    return this;
  },
  moveTo(...p) {
    this.paths.push(['move', ...p]);
    return this;
  },
  fill(...p) {
    this.paths.push(['fill', ...p]);
    return this;
  },
  stroke(...p) {
    this.paths.push(['stroke', ...p]);
    return this;
  },
});
function pier() {
  const lights = [
    { serial: 1, x: 0, y: 0, z: -2, lit: true },
    { serial: 2, x: 4, y: 0, z: -2, lit: false },
    { serial: 3, x: 0, y: 3, z: -2, lit: false },
  ];
  const w = {
    mapId: 1,
    items: new Map(lights.map((l) => [l.serial, { ...l, itemId: l.lit ? 0xb20 : 0xb21 }])),
    player: { z: -2 },
    signalWatch: { map: 1, lights, complete: false },
  };
  const floors = [{ id: 0, z: -5, height: 0 }];
  const tiles = {
    visuals: new Map([[0, { floorTiles: new Map([[0, floors]]) }]]),
    items: new Map(
      lights.map((l) => [
        l.serial,
        { sprite: { visible: true, parent: {}, zIndex: 12, texture: { height: 110 } } },
      ]),
    ),
  };
  return { tiles, w, floors };
}
function pass() {
  const rows = new Map(),
    surfaces = new Map();
  for (let x = 0; x < 13; x++)
    for (let y = 0; y < 13; y++)
      surfaces.set(key(x, y), {
        x,
        y,
        z: -5,
        depth: key(x, y),
        rx: 21.5,
        ry: 21.5,
        cx: (x - y) * 22,
        cy: (x + y) * 22 + 20,
      });
  return {
    water: true,
    tier: { id: 'enhanced' },
    rows,
    surfaces,
    tiles: pier().tiles,
    row(t) {
      if (!rows.has(t.depth)) rows.set(t.depth, brush());
      return rows.get(t.depth);
    },
  };
}
const visible = {
  tileX: 0,
  tileY: 0,
  tileZ: -2,
  groundX: 0,
  groundY: 8,
  elevation: 66,
  strength: 1,
  streetLamp: true,
};
describe('Isometric harbour fixtures', () => {
  it('keeps a small critical-pressure watch on resident cells without scanning the viewport', () => {
    const { w } = pier(),
      p = pass();
    p.surfaces.clear();
    const stack = new Map(Array.from({ length: 64 }, (_, i) => [i, [{ id: 0, z: -5, height: 0 }]]));
    stack.get(9).push({ id: 1, z: -3, height: 1 });
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 2; j++)
        p.tiles.visuals.set(key(i, j), { ready: true, _active: true, floorTiles: stack });
    for (const l of w.signalWatch.lights) {
      l.lit = true;
      w.items.get(l.serial).itemId = 0xb20;
    }
    w.signalWatch.complete = true;
    const assets = {
      tiledata: data,
      landAt: () => {
        throw Error('Sparse water lookup expected');
      },
    };
    const aim = signalTarget(w, p.tiles);
    harbourFallback(p, w, aim, [visible], 0, assets);
    expect(p.surfaces.has(key(1, 1))).toBe(false);
    expect(p.surfaces.size).toBeLessThan(32);
    expect(p.lampReflections).toBe(6);
    expect(p.signalReflections).toBeGreaterThan(0);
    expect(p.signalReflections).toBeLessThanOrEqual(6);
    p.rows.clear();
    w.items.clear();
    harbourFallback(p, w, aim, [visible], 0, assets);
    expect(p.rows.size).toBe(0);
  });
  it('removes covered water under static boards, not ordinary water or a submerged floor', () => {
    const { tiles, floors } = pier();
    const covered = () => coveredWater(tiles, 0, 0, -5, data);
    expect(covered()).toBe(false);
    floors.push({ id: 1, height: 1, z: -15 });
    expect(covered()).toBe(false);
    floors.push({ id: 1, height: 1, z: -3 });
    expect(covered()).toBe(true);
    expect(coveredWater(tiles, 1, 0, -5, data)).toBe(false);
  });
  it('marks only the next unlit post, never through an upper storey or a missing sprite', () => {
    const { tiles, w } = pier();
    const read = () => signalTarget(w, tiles);
    expect(read().lamp.serial).toBe(2);
    expect(signalTarget(w, tiles, { covered: () => true })).toBeUndefined();
    tiles.items.get(2).sprite.visible = false;
    expect(read()).toBeUndefined();
    tiles.items.get(2).sprite.visible = true;
    w.items.get(2).x = 7;
    expect(read()).toBeUndefined();
    w.items.delete(2);
    expect(read()).toBeUndefined();
  });
  it('shows a fixed objective and a separate success emblem in reduced motion', () => {
    const { tiles, w } = pier();
    const draw = (t) => {
      const g = brush();
      signalRune(g, signalTarget(w, tiles), t, true);
      return g.paths;
    };
    const next = draw(100);
    expect(next).toEqual(draw(940));
    for (const lamp of w.signalWatch.lights) {
      lamp.lit = true;
      w.items.get(lamp.serial).itemId = 0xb20;
    }
    w.signalWatch.complete = true;
    expect(signalTarget(w, tiles)).toMatchObject({ lamp: { serial: 3 }, done: true });
    expect(draw(240)).toEqual(draw(950));
    expect(draw(240).length).toBeGreaterThan(next.length);
    w.items.delete(3);
    expect(signalTarget(w, tiles)).toBeUndefined();
  });
  it('clips the lit glass to real water diamonds with a bounded reflection budget', () => {
    const p = pass();
    expect(quayLights(p, [{ ...visible, streetLamp: false }], 0, data, false)).toBe(0);
    expect(quayLights(p, Array(28).fill(visible), 1, data, false)).toBe(14);
    for (const [id, g] of p.rows)
      for (const [op, x, y, r, h] of g.paths) {
        if (op !== 'ellipse') continue;
        const t = p.surfaces.get(id);
        expect((Math.abs(x - t.cx) + r) / t.rx + (Math.abs(y - t.cy) + h) / t.ry).toBeLessThanOrEqual(
          1.00001,
        );
      }
  });
  it('restricts signal glints to open water in the local scene', () => {
    const p = pass(),
      target = { lamp: { x: 0, y: 0, z: -2 }, done: true };
    expect(traceSignal(p, target, 0, false)).toBe(0);
    expect(traceSignal(p, { ...target, done: false }, 0, true)).toBe(0);
    for (const t of p.surfaces.values()) t.sprite = { visible: false };
    expect(traceSignal(p, target, 0, true)).toBe(0);
    for (const t of p.surfaces.values()) delete t.sprite;
    p.field = { covered: () => true };
    expect(traceSignal(p, target, 0, true)).toBe(0);
    delete p.field;
    const n = traceSignal(p, target, 0, true);
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThanOrEqual(10);
  });
  it('illuminates only matching wooden walkways and adds wet grain during rain', () => {
    const p = pass();
    p.surfaces.clear();
    const boards = p.tiles.visuals.get(0).floorTiles.get(0);
    quayLights(p, [visible], 0, data, false);
    expect(p.rows.size).toBe(0);
    boards.push({ id: 1, z: -3, height: 1 });
    quayLights(p, [visible], 0, data, true);
    expect(p.rows.size).toBe(1);
    expect([...p.rows.values()][0].paths.filter(([op]) => op === 'stroke')).toHaveLength(3);
  });
});
