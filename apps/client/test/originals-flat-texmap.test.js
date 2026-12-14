// @vitest-environment happy-dom
import { ImageSource, Sprite, Texture } from 'pixi.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assets } from '../src/assets/asset-manager.js';
import { ChunkVisual } from '../src/renderer/chunk-visual.js';
import { depthKey, LAYER_LAND, TILE_W, Z_STEP } from '../src/renderer/iso.js';
import { releaseLandMesh, releaseSprite } from '../src/renderer/sprite-pool.js';

const id = 0x083d, x = 1105, y = 3136, z = -43;
const originalPath = '/custom/nodeuo-originals/art/texmap/bog-grass.png';

describe('Originals texmap-only flat terrain', () => {
  const mounted = [];
  let previous, texture, textureLoader;
  const mount = async () => {
    const visual = await ChunkVisual.prototype._mountLandSprite.call({}, id, x, y, z);
    mounted.push(visual);
    return visual;
  };

  beforeEach(() => {
    previous = [assets.graphicsVersion, assets.tiledata, assets.texmapAtlas];
    assets.graphicsVersion = 'originals';
    assets.tiledata = { land: { [id]: { name: 'NoName', flags: 0, texId: id } } };
    assets.texmapAtlas = { tiles: { [id]: {} } };
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    texture = new Texture({ source: new ImageSource({ resource: canvas, resolution: 4 }) });
    texture._uoGfxV2File = originalPath;
    vi.spyOn(assets, 'landAt').mockReturnValue({ id, z });
    vi.spyOn(assets, 'landTextureSync').mockReturnValue(null);
    vi.spyOn(assets, 'landTexture').mockResolvedValue(null);
    textureLoader = vi.spyOn(assets, 'texmapTexture').mockResolvedValue(texture);
  });

  afterEach(() => {
    for (const visual of mounted.splice(0)) {
      if (visual instanceof Sprite) releaseSprite(visual);
      else if (visual._uoLandMeshPool) releaseLandMesh(visual);
      else visual.destroy();
    }
    texture.destroy(true);
    [assets.graphicsVersion, assets.tiledata, assets.texmapAtlas] = previous;
    vi.restoreAllMocks();
  });

  it('mounts the authored texmap on a full diamond at the existing flat height and depth', async () => {
    const visual = await mount();
    expect(textureLoader).toHaveBeenCalledExactlyOnceWith(id);
    expect(visual.texture).toBe(texture);
    expect(visual._uoLandTextureMode).toBe('flat-texmap');
    expect(visual._uoLandCornerDelta).toBe(0);
    expect(visual._worldZ).toBe(z);
    expect(visual.zIndex).toBe(depthKey(x, y, z, LAYER_LAND) - 1);
    const positions = [...visual.geometry.getBuffer('aPosition').data];
    const ordinals = positions.filter((_, i) => i % 2 !== 0);
    expect(Math.min(...ordinals)).toBe(-z * Z_STEP);
    expect(Math.max(...ordinals) - Math.min(...ordinals)).toBe(TILE_W);
  });

  it('keeps existing flat land sprites ahead of texmap fallback', async () => {
    vi.mocked(assets.landTexture).mockResolvedValue(texture);
    expect(await mount()).toBeInstanceOf(Sprite);
    expect(textureLoader).not.toHaveBeenCalled();
  });

  it.each(['classic', 'gfxv2'])('continues to use the existing flat fallback in %s', async (mode) => {
    assets.graphicsVersion = mode;
    expect((await mount())._uoKind).toBe('land-fallback');
    expect(textureLoader).not.toHaveBeenCalled();
  });

  it('preserves the procedural fallback if the texmap is unauthored', async () => {
    texture._uoGfxV2File = 'gfxv2/ai4x/hd/texmap/83d.png';
    expect((await mount())._uoKind).toBe('land-fallback');
  });

  it('preserves the existing steep-terrain branch', async () => {
    vi.mocked(assets.landAt).mockImplementation((wx, wy) => ({ id, z: wx > x && wy === y ? z + 12 : z }));
    const visual = await mount();
    expect(visual._uoLandTextureMode).toBe('texmap');
    expect(visual._uoLandCornerDelta).toBe(12);
  });

  it.each([0, 1, 2])('leaves reserved land graphic %s out of the world', async (reserved) => {
    expect(await ChunkVisual.prototype._mountLandSprite.call({}, reserved, x, y, z)).toBe(null);
    expect(assets.landTexture).not.toHaveBeenCalled();
    expect(textureLoader).not.toHaveBeenCalled();
  });
});
