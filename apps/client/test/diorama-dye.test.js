import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { bodyFinish, swatch, dyePaint, liveDye } from '../src/renderer/diorama-dye.js';
import { bindEquipment, drawHandOverride } from '../src/renderer/diorama-hand-model.js';
import { normalizeRigMesh, simplifyRigMesh } from '../src/shared/model-rig.js';
import { skinBuffers, SKIN_STRIDE } from '../src/renderer/diorama-rig-packet.js';
import { drawModel } from '../src/renderer/diorama-model-kit.js';
import { createGeometry } from '../src/renderer/diorama-geometry.js';
import { FLAG_PARTIAL_HUE } from '../src/shared/tiledata-flags.js';

const read = (file) => readFileSync(new URL('../public/client-rigs/anatomy/' + file, import.meta.url));
const index = JSON.parse(read('index.json'));
function load(key) {
  const entry = index.entries.find((e) => e.aliases.includes(key));
  return JSON.parse(gunzipSync(read(entry.asset + '.rig')));
}
const book = {
  id: 0xefa,
  kind: 'art',
  shape: 'glb',
  material: 'iron',
  color: '#ca3434',
  yaw: 0,
  scale: 1,
  lift: 0,
  mesh: { vertices: [0, 0, 0, 10000, 0, 0, 0, 10000, 0], faces: [0, 1, 2, 0xffffff] },
};
describe('3D hue sampling and application', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('samples the actual palette once, stripping flags and respecting a black row', () => {
    const pixels = new Uint8ClampedArray(32 * 2 * 4);
    pixels.set([0, 47, 193, 255], 24 * 4);
    const getImageData = vi.fn(() => ({ data: pixels }));
    vi.stubGlobal('document', {
      createElement: () => ({ getContext: () => ({ drawImage() {}, getImageData }) }),
    });
    const assets = {
      huesTexture: { source: { resource: { width: 32, height: 2 } } },
      huesMeta: { hues: [{ tableEnd: 0x7fff }, { tableEnd: 1234 }] },
    };
    expect(swatch(assets, 0)).toBeUndefined();
    expect(swatch(assets, 0xc001)).toBe(0x002fc1);
    expect(swatch(assets, 2)).toBe(0);
    expect(swatch(assets, 3)).toBeUndefined();
    expect(getImageData).toHaveBeenCalledTimes(1);
  });
  it('replaces opposing colors, keeps trim and allows metallic creatures to take a dye', () => {
    const blue = 0x0000ff;
    expect(dyePaint(0xff0000, blue) & 255).toBeGreaterThan(200);
    expect(dyePaint(0xff0000, blue, true)).toBe(0xff0000);
    expect(dyePaint(0x888888, blue, true)).not.toBe(0x888888);
    for (const surface of [0, 1, 3, 16, 17, 18])
      expect(dyePaint(0xefaa78, blue, false, surface, 26)).toBe(0xefaa78);
    const elemental = load('acid-elemental');
    expect(bodyFinish(elemental)).toBe(16);
    expect(dyePaint(0x7a7341, blue, false, 16, 16)).not.toBe(0x7a7341);
    expect(liveDye({ variant: 'hue' }, { hue: 1, color: blue })).toBeUndefined();
    expect(liveDye({}, { hue: 0x8001, color: 0 })).toBe(0);
  });
  it('uses the same color on a carried or dropped override, including a partial hue', () => {
    const item = { id: book.id, hue: 89, color: 0x29b5c6 };
    const worn = { id: 5, hue: 89, color: item.color };
    const actor = { humanoid: true, gear: { 1: item, 5: worn } };
    const catalogue = {
      equipment: new Map([[book.id, book]]),
      outfit: new Map([[5, { color: '#ffae11', material: 'leather' }]]),
    };
    bindEquipment(actor, catalogue);
    expect(worn).toMatchObject({ color: item.color, surface: 37 });
    const tri = vi.fn();
    drawHandOverride({ tri }, [0, 0, 0], item);
    const paint = tri.mock.calls[0][3];
    expect(paint).toBe(dyePaint(0xffffff, item.color));
    const g = createGeometry(8);
    drawModel(g, book, { ...item, x: 0, y: 0, z: 0, flags: FLAG_PARTIAL_HUE });
    expect([...g.finish().data.slice(3, 6)].map((n) => Math.round(255 * n))).toEqual([
      paint >> 16,
      (paint >> 8) & 255,
      paint & 255,
    ]);
    bindEquipment(actor, null);
    expect(worn.color).toBe(item.color);
    expect(worn.surface).toBeUndefined();
    expect(drawHandOverride({ tri }, [0, 0, 0], item)).toBe(false);
  });
  it('keeps face materials and vertex shading aligned at both detail levels', () => {
    const original = load('crimson-dragon');
    const mesh = normalizeRigMesh(original);
    for (const m of [mesh, simplifyRigMesh(mesh)]) {
      expect(m.rig.surfaces).toHaveLength(m.faces.length / 4);
      expect(m.rig.occlusion).toHaveLength(m.vertices.length / 3);
      expect(Math.min(...m.rig.occlusion)).toBeLessThan(251);
      const { data, indices } = skinBuffers(m);
      let mismatch = 0;
      for (let i = 0; i < indices.length; i++)
        if (data[indices[i] * SKIN_STRIDE + 19] !== m.rig.surfaces[Math.floor(i / 3)]) mismatch++;
      expect(mismatch).toBe(0);
    }
    original.rig.surfaces[0] = 2;
    expect(() => normalizeRigMesh(original)).toThrow(/surface/);
  });
});
