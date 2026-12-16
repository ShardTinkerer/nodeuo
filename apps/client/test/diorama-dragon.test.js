import { describe, expect, it } from 'vitest';
import { drawBestiary } from '../src/renderer/diorama-bestiary.js';
import { bodyFamilies } from '../src/renderer/diorama-species.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { walkingPose } from '../src/renderer/diorama-skeleton.js';

const reptiles = [
  ...bodyFamilies.dragon,
  ...bodyFamilies.dinosaur,
  ...bodyFamilies.turtle,
  ...bodyFamilies.pterosaur,
  90,
  150,
];

describe('Reptile articulation', () => {
  it('retains the same triangle stream through the native rig poses above the ground', () => {
    const g = createGeometry(3200);
    for (const body of reptiles) {
      let count;
      let min = Infinity;
      for (const [action, frame] of [
        [undefined, 0],
        [undefined, 23],
        ['run', 5],
        ['walk', 26],
        ['attack', 8],
        ['attack', 16],
        ['hit', 11],
        ['cast', 20],
      ]) {
        const moving = action === 'run' || action === 'walk';
        const gait = walkingPose({ moving, x: 0, y: frame / 16 }, 4, action === 'run');
        g.reset();
        drawBestiary(g, {
          body,
          x: 0,
          y: 0,
          z: 0,
          dir: 4,
          serial: 1,
          frame,
          frames: 32,
          bindSkin: true,
          ...gait,
          action: moving ? undefined : action,
        });
        const mesh = g.finish();
        count ??= mesh.count;
        expect(mesh.count, String(body)).toBe(count);
        expect(mesh.limited, String(body)).toBe(false);
        for (let i = 0; i < mesh.data.length; i += STRIDE) {
          const finiteXZ = Number.isFinite(mesh.data[i] + mesh.data[i + 2]);
          min = Math.min(min, finiteXZ ? mesh.data[i + 1] : NaN);
        }
      }
      expect(min, String(body)).toBeGreaterThanOrEqual(-1e-5);
    }
  });

  it('keeps the largest flared wing and crest within the real-time budget', () => {
    for (const low of [false, true]) {
      const g = createGeometry(low ? 660 : 1470);
      for (const body of bodyFamilies.dragon) {
        g.reset();
        drawBestiary(
          g,
          { body, dir: 4, x: 0, y: 0, z: 0, enrage: 3, action: 'attack', frame: 4, frames: 8 },
          low,
        );
        expect(g.finish().limited, String(body)).toBe(false);
      }
    }
  });
});
