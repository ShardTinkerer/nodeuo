import { describe, expect, it, vi } from 'vitest';
import { assets } from '../src/assets/asset-manager.js';
import { TileRenderer } from '../src/renderer/tile-renderer.js';
import { FLAG_INTERNAL, FLAG_PARTIAL_HUE } from '../src/shared/tiledata-flags.js';

const firstMarker = 0x95f6;
const secondMarker = 0x95f7;
const deck = 0x95fa;
const water = 0x55f6;
const markers = [firstMarker, secondMarker, deck, water];

async function mount(graphicsVersion, multiId, changedMarker = {}) {
  const oldVersion = assets.graphicsVersion;
  const oldTiledata = assets.tiledata;
  const marker = { flags: FLAG_INTERNAL | FLAG_PARTIAL_HUE, flagsHi: 2, height: 0, name: 'NoName' };
  const nativeParts = markers.map((id, y) => ({ id, x: -11, y, z: 0, visible: true }));
  const multiTiles = vi.spyOn(assets, 'multiTiles').mockReturnValue(nativeParts);
  const renderer = Object.assign(Object.create(TileRenderer.prototype), {
    items: new Map(),
    _deleteDynamicTalls: vi.fn(),
    _mountStaticAt: vi.fn(async () => ({})),
    _playItemSpawnShimmer: vi.fn(),
    _classifyTall: vi.fn(),
  });
  try {
    assets.graphicsVersion = graphicsVersion;
    assets.tiledata = { statics: {
      [firstMarker]: { ...marker, ...changedMarker },
      [secondMarker]: marker,
      [deck]: { flags: 0, name: 'Tokuno hull', height: 7 },
      [water]: { flags: 0, name: 'water', height: 0 },
    } };
    await renderer._mountItem({ serial: 0x407b9700, multiId, x: 20, y: 50, z: 3, hue: 0 });
    expect(nativeParts.map(p => p.id)).toEqual(markers);
    return renderer._mountStaticAt.mock.calls;
  } finally {
    multiTiles.mockRestore();
    assets.graphicsVersion = oldVersion;
    assets.tiledata = oldTiledata;
  }
}

describe('Tokuno internal multi markers', () => {
  it('omits both exact reserved slots from Originals while retaining neighboring hull and water art', async () => {
    expect(await mount('originals', 0x39)).toEqual([[deck, 9, 52, 3, 0], [water, 9, 53, 3, 0]]);
  });

  it('preserves other graphics modes, multis, and changed tile metadata', async () => {
    for (const [mode, multi] of [['classic', 0x39], ['gfxv2', 0x39], ['originals', 0x38]]) {
      expect((await mount(mode, multi)).map(call => call[0])).toEqual(markers);
    }
    expect((await mount('originals', 0x39, { name: 'Ship reinforcement' })).map(call => call[0]))
      .toEqual([firstMarker, deck, water]);
  });
});
