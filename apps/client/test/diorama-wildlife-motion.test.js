import { describe, expect, it } from 'vitest';
import { drawBestiary } from '../src/renderer/diorama-bestiary.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { walkingPose } from '../src/renderer/diorama-skeleton.js';

const g = createGeometry(1470);
function sample(actor, pose) {
  g.reset();
  drawBestiary(g, { serial: 1, dir: 4, x: 0, y: 0, z: 0, bindSkin: true, ...actor, ...pose });
  const { count, limited, data } = g.finish();
  expect(limited).toBe(false);
  let high = -Infinity,
    low = Infinity;
  for (let i = 1; i < data.length; i += STRIDE) {
    high = Math.max(high, data[i]);
    low = Math.min(low, data[i]);
  }
  return { count, high, low };
}

describe('Wildlife skin animation', () => {
  const crow = { body: 6, species: 'bird', corvid: true };
  it('keeps the crow on the ground through both zero crossings of a walking step', () => {
    for (const stride of [-0.12, -0.001, 0, 0.001, 0.12]) {
      expect(sample(crow, { stride }).low).toBeCloseTo(0, 3);
    }
    expect(sample(crow, { running: true, stride: 0.12 }).low).toBeGreaterThan(0.06);
  });

  it('keeps vertex counts stable between still, strike and gait samples for skin fitting', () => {
    for (const actor of [
      crow,
      { body: 225, species: 'wolf' },
      { body: 212, species: 'bear' },
      { body: 1426, species: 'cat' },
      { body: 5, species: 'bird' },
    ]) {
      const { count } = sample(actor);
      for (let frame = 0; frame < 8; frame++) {
        const tick = { frame, frames: 8 };
        expect(sample(actor, { ...tick, action: 'attack' }).count).toBe(count);
        for (const running of [false, true]) {
          const stride = walkingPose({ moving: true, x: 0, y: frame / 4 }, 4, running);
          const result = sample(actor, { ...tick, ...stride, running });
          expect(result.count).toBe(count);
          expect(result.high).toBeGreaterThan(result.low);
        }
      }
    }
  });
});
