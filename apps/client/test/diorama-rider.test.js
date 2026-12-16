import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/core/event-bus.js';
import { choreography } from '../src/renderer/diorama-choreography.js';
import { landingSlope } from '../src/renderer/diorama-fall.js';
import { actorDirector } from '../src/renderer/diorama-director.js';
import { drawFigures, drawHorseView, sampleFigure } from '../src/renderer/diorama-figures.js';
import { drawGesture, drawHeld } from '../src/renderer/diorama-gesture.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { portraitShape } from '../src/renderer/diorama-portrait.js';
import { riding, equinePose, reinEnd } from '../src/renderer/diorama-saddle.js';
import { walkingPose } from '../src/renderer/diorama-skeleton.js';

const scene = { map: 1, ox: 0, oz: 0, height: 0, objects: [] };
const player = { body: 400, serial: 32, x: 0, y: 0, z: 0 };
const horse = { itemId: 0x3e9f };
const source = { player, mobiles: new Map() };
const frame = (on) =>
  sampleFigure({ ...player, equipment: new Map(on ? [[25, horse]] : []) }, source, {}, scene);
const finite = (mesh) => {
  expect(mesh.limited).toBe(false);
  expect(mesh.data.every(Number.isFinite)).toBe(true);
  return mesh;
};
describe('Contact and saddle', () => {
  it('distinguishes a sloping meadow from the deck or cliff above it', () => {
    const model = { half: 0, ground: [0, 0.2, 0.1, 0.3].map((y) => ({ y, known: true, name: 'grass' })) };
    const slope = landingSlope(model, 0, 0.15, 0);
    // The row index is X and the contiguous samples run along Z.
    expect(slope[0]).toBeCloseTo(0.1);
    expect(slope[1]).toBeCloseTo(0.2);
    expect(landingSlope(model, 0, 2.4, 0)).toBeUndefined();
    model.ground[1].y = 3;
    expect(landingSlope(model, 0, 0.15, 0)).toBeUndefined();
  });
  it('plants the support foot during weight transfer across all eight directions', () => {
    for (let dir = 0; dir < 8; dir++) {
      const dx = Math.round(Math.sin((Math.PI * dir) / 4));
      const dy = -Math.round(Math.cos((Math.PI * dir) / 4));
      for (const distance of [-0.16, -0.07, 0.05, 0.16]) {
        const { stride, lift } = walkingPose(
          { x: dx * distance, y: dy * distance, moving: true },
          dir,
          false,
        );
        expect(lift).toBeGreaterThan(0);
        expect(Math.abs(distance * Math.hypot(dx, dy) - stride)).toBeLessThan(0.005);
      }
    }
  });
  it('stages the lift only when the server toggles the mount layer, respecting reduced motion', () => {
    const director = actorDirector(source, new EventBus());
    const sample = (on, now, reduced = false) => {
      const m = frame(on);
      director.update([m], scene, now, reduced);
      return m;
    };
    expect(sample(false, 0).seating).toBeUndefined();
    const mounting = sample(true, 180);
    expect(mounting.seating).toBe(0);
    expect(riding(mounting).rise).toBe(0);
    expect(riding(sample(true, 470)).sweep).toBeGreaterThan(0.9);
    expect(riding(sample(true, 780)).rise).toBeCloseTo(0.612);
    const down = sample(false, 800);
    expect(down.gear[25]).toBeUndefined();
    expect(riding(down).rise).toBeCloseTo(0.612);
    expect(sample(false, 1300).seating).toBeUndefined();
    expect(sample(true, 1400, true).seating).toBeUndefined();
    director.dispose();
  });
  it('pins reins to solved palms and holds the muzzle above grass while grazing', () => {
    expect(reinEnd([0.1, 1, 0.4], Math.PI / 2, 0.02, 0.612, 0.025)[0]).toBeCloseTo(0.42);
    const bends = [];
    for (let i = 0; i < 144; i++) {
      const p = equinePose({ serial: 1, wildTick: i });
      bends.push(p.point([0, 1.46, 1.181])[1]);
      expect(equinePose({ serial: 1, wildTick: i, mounted: true }).graze).toBe(0);
    }
    expect(Math.min(...bends)).toBeGreaterThan(0.09);
    expect(Math.min(...bends)).toBeLessThan(0.32);
  });
  it('keeps equipped near-camera reins below the horizon and clears the hands for actions', () => {
    const m = frame(true);
    m.gear[7] = { name: 'plate gloves' };
    const g = createGeometry(5000);
    drawHorseView(g, 50, null, m.gear[25], m);
    const mesh = finite(g.finish());
    for (let i = 0; i < mesh.data.length; i += STRIDE) {
      if (mesh.data[i + 1] >= 0 || mesh.data[i + 2] >= 0) throw Error('Crossed eye plane');
    }
    g.reset();
    drawHorseView(g, 50, null, m.gear[25], m, true);
    expect(finite(g.finish()).count).toBeLessThan(mesh.count);
  });
  it('preserves pick spans in the 100 rider parade beside the player', () => {
    const rider = frame(true);
    const crowd = Array.from({ length: 101 }, (_, i) => ({
      ...rider,
      x: (i % 9) - 4,
      z: (i % 13) - 6,
      serial: i + 1,
      self: i === 0,
    }));
    const g = createGeometry(76000);
    const ends = [];
    drawFigures(g, crowd, ends);
    const mesh = finite(g.finish());
    expect(ends).toHaveLength(101);
    expect(ends.every(({ end }, i) => end > (ends[i - 1]?.end ?? 0))).toBe(true);
    expect(ends.at(-1).end).toBe(mesh.count);
  });
});
describe('Portrait, folio and seals', () => {
  it('lets the prepared spell pick the gesture only after the actual casting animation', () => {
    const poses = choreography(source);
    for (const [id, school] of [
      [5, 'magery'],
      [101, 'necromancy'],
      [201, 'chivalry'],
      [601, 'spellweaving'],
      [678, 'mysticism'],
    ]) {
      poses.prepare(id);
      expect(poses.pose(player.serial, performance.now())).toBeNull();
      poses.animation({ serial: player.serial, action: 16 });
      const pose = poses.pose(player.serial, performance.now() + 300);
      expect(pose).toMatchObject({ kind: 'cast', school });
      finite(drawGesture(createGeometry(2600), frame(false), pose));
      poses.clear();
    }
  });
  it('retains the face across outfits and varies it between characters', () => {
    const base = portraitShape(player, false);
    expect(portraitShape({ ...player, gear: {}, frame: 3, x: 410 }, false)).toEqual(base);
    expect(portraitShape({ ...player, serial: 19 }, false)).not.toEqual(base);
    expect(portraitShape(player, true)).not.toEqual(base);
  });
  it('casts with one animated folio and four distinct school gestures plus magery', () => {
    const m = frame(false);
    m.gear = { 7: { name: 'plate gloves' }, 19: { name: 'plate arms' } };
    const signs = ['magery', 'mysticism', 'necromancy', 'spellweaving', 'chivalry'];
    const casts = signs.map((school) =>
      finite(
        drawGesture(createGeometry(2600), m, {
          kind: 'cast',
          t: 0.45,
          school,
        }),
      ),
    );
    for (let i = 1; i < casts.length; i++) {
      expect(casts[i].data.some((n, k) => n !== casts[i - 1].data[k])).toBe(true);
    }
    m.gear[1] = { name: 'Spellbook', id: 0xefa };
    finite(drawHeld(createGeometry(2300), m));
    const a = finite(drawGesture(createGeometry(2600), m, { kind: 'cast', t: 0.41 }));
    const b = finite(drawGesture(createGeometry(2600), m, { kind: 'cast', t: 0.66 }));
    expect(a.data.some((n, k) => n !== b.data[k])).toBe(true);
    expect(a.count).toBeLessThan(casts[0].count);
  });
});
