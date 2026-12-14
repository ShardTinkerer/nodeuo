import { describe, expect, it, vi } from 'vitest';
import { ORIGINALS_ACTIVE_CURSOR_ROLES, ORIGINALS_ACTIVE_LIGHTS, ORIGINALS_AUXILIARY_FORMAT, ORIGINALS_AUXILIARY_ROOT,
  loadOriginalsAuxiliary, parseOriginalsAuxiliary } from '../src/assets/originals-auxiliary.js';
import { configurePointLightArt, lightTextureMode, staticLightSpec } from '../src/renderer/light-points.js';

const path = kind => `${ORIGINALS_AUXILIARY_ROOT}${kind}-0123456789abcdef0123.png`;
const frame = { x: 0, y: 0, w: 96, h: 96 };
const cursor = { ...frame, hotspotX: 4, hotspotY: 3 };
const light = { ...frame, radius: 41, peak: 31, polarity: 'emission', role: 'Circle225' };
const payload = () => ({
  schemaVersion: 1, format: ORIGINALS_AUXILIARY_FORMAT,
  cursors: { file: path('cursors'), w: 192, h: 96, scale: 3, cells: { default: cursor } },
  lights: { file: path('lights'), w: 96, h: 96, cells: { 1: light } },
});
const response = value => ({
  ok: true, headers: new Headers({ 'content-type': 'application/json' }), json: async () => value,
});

describe('Originals auxiliary catalog', () => {
  it('accepts only contained cells and known cursor, light and hotspot values', () => {
    const catalog = payload();
    catalog.cursors.cells['walk-n'] = { ...cursor, x: 97 };
    catalog.cursors.cells['target-harmful'] = { ...cursor, hotspotY: 40 };
    catalog.cursors.cells.unknown = { ...cursor, x: 96 };
    catalog.lights.cells[2] = { ...light, role: '' };
    catalog.lights.cells[28] = { ...light, polarity: 'opaque' };
    const parsed = parseOriginalsAuxiliary(catalog);
    expect(Object.keys(parsed.cursors.cells)).toEqual(['default']);
    expect(Object.keys(parsed.lights.cells)).toEqual(['1']);
    expect(ORIGINALS_ACTIVE_CURSOR_ROLES.length).toBe(17);
    expect(ORIGINALS_ACTIVE_LIGHTS).toEqual([1, 2, 6, 28, 29]);
    expect(parseOriginalsAuxiliary({ ...catalog, schemaVersion: 2 })).toBeNull();
    catalog.cursors.file = 'https://example.invalid/cursors.png';
    expect(parseOriginalsAuxiliary(catalog).cursors).toBeNull();
  });

  it('shares one Originals request and avoids requests in either classic mode', async () => {
    const fetcher = vi.fn(async () => response(payload()));
    const manager = { graphicsVersion: 'classic' };
    expect(await loadOriginalsAuxiliary(manager, fetcher)).toBeNull();
    manager.graphicsVersion = 'gfxv2';
    expect(await loadOriginalsAuxiliary(manager, fetcher)).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
    manager.graphicsVersion = 'originals';
    const results = await Promise.all([loadOriginalsAuxiliary(manager, fetcher), loadOriginalsAuxiliary(manager, fetcher)]);
    expect(results[0]).toBe(results[1]);
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(`${ORIGINALS_AUXILIARY_ROOT}index.json`, { cache: 'no-cache' });
    manager.graphicsVersion = 'classic';
    expect(await loadOriginalsAuxiliary(manager, fetcher)).toBeNull();
  });

  it('preserves linked emitters and personal radial lighting without Originals assets', async () => {
    const tiledata = { statics: [null, { flags: 0x00800000, lightIndex: 1 }] };
    const lights = { entries: { 1: { w: 2, h: 2, pixels: 'Hx8fHw==' } } };
    const manager = { graphicsVersion: 'originals', _originalsAuxiliaryPromise: Promise.resolve(null) };
    await configurePointLightArt(tiledata, lights, manager);
    expect(staticLightSpec(1)).toMatchObject({ lightIndex: 1, radius: 1, peak: 31 });
    expect(staticLightSpec(0x0a0c)).toMatchObject({ lightIndex: 2 });
    expect(lightTextureMode(1, true)).toBe('radial');
    expect(lightTextureMode(0)).toBe('radial');
    await configurePointLightArt(null, null, { graphicsVersion: 'classic' });
  });

  it('keeps the brazier lit and blank scrolls dark', () => {
    expect(staticLightSpec(0x0e33)).toMatchObject({ radius: 5, color: 0xffb060 });
    expect(staticLightSpec(0x0e34)).toBeNull();
  });
});
