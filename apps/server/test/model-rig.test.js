import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { modelRoutes } from '../src/admin/model-catalogue.js';
import { availableRigClips, importRigGlb, isRigGlb } from '../src/admin/model-rig-glb.js';
import { normalizeRigMesh } from '../../client/src/shared/model-rig.js';
import { normalizeCatalogue, normalizeModel } from '../../client/src/shared/model-catalogue.js';
import { createGeometry } from '../../client/src/renderer/diorama-geometry.js';
import { prepareRig, drawRig, socketPoint } from '../../client/src/renderer/diorama-rig.js';
import {
  drawActorOverride,
  indexModels,
  resolveVariant,
  loadDioramaOverrides,
} from '../../client/src/renderer/diorama-overrides.js';
import { bindEquipment } from '../../client/src/renderer/diorama-hand-model.js';

const temp = [];
afterEach(() => {
  vi.unstubAllGlobals();
  for (const name of temp.splice(0)) fs.rmSync(name, { recursive: true, force: true });
});
const actor = { body: 50, x: 0, y: 0, z: 0, dir: 4, serial: 25, visualKey: 'skeleton', species: 'skeleton' };
const record = {
  kind: 'body',
  id: 50,
  shape: 'glb',
  material: 'plain',
  color: '#ffffff',
  scale: 1,
  yaw: 0,
  lift: 0,
  license: 'Original',
};
function example(change = () => {}) {
  // One triangle weighted to a single animated joint. Second animation
  // has a constant translation, making a mid-blend pose easy to verify.
  const chunks = [],
    bufferViews = [],
    accessors = [];
  let at = 0;
  function attr(values, type, count, componentType = 5126) {
    const array = componentType === 5121 ? new Uint8Array(values) : new Float32Array(values);
    chunks.push(Buffer.from(array.buffer));
    const bufferView = bufferViews.push({ buffer: 0, byteOffset: at, byteLength: array.byteLength }) - 1;
    at += array.byteLength;
    return accessors.push({ bufferView, componentType, type, count }) - 1;
  }
  const attributes = {
    POSITION: attr([-0.5, 0, 0, 0.5, 0, 0, 0, 1, 0], 'VEC3', 3),
    JOINTS_0: attr(Array(12).fill(0), 'VEC4', 3, 5121),
    WEIGHTS_0: attr([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 'VEC4', 3),
    TEXCOORD_0: attr([0, 0, 1, 0, 0.5, 1], 'VEC2', 3),
  };
  const time = attr([0, 1], 'SCALAR', 2);
  const clip = (name, start, end) => ({
    name,
    channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }],
    samplers: [{ input: time, output: attr([start, 0, 0, end, 0, 0], 'VEC3', 2) }],
  });
  const doc = {
    asset: { version: '2.0' },
    scenes: [{ nodes: [0, 1] }],
    nodes: [{ name: 'Root' }, { skin: 0, mesh: 0 }],
    animations: [clip('Idle', 0, 0), clip('Run', 0, 1), clip('Attack', 1, 1)],
    meshes: [{ primitives: [{ attributes }] }],
    skins: [{ joints: [0] }],
    buffers: [{ byteLength: at }],
    bufferViews,
    accessors,
  };
  change(doc);
  const json = JSON.stringify(doc),
    bytes = Buffer.from(json.padEnd(Math.ceil(json.length / 4) * 4));
  const size = 28 + bytes.length + at;
  return new Uint8Array(
    Buffer.concat([
      Buffer.from(new Uint32Array([0x46546c67, 2, size, bytes.length, 0x4e4f534a]).buffer),
      bytes,
      Buffer.from(new Uint32Array([at, 0x004e4942]).buffer),
      ...chunks,
    ]),
  ).buffer;
}
function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nodeuo-rig-'));
  temp.push(root);
  const templates = new Map([
    ['skeleton', { definitionId: 'skeleton', bodyId: 50, name: 'a skeleton', loot: ['hidden'] }],
  ]);
  const [get, put] = modelRoutes({ clientRoot: root, saveDir: root, sharedCtx: { monsters: { templates } } });
  return {
    root,
    get: (query = {}) => get.run({ query: new URLSearchParams(query) }),
    save: (revision, ...entries) => put.run({ body: { revision, data: { schema: 3, entries } } }),
  };
}

