import { describe, expect, it } from 'vitest';
import { portraitShape } from '../src/renderer/diorama-portrait.js';
import { landmarks } from '../src/renderer/head-data.js';
import { fittedHead } from '../src/renderer/diorama-head-mesh.js';
import { faceStudy } from '../src/renderer/diorama-face-study.js';

const actor = { body: 400, serial: 4913, avatarLod: 3 };
function head(variations = {}, drop = 0) {
  const m = { ...actor, ...variations };
  const female = (m.body & 1) === 1;
  return fittedHead(
    m,
    portraitShape(m, female),
    m.hue ?? 0xb3764a,
    [605, 606].includes(m.body),
    [666, 667].includes(m.body),
    female,
    drop,
  );
}
function pupils(gaze) {
  const m = { ...actor, ...gaze };
  const centres = [];
  const renderer = {
    skinPatch() {},
    surface() {},
    quad() {},
    tri(a, centre, c, colour, material) {
      if (material === 42 && colour === 0x0e0b0b && !centres.includes(centre)) centres.push(centre);
    },
  };
  faceStudy(renderer, m, portraitShape(m, false), 0xb3764a, 0x281a11, false, false, false, 0);
  return centres;
}
describe('CC0 head integration', () => {
  it('preserves facial boundaries and correspondence at both real-time budgets', () => {
    const full = head();
    for (const [lod, cost] of [
      [3, 5816],
      [2, 2240],
      [1, 1380],
    ]) {
      const shape = head({ avatarLod: lod });
      expect((2 * shape.indices.length) / 3).toBe(cost);
      const used = new Set(shape.indices);
      for (const field of ['lid', 'mouth', 'brow', 'neck'])
        for (const i of landmarks[field]) {
          expect(used.has(i)).toBe(true);
          expect(shape.points[i].slice(0, 3)).toEqual(full.points[i].slice(0, 3));
          expect(shape.opposite[i].slice(0, 3)).toEqual(full.opposite[i].slice(0, 3));
        }
      const sides = new Map();
      for (let i = 0; i < shape.indices.length; i++) {
        const a = shape.indices[i],
          b = shape.indices[i % 3 === 2 ? i - 2 : i + 1];
        const k = Math.min(a, b) * 65536 + Math.max(a, b);
        sides.set(k, (sides.get(k) ?? 0) + (b > a ? 1 : -1));
      }
      const boundary = [...sides.entries()].filter(([, v]) => v !== 0);
      expect(boundary).toHaveLength(148);
      expect(boundary.every(([, v]) => Math.abs(v) === 1)).toBe(true);
    }
  });
  it('moves both pupils together without deforming the skull and closes the upper lid first', () => {
    const rest = pupils({});
    const raised = pupils({ eyeShift: 0.3, eyeRise: 0.2 });
    const shut = pupils({ eyeShift: -0.3, eyeRise: 0.2, blink: true });
    expect(rest).toHaveLength(2);
    for (const i of [0, 1]) {
      expect(raised[i][0] - rest[i][0]).toBeCloseTo(0.00204, 6);
      expect(raised[i][1] - rest[i][1]).toBeCloseTo(0.00136, 6);
      expect(shut[i][1]).toBeCloseTo(1.5973, 6);
    }
    const half = head({ eyelid: 0.5 });
    const ys = landmarks.lid.map((id) => half.points[id][1] - 1.5973);
    expect(Math.max(...ys)).toBeLessThan(-Math.min(...ys));
  });
  it('varies brows and mouth corners without tearing the centre seam or introducing new dye channels', () => {
    const { points, opposite } = head({ hue: 0x00b400 });
    for (const row of [landmarks.brow, landmarks.mouth]) {
      const deltas = row.map((id) => Math.abs(points[id][1] - opposite[id][1]));
      expect(Math.max(...deltas)).toBeGreaterThan(0);
      expect(Math.max(...deltas)).toBeLessThan(0.002);
    }
    expect(points.every((p, id) => p[0] !== 0 || opposite[id] === p)).toBe(true);
    expect(points.every((p) => !(p[6] & 0xff00ff))).toBe(true);
  });
  it('animates the jaw and eyelids independently from the brow and helmet', () => {
    const neutral = head(),
      speaking = head({ round: 0.6 }, 0.011),
      closed = head({ blink: true });
    const [bottom] = landmarks.mouth,
      high = landmarks.brow[3];
    expect(speaking.points[bottom][1]).toBeLessThan(neutral.points[bottom][1] - 0.002);
    expect(speaking.points[high].slice(0, 3)).toEqual(neutral.points[high].slice(0, 3));
    for (const id of landmarks.lid) expect(closed.points[id][1]).toBeCloseTo(1.5973, 6);
    expect(closed.points[bottom].slice(0, 3)).toEqual(neutral.points[bottom].slice(0, 3));
  });
  it('reuses the head across camera, gaze and equipment changes while retaining skin hue and identity', () => {
    const original = head();
    expect(head({ eyeShift: 0.16, eyeRise: -0.12, dir: 2, gear: { 6: { id: 0x140a } } })).toBe(original);
    expect(head({ serial: actor.serial + 65536 })).toBe(original);
    const dyed = head({ hue: 0x8877a1 });
    expect(dyed.points[0][6]).not.toBe(original.points[0][6]);
    expect(dyed.points[0].slice(0, 3)).toEqual(original.points[0].slice(0, 3));
    expect(head({ body: 401 }).points[0]).not.toEqual(original.points[0]);
    expect(head({ serial: actor.serial + 1 }).points[0]).not.toEqual(original.points[0]);
  });
});
