import assert from 'node:assert/strict';
import { test } from 'vitest';
import { animatedFireFixtureGeometry, originalsCandleWorkshopLight, originalsFreshGreenLadybugLight, originalsStaticFixtureLight, originalsSwitchableFixtureLight, paperLanternGeometry } from '../src/renderer/originals-static-fixture-light.js';
import { TILE_HALF_H } from '../src/shared/iso.js';
import { FLAG_ANIMATION, FLAG_IMPASSABLE, FLAG_LIGHT_SRC } from '../src/shared/tiledata-flags.js';

const fixture = height => ({ width: 44, height, _uoGfxV2File: '/custom/nodeuo-originals/art/test.png' });

test('eight lit paper lantern pairs use their authored focal height and the existing warm mask', () => {
  for (const [slot, height, rise] of [
    [0x24bb, 41, 25], [0x24bd, 41, 19], [0x24bf, 88, 66], [0x24c1, 110, 84],
    [0x24c3, 110, 84], [0x24c5, 110, 83], [0x24c7, 110, 81], [0x24c9, 29, 16],
  ]) {
    const art = fixture(height);
    const spec = originalsStaticFixtureLight(slot, 'originals', art);
    assert.equal(paperLanternGeometry(slot).rise, rise);
    assert.equal(spec.screenOffsetY, 2 * TILE_HALF_H - rise);
    assert.equal(spec.lightIndex, 2);
    assert.equal(spec.color, 0xffd080);
    assert.equal(originalsStaticFixtureLight(slot + 1, 'originals', art), null);
  }
});

test('fallback art, other graphics modes and mismatched native geometry keep their ordinary lighting', () => {
  const slot = 0x24bd, art = fixture(41);
  for (const mode of ['classic', 'gfxv2']) {
    assert.equal(originalsStaticFixtureLight(slot, mode, art), null);
  }
  for (const texture of [
    null, { ...art, width: 46 }, fixture(40), { ...art, _uoGfxV2File: 'gfxv2/ai4x/hd/static/64bd.png' },
    { ...art, _uoGfxV2File: '/custom/gfxv2/static/64bd.png' },
  ]) {
    assert.equal(originalsStaticFixtureLight(slot, 'originals', texture), null);
  }
});

test('each lit animation bank shares a fixed light profile through all and only its three frames', () => {
  for (const [base, height, rise, radius] of [
    [0x09fd, 44, 29, 3], [0x0a02, 44, 29, 3], [0x0b1d, 44, 32, 4], [0x0b26, 96, 80, 5],
  ]) {
    for (const graphic of [base, base + 1, base + 2]) {
      assert.deepEqual(animatedFireFixtureGeometry(graphic), { height, rise, radius });
      assert.deepEqual(originalsStaticFixtureLight(graphic, 'originals', fixture(height)), {
        radius, color: 0xffd080, lightIndex: 2, flicker: 0.035, screenOffsetY: 2 * TILE_HALF_H - rise,
      });
      assert.equal(originalsStaticFixtureLight(graphic, 'gfxv2', fixture(height)), null);
    }
  }
  for (const id of [0x09fb, 0x09fc, 0x0a00, 0x0a01, 0x0b1c, 0x0b20, 0x0b25, 0x0b29]) {
    assert.equal(originalsStaticFixtureLight(id, 'originals', fixture(44)), null);
  }
});

test('all nine authored workshop candle phases bind the native mask on both map and item paths', () => {
  const nativeLit = FLAG_ANIMATION | FLAG_LIGHT_SRC;
  for (const [base, height, rise] of [[0x142c, 37, 30], [0x1430, 33, 27], [0x1434, 36, 30]]) {
    const art = fixture(height);
    const expected = { radius: 2, color: 0xffd080, lightIndex: 2, flicker: 0.035,
      screenOffsetY: 2 * TILE_HALF_H - rise };
    for (const id of [base, base + 1, base + 2]) {
      assert.deepEqual(originalsStaticFixtureLight(id, 'originals', art, nativeLit), expected);
      assert.deepEqual(originalsCandleWorkshopLight(id, 'originals', art, nativeLit), expected);
      assert.equal(originalsCandleWorkshopLight(id, 'originals', art, FLAG_ANIMATION), null);
      assert.equal(originalsCandleWorkshopLight(id, 'originals', fixture(height - 1), nativeLit), null);
      assert.equal(originalsCandleWorkshopLight(id, 'originals', { ...art, _uoGfxV2File: 'gfxv2/static/542c.png' }, nativeLit), null);
      for (const mode of ['classic', 'gfxv2']) assert.equal(originalsCandleWorkshopLight(id, mode, art, nativeLit), null);
    }
    assert.equal(originalsStaticFixtureLight(base + 3, 'originals', art, nativeLit), null);
  }
  assert.equal(originalsCandleWorkshopLight(0x24bb, 'originals', fixture(41), nativeLit), null);
  assert.equal(originalsCandleWorkshopLight(0x09fd, 'originals', fixture(44), nativeLit), null);
});

