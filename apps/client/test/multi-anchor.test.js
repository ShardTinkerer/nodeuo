import { afterEach, describe, expect, it, vi } from 'vitest';
import { Container, Texture } from 'pixi.js';
import { assets } from '../src/assets/asset-manager.js';
import { net } from '../src/net/net-client.js';
import { bus } from '../src/core/event-bus.js';
import { world } from '../src/world/world.js';
import { targetManager } from '../src/managers/target-manager.js';
import { MultiGhost } from '../src/renderer/multi-ghost.js';
import { TileRenderer } from '../src/renderer/tile-renderer.js';
import { isVisibleMultiTile } from '../src/shared/tiledata.js';

afterEach(() => vi.restoreAllMocks());

describe('multi anchor graphics', () => {
  it('draws the mast and central deck of ship zero in the world and placement preview', async () => {
    const root = { id: 0x3edd, x: 0, y: 0, z: 0, visible: false };
    const tiles = [
      root,
      { ...root, id: 0x3e4e, x: 1, y: 4 },
      { ...root, id: 0x3eae, y: -4 },
      { ...root, id: 0x3eb2, x: 2 },
      { ...root, id: 0x3eac, y: 1, visible: true },
    ];
    vi.spyOn(assets, 'multiTiles').mockReturnValue(tiles);
    const stage = new Container();
    const renderer = new TileRenderer(stage);
    const preview = new MultiGhost(stage);
    const previous = targetManager.multi;
    const negotiated = net.nodeUONegotiated;
    const origin = { x: 3076, y: 800, z: -5, map: 1 };
    try {
      const mount = vi.spyOn(renderer, '_mountStaticAt').mockResolvedValue(null);
      const ship = { serial: 0x40000001, multiId: 0, ...origin, hue: 0x31 };
      net.nodeUONegotiated = false;
      await renderer._mountItem(ship);
      expect(mount.mock.calls).toEqual([[0x3edd, 3076, 800, -5, 0x31], [0x3eac, 3076, 801, -5, 0x31]]);
      mount.mockClear();
      net.nodeUONegotiated = true;
      await renderer._mountItem(ship);
      expect(mount.mock.calls.map(([id]) => id)).toEqual([0x3edd, 0x3e4e, 0x3eae, 0x3eac]);
      const queue = vi.spyOn(renderer, '_enqueueMount').mockImplementation(() => {});
      const hull = world.ensureItem(ship.serial);
      const plank = world.ensureItem(ship.serial + 1);
      bus.emit('boat:moving', { serial: hull.serial, passengers: [{ serial: plank.serial }] });
      expect(queue.mock.calls).toEqual([[hull], [plank]]);
      const art = vi.spyOn(assets, 'staticTexture').mockResolvedValue(Texture.WHITE);
      targetManager.multi = { multiId: 0 };
      await preview.update(origin);
      expect(art.mock.calls).toEqual([[0x3edd], [0x3eac]]);
      expect(root.visible).toBe(false);
    } finally {
      net.nodeUONegotiated = negotiated;
      world.items.delete(0x40000001);
      world.items.delete(0x40000002);
      targetManager.multi = previous;
      preview.destroy();
      renderer.destroy();
      stage.destroy();
    }
  });

  it('keeps marker IDs, off-centre slots and later hidden components out of the picture', () => {
    const anchor = { visible: false, x: 0, y: 0, z: 0, id: 0x3eac };
    for (const id of [0, 1, 2]) expect(isVisibleMultiTile({ ...anchor, id }, 0)).toBe(false);
    expect(isVisibleMultiTile({ ...anchor, x: 1 }, 0)).toBe(false);
    expect(isVisibleMultiTile(anchor, 1)).toBe(false);
    expect(isVisibleMultiTile(anchor, 0)).toBe(true);
    expect(isVisibleMultiTile({ ...anchor, visible: true }, 0)).toBe(true);
  });
});
