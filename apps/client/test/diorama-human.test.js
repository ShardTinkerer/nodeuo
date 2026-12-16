import { describe, it, expect } from 'vitest';
import { drawFigures } from '../src/renderer/diorama-figures.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { actorStream } from '../src/renderer/diorama-mesh.js';
import { planActors } from '../src/renderer/diorama-performance.js';
import { portraitShape } from '../src/renderer/diorama-portrait.js';

const actor = (changes = {}) => ({
  serial: 0x01230031,
  body: 400,
  humanoid: true,
  gear: {},
  x: 0,
  y: 0,
  z: 0,
  dir: 4,
  self: true,
  detailTier: 3,
  refine: true,
  ...changes,
});
const hair = { id: 0x203c, name: 'long hair', color: 0x663618 };
const outfit = {
  1: { id: 0xf5e, name: 'broadsword' },
  2: { id: 0x1b72, name: 'bronze shield' },
  3: { name: 'boots' },
  4: { name: 'plate legs' },
  6: { name: 'leather cap' },
  7: { name: 'plate gloves' },
  11: hair,
  13: { name: 'plate chest' },
  16: { id: 0x203e, name: 'long beard' },
  19: { name: 'plate sleeves' },
  20: { name: 'cloak' },
};
function mesh(a, budget = 80000) {
  const g = createGeometry(budget);
  let lod = 0;
  const ends = [];
  drawFigures(g, [a], ends, (actor, distant, draw) => {
    lod = actor.avatarLod ?? 0;
    draw();
  });
  const result = g.finish();
  expect(result.limited).toBe(false);
  expect(result.data.every(Number.isFinite)).toBe(true);
  expect(ends[0].serial).toBe(a.serial);
  expect(a.avatarLod).toBeUndefined();
  return { ...result, lod };
}

