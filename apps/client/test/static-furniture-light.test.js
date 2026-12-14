// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { staticLightSpec } from '../src/renderer/light-points.js';

it('keeps the lit candle frames bright and the unlit poses, stools and drawers dark', () => {
  for (const id of [0x0a28, 0x0b1a, 0x0b1b, 0x0b1c]) {
    expect(staticLightSpec(id)).toMatchObject({ radius: 3, color: 0xffe0a0 });
  }
  for (const id of [0x0a26, 0x0a27, 0x0a29, 0x0a2a, 0x0a2b, 0x0a2c, 0x0a2d]) {
    expect(staticLightSpec(id)).toBeNull();
  }
});

it('centres each street lamp on its glass and respects the matching unlit graphic', () => {
  for (const [on, offset] of [[0x0b20, -40], [0x0b22, -40], [0x0b24, -43]]) {
    expect(staticLightSpec(on)).toMatchObject({ radius: 5, screenOffsetY: offset });
    expect(staticLightSpec(on + 1)).toBeNull();
  }
});

it('does not illuminate nearby art slots such as fishing weights, scrolls or unlit lanterns', () => {
  for (const id of [0x0a18, 0x0a19, 0x0a1d, 0x0a25, 0x0dcc, 0x0dcf, 0x14f4, 0x14f5, 0x1b7e, 0x1f4e]) {
    expect(staticLightSpec(id)).toBeNull();
  }
});
