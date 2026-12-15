import { describe, it, expect } from 'vitest';
import { createGeometry } from '../src/renderer/diorama-geometry.js';
import { drawProp } from '../src/renderer/diorama-props.js';
import { groupScenery } from '../src/renderer/diorama-visibility.js';
import { doorStream } from '../src/renderer/diorama-doors.js';
import { sceneLamps } from '../src/renderer/diorama-mesh.js';
import { silhouette, prepareReliefs, eligible } from '../src/renderer/diorama-relief.js';
import { approach, flightCamera } from '../src/renderer/diorama-passage.js';

const origin = { x: 0, y: 0, z: 0 };
describe('3D world items', () => {
  it('decodes indexed CC0 models, local hues, potion colours and amount variants without atlas pages', () => {
    const g = createGeometry(7000);
    const models = [
      [0xe42, 'wooden chest'],
      [0xe77, 'barrel'],
      [0xe7f, 'keg'],
      [0x97c, 'wedge%s% of cheese'],
      [0x9d7, 'plate'],
      [0xf06, 'black potion'],
      [0x100f, 'gold key'],
      [0x1011, 'key ring'],
      [0xeed, 'gold coin'],
      [0x9e8, 'dirty pan'],
      [0xc77, 'carrot%s%'],
      [0xf26, 'diamond%s%'],
      [0xe75, 'backpack'],
      [0x2006, 'corpse'],
    ];
    for (const [id, name] of models) {
      g.reset();
      expect(drawProp(g, { ...origin, id, name }), name).toBe(true);
      const mesh = g.finish();
      expect(mesh.count, name).toBeGreaterThan(10);
      expect(mesh.data.every(Number.isFinite), name).toBe(true);
      expect(mesh.limited).toBe(false);
    }
    function paint(item) {
      g.reset();
      drawProp(g, { ...origin, ...item });
      return g.finish().data.slice();
    }
    const bottle = { id: 0xf0c, name: 'yellow potion' };
    const first = paint(bottle),
      second = paint({ ...bottle, color: 0x391680 });
    expect(first).toHaveLength(second.length);
    expect(first.some((v, i) => v !== second[i])).toBe(true);
    const coins = { id: 0xeed, name: 'gold coin' };
    expect(paint({ ...coins, amount: 59 }).length).toBeGreaterThan(paint(coins).length);
  });
  it('keeps serials attached to exactly their original faces through spatial sorting', () => {
    const g = createGeometry(5000);
    for (let i = 0; i < 4200; i++) {
      const x = (i % 7) * 6;
      g.face([x, 0, 0], [x, 1, 1], [x + 1, 0, 1], 0xdddddd);
      if (x) g.mark(i, x);
    }
    const mesh = groupScenery(g.finish());
    expect(mesh.groups).toHaveLength(7);
    expect(mesh.serials.every((serial, i) => serial === mesh.data[i * 27])).toBe(true);
  });
  it('opens only the accepted chest, refreshes removed loot at the same angle and clears on rebase', () => {
    const boxes = [],
      g = createGeometry();
    drawProp(g, { ...origin, id: 0xe43, serial: 77, name: 'wooden chest' }, boxes);
    const m = { map: 1, ox: 0, oz: 0, height: 0 };
    const world = { mapId: 1, items: new Map([[77, { ...origin, itemId: 0xe43 }]]) };
    const leaves = doorStream();
    leaves.setScene(m, boxes);
    const closed = leaves.frame(world, 0).count;
    expect(leaves.frame(world, 10, false, 99)).toBeUndefined();
    const preview = [{ id: 0xeed, name: 'gold coin' }];
    const shown = leaves.frame(world, 20, true, 77, preview);
    expect(shown.count).toBeGreaterThan(closed);
    expect(leaves.frame(world, 30, true, 77, preview)).toBeUndefined();
    expect(leaves.frame(world, 40, true, 77, []).count).toBe(closed);
    leaves.setScene(m, []);
    expect(leaves.frame(world, 50).data.length).toBe(0);
  });
  it('keeps unidentified local art pickable without retaining invisible markers', () => {
    expect(eligible({ name: 'no draw', serial: 7 })).toBe(false);
    const bands = silhouette(new Uint8Array([0, 0, 0, 0, 130, 0, 35, 255, 0, 0, 0, 0, 0, 0, 0, 0]), 2, 2);
    expect(bands).toEqual([{ u: 0.25, w: 0.5, c: 0x820023 }]);
    const obj = { ...origin, id: 0xfca, serial: 11, name: 'vessel' };
    const leaves = doorStream();
    leaves.setScene({ map: 1 }, [], prepareReliefs([obj], {}));
    const part = leaves.frame({ mapId: 1 }, 0);
    expect(part.ends[0]).toEqual({ end: part.count, object: obj });
    expect(part.count).toBeGreaterThan(0);
  });
  it('switches portable light with tiledata', () => {
    const lamp = { ...origin, name: 'lantern' };
    expect(
      sceneLamps([
        { ...lamp, id: 0xa15, flags: 0x800000 },
        { ...lamp, id: 0xa18, flags: 0 },
      ]),
    ).toHaveLength(1);
  });
});
describe('Camera through the isometric viewport', () => {
  it('arrives at the exact avatar pose and falls back to opacity alone with reduced motion', () => {
    const view = {
      eye: { x: 1, y: 2.45, z: 2, mounted: true },
      yaw: Math.PI * 5.87,
      pitch: 0.42,
      zoom: 1.42,
    };

    const high = flightCamera(view, approach(0, true, 1));
    expect(high.eye.y).toBeGreaterThan(8);
    expect(flightCamera(view, approach(1, true, 1))).toEqual(view);
    for (let i = 0; i < 10; i++) {
      const p = approach(i / 10, true, 1, true);
      expect(flightCamera(view, p)).toEqual(view);
      expect(p.scale).toBe(1);
      expect(approach(i / 10, true, 1).lift).toBeGreaterThanOrEqual(approach((i + 1) / 10, true, 1).lift);
    }
  });
});
