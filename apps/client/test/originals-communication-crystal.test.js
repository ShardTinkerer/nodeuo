import assert from 'node:assert/strict';
import { test } from 'vitest';
import { isDormantOriginalCommunicationCrystal } from '../src/renderer/originals-communication-crystal.js';

const texture = { width: 17, height: 24, _uoGfxV2File: '/custom/nodeuo-originals/art/dormant-crystal.png' };

test('the dark 17×24 Originals crystal is the only dormant item graphic', () => {
  assert.equal(isDormantOriginalCommunicationCrystal(0x1ed0, 'originals', texture, 0x20), true);
  for (const flags of [0, undefined]) {
    assert.equal(isDormantOriginalCommunicationCrystal(0x1ed0, 'originals', texture, flags), false);
  }
  for (const id of [0x1ecd, 0x1ece, 0x1ecf, 0x1ed1, 0x1ed2, 0x5ed0]) {
    assert.equal(isDormantOriginalCommunicationCrystal(id, 'originals', texture, 0x20), false);
  }
});

test('other modes and fallback art keep the native animation bank', () => {
  for (const mode of ['classic', 'gfxv2']) {
    assert.equal(isDormantOriginalCommunicationCrystal(0x1ed0, mode, texture, 0x20), false);
  }
  for (const art of [
    null,
    { ...texture, height: 23 },
    { ...texture, width: 18 },
    { ...texture, _uoGfxV2File: '/assets/gfxv2/ai4x/hd/static/5ed0.png' },
    { ...texture, _uoGfxV2File: '/custom/gfxv2/static/5ed0.png' },
  ]) {
    assert.equal(isDormantOriginalCommunicationCrystal(0x1ed0, 'originals', art, 0x20), false);
  }
});
