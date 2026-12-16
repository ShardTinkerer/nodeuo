import { describe, expect, it } from 'vitest';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { anatomy } from '../src/renderer/diorama-anatomy.js';
import { drawFigures, sampleFigure } from '../src/renderer/diorama-figures.js';
import { samplePeople } from '../src/renderer/diorama-model.js';
import { walkingPose } from '../src/renderer/diorama-skeleton.js';

const origin = { map: 1, ox: 0, oz: 0, height: 0, half: 25 };
const human = { serial: 3, body: 401, x: 0, y: 0, z: 0, equipment: new Map() };
function model(people) {
  const g = createGeometry(60000);
  const ends = [];
  drawFigures(g, people, ends);
  const mesh = g.finish();
  expect(mesh.limited).toBe(false);
  expect(ends).toHaveLength(people.length);
  return mesh;
}
describe('Anatomical surfaces', () => {
  it('retains the ninth material channel with UVs, per-vertex normals and 8-bit blue', () => {
    for (const [material, color] of [
      [26, 0x542900],
      [27, 0x917aff],
      [17, 0x00353b],
    ]) {
      const g = createGeometry(512);
      const r = anatomy(g, 0, 0, 0, 0);
      r.oval(0, 0.15, 0, 0.2, 0.15, 0.3, color, material, 9);
      const { data } = g.finish();
      const directions = new Set();
      for (let j = 0; j < data.length; j += STRIDE) {
        expect(data[j + 8]).toBe(material);
        const skinned = material !== 17;
        const code = -1 - data[j + (skinned ? 5 : 7)];
        expect(Number.isInteger(code)).toBe(true);
        if (skinned) {
          expect(Math.floor(code / 65536)).toBe(color & 255);
          expect(data[j + 6]).toBeCloseTo(data[j + 2] + 0.74 * data[j], 5);
          expect(data[j + 7]).toBeCloseTo(data[j + 1] - 0.36 * data[j], 5);
        }
        directions.add(code & 0xffff);
      }
      expect(directions.size).toBeGreaterThan(20);
    }
  });
  it('preserves both extreme encodings without touching a plain triangle', () => {
    const g = createGeometry(2);
    const vertex = [0, 0, 0, 1, 1];
    g.face([...vertex, 0], [...vertex, 65535], vertex, 0xffffff, 1, 27);
    const data = g.finish().data;
    expect(data[5]).toBe(-16711681);
    expect(data[5 + STRIDE]).toBe(-16777216);
    expect(data[5 + STRIDE * 2]).toBe(1);
  });
  it('poses the local player and visible monsters from live effects without exposing hidden actors', () => {
    const beast = { ...human, serial: 4, body: 17, x: 1 };
    const hidden = { ...beast, serial: 5, hidden: true };
    const world = {
      player: human,
      mapId: 1,
      mobiles: new Map([
        [4, beast],
        [5, hidden],
      ]),
    };
    const scene = {
      _mobiles: { sprites: new Map([[4, { container: { visible: true, parent: {}, alpha: 1 } }]]) },
    };
    const actors = samplePeople(scene, world, {}, origin, 1000, (serial) =>
      serial === 3 ? { kind: 'cast', t: 0.5, tint: 0xdf8118 } : { kind: 'hit', t: 0.25 },
    );
    expect(actors).toHaveLength(2);
    expect(actors[0]).toMatchObject({ action: 'cast', frame: 12, frames: 24, actionTint: 0xdf8118 });
    expect(actors[1]).toMatchObject({ action: 'hit', frame: 6 });
    const mesh = model(actors);
    expect(mesh.animated).toBe(true);
    const ghost = sampleFigure({ ...human, dead: true }, world, {}, origin, null, 1000, {
      kind: 'cast',
      t: 0.5,
    });
    expect(ghost.action).toBeNull();
    expect(ghost.actionTint).toBeUndefined();
  });
  it('plants one foot at each phase, in all eight directions', () => {
    const actor = sampleFigure(human, {}, {}, origin);
    const directions = [
      [0, -1],
      [1, -1],
      [1, 0],
      [1, 1],
      [0, 1],
      [-1, 1],
      [-1, 0],
      [-1, -1],
    ];
    for (const [dir, [x, y]] of directions.entries()) {
      const pose = (d) => walkingPose({ x: x * d, y: y * d, moving: true }, dir, false);
      expect(pose(0.5).stride).toBeGreaterThan(0.31);
      expect(pose(0.25).lift).toBeCloseTo(-pose(1.25).lift);
      const mesh = model([{ ...actor, dir, ...pose(0.25) }]);
      let min = Infinity;
      for (let i = 1; i < mesh.data.length; i += STRIDE) min = Math.min(min, mesh.data[i]);
      expect(min).toBeCloseTo(0);
    }
    expect(walkingPose({ moving: false }, 2, false)).toEqual({ stride: 0, lift: 0 });
  });
  it('reserves one pickable span for every actor in an outfitted crowd', () => {
    const person = {
      ...sampleFigure(human, {}, {}, origin),
      body: 667,
      mounted: true,
      gear: {
        25: { body: 200 },
        11: { id: 0x203c, name: 'long hair' },
        13: { name: 'plate' },
        20: { name: 'cloak' },
      },
      pack: { id: 0x0e75 },
      action: 'cast',
      frame: 3,
      frames: 8,
    };
    for (const n of [28, 80]) {
      const crowd = Array.from({ length: n }, (_, i) => ({
        ...person,
        serial: i + 1,
        x: (i % 7) - 3,
        z: (i % 9) - 4,
      }));
      const mesh = model(crowd);
      expect(mesh.count).toBeLessThan(60000);
    }
  });
});
