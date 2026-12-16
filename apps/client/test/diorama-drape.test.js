import { describe, expect, it } from 'vitest';
import { anatomy } from '../src/renderer/diorama-anatomy.js';
import { flowingCape } from '../src/renderer/diorama-couture.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { upperSleeve } from '../src/renderer/diorama-human.js';
import { hairstyle } from '../src/renderer/diorama-human-hair.js';
import { legWear } from '../src/renderer/diorama-footwear.js';
import { neckWear } from '../src/renderer/diorama-outfit.js';

function firstSurface(build) {
  let first;
  build({
    surface(rows) {
      first ??= rows;
    },
    quad() {},
    tri() {},
    sweep() {},
    link() {},
    oval() {},
  });
  return first;
}

describe('Moving clothing and hair', () => {
  it.each([2, 3])('slides loose locks and ties over the actual gorget contours at detail %i', (lod) => {
    const g = createGeometry(40000);
    const gear = { 10: { name: 'plate gorget' } };
    const actor = { serial: 3, body: 400, avatarLod: lod, portrait: lod === 3, gear };
    const contours = [];
    neckWear(
      {
        profile(x, y, z, rows) {
          contours.push(rows);
        },
      },
      actor,
      0x765627,
      0xbc9456,
      16,
      true,
    );
    expect(contours.length).toBeGreaterThan(1);
    for (const style of ['long', 'pigtails', 'pony', 'braid']) {
      let minimum = Infinity,
        contacts = 0;
      const sample = (x, y, z) => {
        if (y < 1.34 || y > 1.46) return;
        for (const rows of contours)
          for (let k = 1; k < rows.length; k++) {
            const a = rows[k - 1],
              b = rows[k];
            if (y < a[0] || y > b[0]) continue;
            const t = (y - a[0]) / (b[0] - a[0]);
            const rx = a[1] + (b[1] - a[1]) * t,
              rz = a[2] + (b[2] - a[2]) * t;
            minimum = Math.min(minimum, (x / rx) ** 2 + (z / rz) ** 2);
            contacts++;
          }
      };
      const field = lod === 2 && style === 'long';
      for (const turn of field ? [-1, 0, 1] : [-1, 1]) {
        const yaw = 0.52 * turn,
          nod = turn < 0 ? 0.063 : 0;
        for (const cape of field ? [false, true] : [turn < 0])
          for (const cap of field ? [false, true] : [false]) {
            const m = cape ? { ...actor, gear: { ...gear, 20: { name: 'cloak' } } } : actor;
            const r = anatomy(g, 0, -0.39 * nod, nod, yaw);
            const pose = { step: 0.26 * turn, lockSway: 0.043 * turn, drag: 0.68 * Math.abs(turn) };
            hairstyle(r, m, style, 0x563525, pose, true, cap, { yaw, nod });
            const { data, limited } = g.finish();
            expect(limited).toBe(false);
            for (let i = 0; i < data.length; i += STRIDE) sample(data[i], data[i + 1], data[i + 2]);
            // A broad field triangle can cut through a curved collar even
            // if each individual corner lies outside the profile.
            if (field) {
              const center = (i) => (data[i] + data[i + STRIDE] + data[i + 2 * STRIDE]) / 3;
              for (let i = 0; i < data.length; i += 3 * STRIDE)
                sample(center(i), center(i + 1), center(i + 2));
            }
            g.reset();
          }
      }
      expect(contacts, style).toBeGreaterThan(20);
      expect(minimum, style).toBeGreaterThan(1);
    }
  });
  it('pins the yoke while the outside hem turns with the slower cloth spring', () => {
    const cape = (pleat) =>
      firstSurface((r) =>
        flowingCape(
          r,
          { avatarLod: 2, drag: 0.74, drape: 0.08, pleat },
          { step: 0.18, lift: 0.03, wave: 0 },
          0x562341,
          15,
        ),
      );
    const a = cape(-0.09),
      b = cape(0.09);
    expect(a[0]).toEqual(b[0]);
    expect(a.length).toBe(b.length);
    const edges = (rows) => rows.at(-1)[0][1] - rows.at(-1).at(-1)[1];
    expect(Math.abs(edges(a) - edges(b))).toBeGreaterThan(0.025);
  });
  it('gathers cloth on the inside of a bend and leaves metal and distance meshes alone', () => {
    const arm = (angle, lod = 3, plate = false) =>
      firstSurface((r) =>
        upperSleeve(
          r,
          [0.2, 1.3, 0],
          [0.2, 1, 0],
          [0.2, 1 - 0.28 * Math.cos(angle), 0.28 * Math.sin(angle)],
          0x673422,
          plate ? 16 : 15,
          lod,
          false,
          plate,
        ),
      );
    const straight = arm(0),
      bent = arm(Math.PI / 2);
    const peak = (row) => Math.max(...row.map((p) => p[2]));
    expect(bent[0]).toEqual(straight[0]);
    expect(bent.length).toBe(straight.length);
    expect(peak(bent[7])).toBeGreaterThan(peak(straight[7]));
    expect(arm(1, 1)).toBeUndefined();
    expect(arm(1, 3, true)).toBeUndefined();
    const knee = (z) =>
      firstSurface((r) =>
        legWear(
          r,
          [0.1, 0.9, 0],
          [0.1, 0.5, 0],
          [0.1, 0.2, z],
          { 4: { name: 'leather leggings' } },
          1,
          2,
          3,
          4,
          false,
          true,
          true,
        ),
      );
    const back = (row) => Math.min(...row.map((v) => v[2]));
    expect(back(knee(-0.3)[4])).toBeLessThan(back(knee(0)[4]));
  });
});
