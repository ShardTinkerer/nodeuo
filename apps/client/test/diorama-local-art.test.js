import { describe, expect, it, vi, afterEach } from 'vitest';
import { fetchJsonOptional } from '../src/assets/asset-fetch.js';
import { localArtSheets, reliefSheet, texmapPlan } from '../src/renderer/diorama-local-art.js';
import { bindMaterials, upgradeMaterials } from '../src/renderer/diorama-materials.js';

vi.mock('../src/assets/asset-fetch.js', () => ({ fetchJsonOptional: vi.fn() }));

const tile = { u: 1, v: 2, w: 64, h: 64, page: 2 };
const manifest = {
  pageCount: 3,
  atlasW: 128,
  atlasH: 128,
  tiles: { 3: tile, 0x406: tile, 0x436: tile, 0x47e: tile, 0x43a: tile, 0x4eb: tile },
};
function pixels(n) {
  const data = new Uint8ClampedArray(n * n * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = data[i + 1] = data[i + 2] = i % 8 ? 60 : 180;
    data[i + 3] = 255;
  }
  return data;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('Local diorama material sources', () => {
  it('shares replacement decodes, falls back layer by layer and never bleeds Originals into Classic', async () => {
    const manager = {
      index: { updatedAt: 1 },
      resolve: vi.fn(async (path) =>
        path.includes('/04') && /040[67]/.test(path)
          ? { w: 64, h: 64, scale: 4, file: '/custom/nodeuo-originals/art/map.png' }
          : { w: 64, h: 64, scale: 4, file: 'https://remote.invalid/path.png' },
      ),
    };
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', async () => ({ width: 256, height: 256, close }));
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('tile', { headers: { 'Content-Type': 'image/png' } })),
    );
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ({
          clearRect() {},
          drawImage() {},
          getImageData() {
            return { data: pixels(4) };
          },
        }),
      }),
    });
    const sheets = Array.from({ length: 10 }, () => new Uint8Array(64));
    const selected = () => localArtSheets(sheets, 4, null, manifest, manager);
    const result = await selected();
    expect(result.map((r) => r.original)).toEqual([true, false, false, false, false, false]);
    expect(await selected()).toBe(result);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      '/custom/nodeuo-originals/art/map.png',
      '/assets/texmap-atlas-02.png',
    ]);
    expect(close).toHaveBeenCalledTimes(2);
    expect((await localArtSheets(sheets, 4, null, manifest)).some((l) => l.original)).toBe(false);
    manager.index.updatedAt = 2;
    expect(await selected()).not.toBe(result);
  });
  it('uses the single best page and rejects invalid regions and unexpected paths', () => {
    const plan = texmapPlan({
      ...manifest,
      tiles: {
        ...manifest.tiles,
        0x407: { ...tile, page: 0 },
        0x408: { ...tile, page: '../../other' },
        0x409: { ...tile, u: 99 },
      },
    });
    expect(plan.page).toBe(2);
    expect([...plan.layers.keys()]).toEqual([1, 2, 3, 4, 5, 6]);
    expect(plan.layers.get(1).tiles).toEqual([tile]);
    expect(texmapPlan({})).toBeUndefined();
  });

  it('keeps the source intact and rejects empty, cutout or flat texture data', () => {
    const raw = pixels(2),
      base = new Uint8Array(16).fill(160);
    const sheet = reliefSheet(raw, base, 3);
    expect(sheet[0]).toBeGreaterThan(sheet[4]);
    expect(sheet[1]).toBeGreaterThan(sheet[5]);
    expect(sheet[3]).toBe(255);
    expect(reliefSheet(raw, base, 3)).toEqual(sheet);
    expect(raw).toEqual(pixels(2));
    expect(base.every((v) => v === 160)).toBe(true);
    expect(reliefSheet(new Uint8Array(16).fill(255), base, 1)).toBeNull();
    raw[3] = 0;
    expect(reliefSheet(raw, base, 1)).toBeNull();
    expect(reliefSheet(new Uint8Array(), base, 2)).toBeNull();
  });

  it('closes the bitmap and skips uploads when the preview is closed while decoding', async () => {
    const controller = new AbortController();
    const close = vi.fn();
    fetchJsonOptional.mockResolvedValue(manifest);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('tile', { headers: { 'Content-Type': 'image/png' } })),
    );
    vi.stubGlobal('createImageBitmap', async () => {
      controller.abort();
      return { close };
    });
    expect(await localArtSheets([], 2, controller.signal)).toEqual([]);
    expect(close).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledWith('/assets/texmap-atlas-02.png', {
      mode: 'same-origin',
      signal: controller.signal,
    });
  });

  it('preserves fallback sheets with missing assets and restores GL state after upgrading once', async () => {
    const bitmap = { close: vi.fn() },
      tex = {},
      previous = { other: true };
    const ctx = {
      getImageData: () => ({ data: pixels(256) }),
      beginPath() {},
      roundRect() {},
      fill() {},
      stroke() {},
      moveTo() {},
      lineTo() {},
      fillRect() {},
      quadraticCurveTo() {},
      clearRect() {},
      drawImage() {},
    };
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) });
    vi.stubGlobal('createImageBitmap', async () => bitmap);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('tile', { headers: { 'Content-Type': 'image/png' } })),
    );
    const gl = {
      TEXTURE_2D_ARRAY: 5,
      createTexture: () => tex,
      activeTexture() {},
      texStorage3D() {},
      texParameteri() {},
      bindTexture: vi.fn(),
      texSubImage3D: vi.fn(),
      generateMipmap: vi.fn(),
      getParameter: () => previous,
      isContextLost: () => false,
      isTexture: (t) => t === tex,
    };
    const signal = new AbortController().signal;
    expect(bindMaterials(gl)).toBe(tex);
    expect(gl.texSubImage3D).toHaveBeenCalledTimes(10);
    gl.texSubImage3D.mockClear();
    fetchJsonOptional.mockResolvedValueOnce(null).mockResolvedValue(manifest);
    expect(await upgradeMaterials(gl, tex, signal)).toBe(0);
    expect(gl.texSubImage3D).not.toHaveBeenCalled();
    expect(await upgradeMaterials(gl, tex, signal)).toBe(6);
    expect(gl.texSubImage3D.mock.calls.map((args) => args[4])).toEqual([1, 2, 3, 4, 5, 6]);
    expect(gl.generateMipmap).toHaveBeenCalledTimes(2);
    expect(gl.bindTexture).toHaveBeenLastCalledWith(gl.TEXTURE_2D_ARRAY, previous);
    expect(bitmap.close).toHaveBeenCalledOnce();
    expect(await upgradeMaterials(gl, tex, signal)).toBe(6);
    expect(fetch).toHaveBeenCalledOnce();
    expect(await upgradeMaterials(gl, {}, signal)).toBe(0);
  });
});