function bounds({ data }, where) {
  const low = [Infinity, Infinity, Infinity],
    high = [-Infinity, -Infinity, -Infinity];
  let total = 0;
  for (let i = 0; i < data.length; i += STRIDE) {
    if (!where(data[i + 8], data[i], data[i + 1], data[i + 2])) continue;
    total++;
    for (let k = 0; k < 3; k++) {
      low[k] = Math.min(low[k], data[i + k]);
      high[k] = Math.max(high[k], data[i + k]);
    }
  }
  return { low, high, total };
}
describe('Playable anatomy in the wardrobe and world', () => {
  it('uses the same portrait seed for a remembered appearance and a live mobile, preserving its full pick serial', () => {
    const full = actor({ portrait: true, gear: { 11: hair } });
    const preview = { ...full, serial: full.serial & 0xffff };
    expect(portraitShape(full, false)).toEqual(portraitShape(preview, false));
    expect(portraitShape(full, false)).not.toEqual(portraitShape({ ...full, serial: 2 }, false));
    const a = mesh(full),
      b = mesh(preview);
    expect(a.count).toBe(b.count);
    expect(a.data.every((v, i) => v === b.data[i])).toBe(true);
    expect(bounds(a, (mat) => mat === 41).total).toBeGreaterThan(5000);
  });

  it.each([400, 401, 605, 606, 666, 667])(
    'separates the moving lids, eye and hair channels on body %i',
    (body) => {
      const a = mesh(actor({ body, portrait: true }));
      expect(a.lod).toBe(3);
      const eye = bounds(a, (mat) => mat === 42);
      expect(eye.total).toBeGreaterThan(200);
      expect(eye.low[1]).toBeLessThan(1.5973);
      expect(eye.high[1]).toBeGreaterThan(1.5973);
      expect(bounds(a, (mat) => mat === 43).total).toBeGreaterThan(80);
      expect(bounds(a, (mat) => mat === 44).total).toBeGreaterThan(80);
      const stance = bounds(a, (mat, x, y) => y < 0.002);
      expect(stance.low[1]).toBeCloseTo(0, 5);
      expect(stance.low[0]).toBeLessThan(-0.2);
      expect(stance.high[0]).toBeGreaterThan(0.2);
      const rear = bounds(a, (mat, x, y) => y < 0.002 && x < 0);
      const lead = bounds(a, (mat, x, y) => y < 0.002 && x > 0);
      expect(lead.high[2] - rear.high[2]).toBeGreaterThan(0.19);
      const horns = bounds(a, (mat, x, y) => mat === 17 && y > 1.8);
      const wings = bounds(a, (mat, x, y, z) => mat === 17 && z < -0.39);
      expect(horns.total > 0).toBe(body === 666 || body === 667);
      expect(wings.total > 0).toBe(body === 666 || body === 667);
    },
  );

  it('keeps the offered hand forward of the resting hand, connected across a blink', () => {
    const open = mesh(actor({ portrait: true })),
      blink = mesh(actor({ portrait: true, blink: true }));
    expect(open.count).toBe(blink.count);
    const eye = bounds(blink, (mat) => mat === 42);
    expect(eye.high[1] - eye.low[1]).toBeLessThan(0.004);
    const raised = bounds(open, (mat, x, y, z) => mat === 17 && x < 0 && z > 0.38);
    expect(raised.total).toBeGreaterThan(500);
    expect(raised.low[1]).toBeGreaterThan(0.82);
    const resting = bounds(open, (mat, x, y) => mat === 17 && x > 0.24 && y < 0.785);
    expect(resting.total).toBeGreaterThan(250);
  });

  it('reduces surface and garment detail before the live stream can fill', () => {
    const live = actor({ gear: outfit });
    const portrait = mesh({ ...live, portrait: true });
    const hero = mesh(live, 60000);
    const near = mesh({ ...live, self: false }, 60000);
    expect([portrait.lod, hero.lod, near.lod]).toEqual([3, 2, 1]);
    expect(portrait.count).toBeGreaterThan(hero.count);
    expect(hero.count).toBeGreaterThan(near.count);
    expect(hero.count).toBeLessThan(25000);
    expect(near.count).toBeLessThan(12400);
    expect(mesh({ ...live, portrait: true }, 26000).lod).toBe(2);
    expect(mesh(actor({ bindSkin: true })).lod).toBe(0);
    expect(mesh(actor({ compact: true })).lod).toBe(0);
    expect(mesh(actor({ refine: false })).lod).toBe(0);
  });

  it('keeps equipped distant riders and mid-distance NPCs under three thousand triangles', () => {
    for (const body of [400, 667]) {
      for (const detailTier of [0, 1]) {
        for (const mounted of [false, true]) {
          const gear = {
            ...outfit,
            1: { id: 0xefa, name: 'spellbook' },
            8: { name: 'ring' },
            10: { name: 'necklace' },
            12: { name: 'belt' },
            14: { name: 'bracelet' },
            18: { name: 'earrings' },
            ...(mounted ? { 25: { body: 200, id: 22 } } : {}),
          };
          delete gear[6];
          const npc = actor({
            body,
            gear,
            self: false,
            detailTier,
            refine: false,
            mounted,
            action: 'cast',
            school: 'spellweaving',
            frame: 12,
            frames: 24,
            pack: { id: 12 },
          });
          const model = mesh(npc);
          expect(model.lod).toBe(0);
          expect(model.count).toBeLessThan(3000);
        }
      }
    }
  });
  it('retains the pick target of each mounted or equipped mobile with a fixed live stream', () => {
    const stream = actorStream();
    for (const n of [3, 11, 22, 32]) {
      const group = Array.from({ length: n }, (_, i) =>
        actor({
          serial: i + 1,
          self: !i,
          body: i % 3 === 2 ? 667 : 401,
          x: (i % 4) * 0.43,
          z: Math.floor(i / 4) * 0.43,
          mounted: !!(i % 2),
          gear: i % 2 ? { ...outfit, 25: { body: 200, id: 22 } } : outfit,
        }),
      );
      planActors(group, new Map(), { quality: 'cinematic' });
      const result = stream(group, false);
      expect(result.limited).toBe(false);
      expect(result.ends).toHaveLength(n);
      expect(result.ends.every((hit, i) => hit.end > (result.ends[i - 1]?.end ?? 0))).toBe(true);
    }
  });
});
