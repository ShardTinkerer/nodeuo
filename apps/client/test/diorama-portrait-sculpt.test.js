import { describe, expect, it } from 'vitest';
import { drawFigures } from '../src/renderer/diorama-figures.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';

function portrait(options) {
  const g = createGeometry(6000);
  const subject = {
    x: 0,
    y: 0,
    z: 0,
    body: 400,
    serial: 4,
    dir: 4,
    humanoid: true,
    gear: { 11: { name: 'long hair', id: 0x203c } },
    bindSkin: true,
    ...options,
  };
  drawFigures(g, [subject]);
  const mesh = g.finish();
  expect(mesh.limited).toBe(false);
  expect(mesh.data.every(Number.isFinite)).toBe(true);
  return mesh;
}

describe('Near humanoid sculpt', () => {
  it('keeps lid and finger topology stable for offline animation samples', () => {
    for (const body of [400, 401, 605, 606, 666, 667]) {
      const idle = portrait({ body });
      for (const action of ['attack', 'cast', 'hit', 'dodge']) {
        const pose = portrait({ body, action, blink: true, frame: 13, frames: 32 });
        expect(pose.count).toBe(idle.count);
      }
    }
  });
  it('preserves the skin swatch, eye reflection and swept hairstyle at close distance', () => {
    const skin = 0x9a735b;
    const { data, count } = portrait({ color: skin });
    let skinCorners = 0,
      glints = 0;
    for (let i = 0; i < data.length; i += STRIDE) {
      if (data[i + 1] < 1.47) continue;
      if (
        data[i + 8] === 17 &&
        Math.round(data[i + 3] * 255) === 0x9a &&
        Math.round(data[i + 4] * 255) === 0x73 &&
        Math.round(data[i + 5] * 255) === 0x5b
      )
        skinCorners++;
      if (data[i + 8] === 1 && data[i + 3] > 0.97 && data[i + 1] > 1.59 && data[i + 1] < 1.61) glints++;
    }
    expect(skinCorners).toBeGreaterThan(500);
    expect(glints).toBe(6);
    expect(count).toBeGreaterThan(portrait({ compact: true, color: skin }).count);
    expect(count).toBeGreaterThan(portrait({ gear: {}, color: skin }).count);
  });
});
