import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { modelRoutes } from '../src/admin/model-catalogue.js';
import { importGlb } from '../src/admin/model-glb.js';
import { modelStudioBundle } from '../src/admin/script-studio/bundle.js';

const tmp = [];
afterEach(() => {
  vi.unstubAllEnvs();
  for (const file of tmp.splice(0)) fs.rmSync(file, { recursive: true, force: true });
});
const lamp = {
  kind: 'art',
  id: 0xb20,
  shape: 'beacon',
  material: 'iron',
  color: '#abcdef',
  scale: 1,
  yaw: 0,
  lift: 0,
};
function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nodeuo-models-'));
  tmp.push(root);
  const [get, put] = modelRoutes({ clientRoot: root, saveDir: root });
  return {
    root,
    get: () => get.run(),
    save: (revision, ...entries) => put.run({ body: { revision, data: { schema: 1, entries } } }),
  };
}
describe('3D Studio publication', () => {
  it('keeps the shared client catalogue read-only for a GM Land child', () => {
    vi.stubEnv('UO_LAB_CHILD', '1');
    const { get, save } = fixture();
    expect(get().readOnly).toBe(true);
    expect(save(get().revision, lamp).error).toMatch(/read only/);
    expect(get().data.entries).toEqual([]);
  });
  it('uses the game renderer offline with no missing dynamic imports', async () => {
    const result = await modelStudioBundle();
    expect(result.code.toString()).toContain('/api/studio/client-models');
    expect(result.code.toString()).toContain('webgl2');
    expect(await modelStudioBundle()).toBe(result);
  });
  it('normalizes the exact model format, prevents stale saves and always permits a valid reset', () => {
    const { root, get, save } = fixture();
    const first = get();
    expect(first.data.entries).toEqual([]);
    const stored = save(first.revision, { ...lamp, script: 'forbidden', name: 'test' });
    expect(stored.ok).toBe(true);
    expect(get().data.entries).toEqual([lamp]);
    expect(save(first.revision).conflict).toBe(true);
    expect(save(stored.revision, { ...lamp, material: 'unknown' }).error).toMatch(/material/);
    expect(get().revision).toBe(stored.revision);
    expect(save(stored.revision).ok).toBe(true);
    expect(get().data.entries).toEqual([]);
    expect(fs.readdirSync(path.join(root, 'client-model-backups'))).toHaveLength(1);
  });
  it('refreshes only the managed build and does not erase malformed local data', () => {
    const { root, get, save } = fixture();
    const build = path.join(root, 'dist');
    fs.mkdirSync(build);
    fs.writeFileSync(
      path.join(build, '.nodeuo-public-assets.json'),
      JSON.stringify({ schema: 1, files: { 'client-models.json': 'snapshot' } }),
    );
    fs.writeFileSync(path.join(build, 'client-models.json'), '{}');
    fs.writeFileSync(path.join(build, 'client-models.json.gz'), '');
    const stored = save(get().revision, lamp);
    expect(stored.dist.updated).toBe(true);
    expect(JSON.parse(fs.readFileSync(path.join(build, 'client-models.json'))).entries).toEqual([lamp]);
    expect(fs.statSync(path.join(build, 'client-models.json.gz')).size).toBeGreaterThan(0);
    const file = path.join(root, 'public', 'client-models.json');
    fs.writeFileSync(file, 'broken');
    expect(save(stored.revision).error).toBeTruthy();
    expect(fs.readFileSync(file, 'utf8')).toBe('broken');
  });
});
function glb(edit = () => {}) {
  const payload = new ArrayBuffer(44);
  new Float32Array(payload, 0, 9).set([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  new Uint16Array(payload, 36, 3).set([0, 1, 2]);
  const data = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [
      { children: [1], translation: [3, 2, 4] },
      { mesh: 0, scale: [2, 1, 1] },
    ],
    buffers: [{ byteLength: 42 }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36 },
      { buffer: 0, byteOffset: 36, byteLength: 6 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, type: 'VEC3', count: 3 },
      { bufferView: 1, componentType: 5123, type: 'SCALAR', count: 3 },
    ],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 0, 0, 1] } }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
  };
  edit(data, payload);
  const json = JSON.stringify(data);
  const size = Math.ceil(json.length / 4) * 4;
  const bytes = new ArrayBuffer(size + 28 + payload.byteLength);
  new Uint32Array(bytes, 0, 5).set([0x46546c67, 2, bytes.byteLength, size, 0x4e4f534a]);
  new Uint8Array(bytes, 20, size).set(new TextEncoder().encode(json.padEnd(size)));
  new Uint32Array(bytes, size + 20, 2).set([payload.byteLength, 0x004e4942]);
  new Uint8Array(bytes, size + 28).set(new Uint8Array(payload));
  return bytes;
}
describe('local GLB 2.0 import', () => {
  it('bakes transforms, indices and base colours into a normalized, grounded mesh', () => {
    const mesh = importGlb(glb());
    expect(mesh.vertices).toEqual([-5000, 0, 0, 5000, 0, 0, -5000, 5000, 0]);
    expect(mesh.faces).toEqual([0, 1, 2, 0xff0000]);
    const { get, save } = fixture();
    expect(save(get().revision, { ...lamp, shape: 'glb', mesh }).ok).toBe(true);
    expect(get().data.entries[0].mesh).toEqual(mesh);
  });
  it('rejects external resources, non-triangle primitives, cycles, invalid buffers, indices and NaNs', () => {
    for (const edit of [
      (d) => {
        d.buffers[0].uri = 'other.bin';
      },
      (d) => {
        d.images = [{ uri: 'sample.png' }];
      },
      (d) => {
        d.meshes[0].primitives[0].mode = 3;
      },
      (d) => {
        d.nodes[1].children = [0];
      },
      (d) => {
        d.bufferViews[0].byteLength = 4;
      },
      (d) => {
        d.accessors[0].count = 2;
      },
      (d) => {
        d.animations = [{}];
      },
      (_, payload) => {
        new Float32Array(payload)[0] = NaN;
      },
    ])
      expect(() => importGlb(glb(edit))).toThrow();
    expect(() => importGlb(new ArrayBuffer(3 * 1024 * 1024))).toThrow(/2 MiB/);
  });
});