describe('Animated GLB transport and playback', () => {
  it('converts source clips, normals, texture coordinates and joint weights to bounded streams', async () => {
    const source = example((doc) => {
      doc.images = [{ bufferView: 0, mimeType: 'image/png' }];
      doc.textures = [{ source: 0 }];
      doc.materials = [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }];
      doc.meshes[0].primitives[0].material = 0;
    });
    expect(isRigGlb(source)).toBe(true);
    expect(availableRigClips(source).all.map((c) => c.name)).toEqual(['Idle', 'Run', 'Attack']);
    const mesh = await importRigGlb(source, {
      clipIndices: [1],
      decodeImage: async () => ({ width: 1, height: 1, rgba: 'AQIDBA==' }),
    });
    expect(mesh.rig.normals.slice(0, 3)).toEqual([0, 0, 32767]);
    expect(mesh.rig.weights.slice(0, 4)).toEqual([255, 0, 0, 0]);
    expect(mesh.rig.uv.slice(0, 4)).toEqual([0, 0, 65535, 0]);
    expect(mesh.rig.texture.width).toBe(1);
    expect(mesh.rig.clips).toHaveLength(1);
    expect(mesh.rig.clips[0].name).toBe('Run');
    expect(JSON.stringify(mesh)).not.toContain('bufferView');
  });
  it('samples a clip, interpolates the action transition, and uses the same socket for bound equipment', async () => {
    const mesh = await importRigGlb(example());
    const socket = { joint: 0, x: 0, y: 0, z: 0 };
    const body = { ...record, blend: 0.2, mesh, sockets: { right: socket } };
    const manual = prepareRig(body, { ...actor, previewClip: 1, previewU: 0.5 }, 0);
    expect(socketPoint(manual, socket)[0]).toBeCloseTo(0.5, 3);
    prepareRig(body, { ...actor }, 0);
    prepareRig(body, { ...actor, action: 'attack' }, 10);
    const mid = prepareRig(body, { ...actor, action: 'attack' }, 110);
    expect(mid.palette[3]).toBeCloseTo(0.5, 3);
    const mobile = { ...actor, action: 'attack', humanoid: true, gear: { 1: { id: 5 } } };
    const { vertices, faces } = mesh;
    bindEquipment(mobile, {
      equipment: new Map([[5, { ...record, kind: 'art', mesh: { vertices, faces } }]]),
    });
    const end = prepareRig(body, mobile, 220);
    expect(end.palette[3]).toBeCloseTo(1);
    const g = createGeometry(8);
    drawRig(g, end);
    expect(g.count).toBe(2);
    expect(g.finish().data.every(Number.isFinite)).toBe(true);
    mobile.x = 10;
    expect(prepareRig(body, mobile, 220).palette[3]).toBeCloseTo(11);
  });
  it('rejects unsupported accessors, links, skin layouts, malformed streams and oversized controls', async () => {
    for (const edit of [
      (d) => {
        d.nodes[0].children = [0];
      },
      (d) => {
        d.buffers[0].uri = 'file.bin';
      },
      (d) => {
        d.images = [{ uri: 'texture.png' }];
      },
      (d) => {
        d.accessors[0].byteOffset = 1e6;
      },
      (d) => {
        d.meshes[0].primitives[0].attributes.JOINTS_1 = 0;
      },
      (d) => {
        d.animations[0].samplers[0].interpolation = 'CUBICSPLINE';
      },
      (d) => {
        d.skins[0].joints = Array(49).fill(0);
      },
    ])
      await expect(importRigGlb(example(edit))).rejects.toThrow();
    const mesh = await importRigGlb(example());
    for (const controls of [
      { kind: 'art' },
      { speed: 20 },
      { blend: 1 },
      { metallic: -1 },
      { motion: { attack: 3 } },
      { sockets: { head: { joint: 2, x: 0, y: 0, z: 0 } } },
    ]) {
      expect(() => normalizeModel({ ...record, mesh, ...controls })).toThrow();
    }
    const broken = structuredClone(mesh);
    broken.rig.clips[0].data = 'AAAA';
    expect(() => normalizeRigMesh(broken)).toThrow();
    mesh.rig.weights[0]--;
    expect(() => normalizeRigMesh(mesh)).toThrow(/weights/);
  });
  it('prioritizes an exact definition and allows a pack toggle without deleting the fallback', async () => {
    const mesh = await importRigGlb(example());
    const base = { ...record, mesh, variant: 'species', match: 'skeleton' };
    const entries = [{ ...base, variant: 'definition', match: 'skeleton', pack: 'extra' }];
    const stock = { schema: 3, entries: [base] };
    const enabled = indexModels({ schema: 3, entries }, stock).body.get(50);
    expect(resolveVariant(enabled, actor).variant).toBe('definition');
    expect(resolveVariant(enabled, { ...actor, visualKey: 'other' }).variant).toBe('species');
    expect(resolveVariant(enabled, { ...actor, visualKey: null, species: 'person' })).toBeUndefined();
    const disabled = indexModels({ schema: 3, entries, disabledPacks: ['extra'] }, stock);
    expect(resolveVariant(disabled.body.get(50), actor).variant).toBe('species');
    expect(() => normalizeCatalogue({ schema: 3, entries: [{ ...base, match: '../arbitrary' }] })).toThrow();
  });
  it('keeps a clothing finish on the articulated layer and restores the original hue on removal', () => {
    const garment = {
      ...record,
      kind: 'art',
      shape: 'garment',
      variant: 'outfit',
      id: 0x1f03,
      color: '#804326',
      material: 'iron',
    };
    const outfit = indexModels({ schema: 3, entries: [garment] });
    expect(outfit.art.size).toBe(0);
    const robe = { id: garment.id, color: 0x290000 };
    const mannequin = { humanoid: true, gear: { 22: robe, 1: { id: garment.id } } };
    bindEquipment(mannequin, outfit);
    expect(mannequin.gear[1].surface).toBeUndefined();
    expect(robe.color).toBe(0x804326);
    expect(robe.surface).toBe(16);
    bindEquipment(mannequin, null);
    expect(robe).toEqual({ id: garment.id, color: 0x290000 });
    expect(() => normalizeModel({ ...garment, material: 'masonry' })).toThrow(/clothing/);
    expect(() => normalizeModel({ ...garment, variant: 'base' })).toThrow();
  });
  it('publishes an immutable local sidecar, syncs a managed build and restores references from a checkpoint', async () => {
    const mesh = await importRigGlb(example()),
      { root, get, save } = fixture();
    const dist = path.join(root, 'dist');
    fs.mkdirSync(dist);
    fs.writeFileSync(
      path.join(dist, '.nodeuo-public-assets.json'),
      JSON.stringify({ schema: 1, files: { 'client-models.json': 'initial' } }),
    );
    fs.writeFileSync(path.join(dist, 'client-models.json'), '{}');
    expect(get({ bestiary: '1' }).rows).toEqual([
      { definitionId: 'skeleton', bodyId: 50, name: 'a skeleton', role: 'monster' },
    ]);
    expect(save('new', { ...record, mesh, license: undefined }).error).toMatch(/license/);
    expect(save('new', { ...record, mesh, license: 'CC-BY-4.0' }).error).toMatch(/attribution/);
    expect(save('wrong', { ...record, mesh }).conflict).toBe(true);
    expect(fs.existsSync(path.join(root, 'public', 'client-rigs'))).toBe(false);
    const stored = save('new', { ...record, mesh });
    expect(stored.dist.updated).toBe(true);
    const row = stored.data.entries[0];
    expect(row.mesh).toBeUndefined();
    expect(row.faceCount).toBe(1);
    const asset = row.asset;
    const bytes = fs.readFileSync(path.join(dist, 'client-rigs', asset + '.json'));
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(asset);
    expect(get({ asset }).mesh).toEqual(mesh);
    expect(get({ asset: '../client-models' }).error).toBeTruthy();
    expect(save(stored.revision, { ...row, faceCount: 2 }).error).toMatch(/triangle count/);
    const removed = save(stored.revision);
    const old = get({ checkpoint: removed.history[0].id }).data.entries[0];
    expect(save(removed.revision, old).ok).toBe(true);
    expect(get({ asset }).mesh).toEqual(mesh);
  });
  it('fetches a matching digest once, only after first use, and rejects altered bytes', async () => {
    const mesh = await importRigGlb(example()),
      bytes = JSON.stringify(mesh);
    const asset = createHash('sha256').update(bytes).digest('hex');
    const data = { schema: 3, entries: [{ ...record, asset, faceCount: 1 }] };
    vi.stubGlobal('window', {});
    const fetch = vi.fn(
      async (url) =>
        new Response(url.includes('/client-rigs/') ? bytes : JSON.stringify(data), {
          headers: { 'content-type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetch);
    const library = loadDioramaOverrides(() => {});
    await vi.waitFor(() => expect(library.value).toBeTruthy());
    const g = createGeometry(3);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(drawActorOverride(g, actor, true, library.value)).toBe(false);
    expect(drawActorOverride(g, actor, false, library.value)).toBe(false);
    await vi.waitFor(() => expect(drawActorOverride(g, actor, false, library.value)).toBe(true));
    expect(fetch).toHaveBeenCalledTimes(2);
    data.entries[0].asset = '0'.repeat(64);
    await library.reload();
    expect(drawActorOverride(g, actor, false, library.value)).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(drawActorOverride(g, actor, false, library.value)).toBe(false);
    library.destroy();
  });
});
