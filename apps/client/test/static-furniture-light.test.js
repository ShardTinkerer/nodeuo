// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { staticLightSpec } from '../src/renderer/light-points.js';

it('keeps the candle bank lit and leaves the adjacent stools and drawers dark', () => {
  for (const id of [0x0a26, 0x0a27, 0x0a28, 0x0a29]) {
    expect(staticLightSpec(id)).toMatchObject({ radius: 3, color: 0xffe0a0 });
  }
  for (const id of [0x0a2a, 0x0a2b, 0x0a2c, 0x0a2d]) {
    expect(staticLightSpec(id)).toBeNull();
  }
});