test('only the authored mapped lighthouse burner frames emit the existing warm mask', () => {
  const art = { ...fixture(133), width: 133 };
  const flags = FLAG_ANIMATION | FLAG_LIGHT_SRC;
  const expected = { radius: 6, color: 0xffd080, lightIndex: 2, flicker: 0.035,
    screenOffsetY: 2 * TILE_HALF_H - 47 };
  for (const id of [0x1ad0, 0x1ad1, 0x1ad2]) {
    assert.deepEqual(originalsStaticFixtureLight(id, 'originals', art, flags), expected);
    assert.equal(originalsStaticFixtureLight(id, 'originals', art, FLAG_ANIMATION), null);
    assert.equal(originalsStaticFixtureLight(id, 'originals', { ...art, width: 132 }, flags), null);
    assert.equal(originalsStaticFixtureLight(id, 'originals', { ...art, height: 132 }, flags), null);
    assert.equal(originalsStaticFixtureLight(id, 'originals', { ...art, _uoGfxV2File: 'gfxv2/static/5ad0.png' }, flags), null);
    for (const mode of ['classic', 'gfxv2']) assert.equal(originalsStaticFixtureLight(id, mode, art, flags), null);
  }
  for (const id of [0x1acf, 0x1ad3, 0x4724, 0x472d]) {
    assert.equal(originalsStaticFixtureLight(id, 'originals', art, flags), null);
  }
});

test('authored street lamps align light with the glass and suppress only their canonical off states', () => {
  for (const [on, width, height] of [[0x0b20, 22, 100], [0x0b22, 22, 100], [0x0b24, 26, 103]]) {
    const off = on + 1, authored = { ...fixture(height), width };
    assert.deepEqual(originalsSwitchableFixtureLight(on, 'originals', authored, FLAG_LIGHT_SRC), {
      radius: 5, color: 0xffd080, lightIndex: 2, flicker: 0.035,
      screenOffsetY: 2 * TILE_HALF_H - height + 16,
    });
    assert.equal(originalsSwitchableFixtureLight(off, 'originals', authored, 0), null);
    assert.equal(originalsSwitchableFixtureLight(on, 'originals', authored, 0), undefined);
    assert.equal(originalsSwitchableFixtureLight(off, 'originals', authored, FLAG_LIGHT_SRC), undefined);
    for (const actual of [
      { ...authored, width: width + 1 }, { ...authored, height: height - 1 },
      { ...authored, _uoGfxV2File: 'gfxv2/static/fallback.png' },
    ]) assert.equal(originalsSwitchableFixtureLight(off, 'originals', actual, 0), undefined);
    for (const mode of ['classic', 'gfxv2']) {
      assert.equal(originalsSwitchableFixtureLight(on, mode, authored, FLAG_LIGHT_SRC), undefined);
      assert.equal(originalsSwitchableFixtureLight(off, mode, authored, 0), undefined);
    }
    assert.equal(originalsSwitchableFixtureLight(0x0b1f, 'originals', authored, FLAG_LIGHT_SRC), undefined);
    assert.equal(originalsSwitchableFixtureLight(0x0b26, 'originals', authored, FLAG_LIGHT_SRC), undefined);
  }
});

test('only the exact authored tabletop candelabrum off pose suppresses the fallback lamp', () => {
  const offGraphic = 0x0a27;
  const offFlags = FLAG_IMPASSABLE;
  const authored = {
    ...fixture(42),
    _uoGfxV2File: '/custom/nodeuo-originals/art/729097fbc8e71695bfee20091ef912e7f17df1932bd9e7e9dd6bdd3527ae6d9a.png',
  };
  assert.equal(originalsSwitchableFixtureLight(offGraphic, 'originals', authored, offFlags), null);
  for (const mode of ['classic', 'gfxv2']) {
    assert.equal(originalsSwitchableFixtureLight(offGraphic, mode, authored, offFlags), undefined);
  }
  for (const texture of [fixture(42), { ...authored, height: 44 }, { ...authored, width: 45 },
    { ...authored, _uoGfxV2File: 'gfxv2/ai4x/hd/static/4a27.png' }]) {
    assert.equal(originalsSwitchableFixtureLight(offGraphic, 'originals', texture, offFlags), undefined);
  }
  for (const flags of [0, offFlags | FLAG_LIGHT_SRC, offFlags | FLAG_ANIMATION]) {
    assert.equal(originalsSwitchableFixtureLight(offGraphic, 'originals', authored, flags), undefined);
  }
  for (const id of [0x0a26, 0x0a28, 0x0a29, 0x0b1d, 0x0b1e, 0x0b1f, 0x0dea]) {
    assert.equal(originalsSwitchableFixtureLight(id, 'originals', authored, offFlags), undefined);
  }
});

test('the authored Fresh Green Ladybug lights use native baked and loose masks for both facings', () => {
  for (const [id, height, rise] of [[0x2d02, 38, 24], [0x2d04, 39, 26]]) {
    const art = { ...fixture(height), width: 45 };
    const screenOffsetY = 2 * TILE_HALF_H - rise;
    const palette = { color: 0xc5ed9a, screenOffsetY };
    assert.deepEqual(originalsStaticFixtureLight(id, 'originals', art, FLAG_LIGHT_SRC), {
      ...palette, radius: 300 / (4 * TILE_HALF_H), lightIndex: 29,
    });
    assert.deepEqual(originalsFreshGreenLadybugLight(id, 'originals', art, FLAG_LIGHT_SRC, true), {
      ...palette, radius: 225 / (4 * TILE_HALF_H), lightIndex: 1,
    });
    for (const dynamic of [false, true]) {
      const resolve = (item, mode, texture, flags = FLAG_LIGHT_SRC) =>
        originalsFreshGreenLadybugLight(item, mode, texture, flags, dynamic);
      assert.equal(resolve(id, 'originals', art, 0), null);
      assert.equal(resolve(id, 'originals', { ...art, width: 44 }), null);
      assert.equal(resolve(id, 'originals', { ...art, height: height - 1 }), null);
      assert.equal(resolve(id, 'originals', { ...art, _uoGfxV2File: 'gfxv2/static/fallback.png' }), null);
      assert.equal(resolve(id, 'classic', art), null);
      assert.equal(resolve(id, 'gfxv2', art), null);
      for (const off of [0x2d00, 0x2d01, 0x2d03, 0x2d05]) assert.equal(resolve(off, 'originals', art), null);
    }
  }
});

test('only the exact authored baked East torch uses its native Circle300 mask', () => {
  const id = 0x088c, art = { ...fixture(83), width: 46 };
  assert.deepEqual(originalsStaticFixtureLight(id, 'originals', art, FLAG_LIGHT_SRC), {
    radius: 300 / (4 * TILE_HALF_H), color: 0xffd080, lightIndex: 29, flicker: 0.035,
    screenOffsetY: 2 * TILE_HALF_H - 78,
  });
  assert.equal(originalsStaticFixtureLight(id, 'originals', art, FLAG_ANIMATION), null);
  for (const mode of ['classic', 'gfxv2']) assert.equal(originalsStaticFixtureLight(id, mode, art, FLAG_LIGHT_SRC), null);
  for (const texture of [
    { ...art, width: 45 }, { ...art, height: 84 }, { ...art, _uoGfxV2File: 'gfxv2/static/488c.png' },
  ]) assert.equal(originalsStaticFixtureLight(id, 'originals', texture, FLAG_LIGHT_SRC), null);
  for (const neighbor of [0x088b, 0x088d]) assert.equal(originalsStaticFixtureLight(neighbor, 'originals', art, FLAG_LIGHT_SRC), null);
});
