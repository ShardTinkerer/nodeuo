import { readFileSync } from 'node:fs';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { makeRigPacket, skinBuffers, unpackRig } from '../src/renderer/diorama-rig-packet.js';
import { simplifyRigMesh } from '../src/shared/model-rig.js';
import { prepareRig, drawRig } from '../src/renderer/diorama-rig.js';
import { createGeometry } from '../src/renderer/diorama-geometry.js';
import { createSkinPass } from '../src/renderer/diorama-skin-pass.js';
import { decodeRig, shutdownRigDecoder } from '../src/renderer/diorama-rig-loader.js';

const file = (name) => readFileSync(new URL('../public/client-rigs/' + name + '.json', import.meta.url));
const fox = JSON.parse(file('stock')).entries.find((r) => r.id === 1423);
const bytes = new Uint8Array(file(fox.asset));
afterEach(() => {
  shutdownRigDecoder();
  vi.unstubAllGlobals();
});

describe('Skinned model delivery', () => {
  it('passes compact near and far buffers to the renderer exactly once', async () => {
    const { packet, transfer } = await makeRigPacket(bytes, fox.asset);
    const received = structuredClone(packet, { transfer });
    expect(transfer.every((b) => b.byteLength === 0)).toBe(true);
    const { mesh, residentBytes } = unpackRig(received),
      far = simplifyRigMesh(mesh);
    expect(residentBytes).toBeGreaterThan(0);
    expect(mesh.rig.texture).toBe(far.rig.texture);
    expect(far.rig.clips).toBe(mesh.rig.clips);
    expect(skinBuffers(far)).toBe(received.reduced.gpu);
    expect(skinBuffers(mesh)).toBe(received.near.gpu);
    const original = JSON.parse(new TextDecoder().decode(bytes));
    const actor = { x: 2, y: 0, z: 1, previewClip: 2, previewU: 0.38 };
    for (const rigLod of [0, 1]) {
      const compare = (body) => {
        const g = createGeometry(700);
        const prepared = prepareRig({ ...fox, mesh: body }, { ...actor, rigLod });
        drawRig(g, prepared);
        return new Uint8Array(g.finish().data.buffer);
      };
      expect(Buffer.compare(compare(mesh), compare(original))).toBe(0);
    }
  });
  it('rejects altered data before JSON parsing', async () => {
    await expect(makeRigPacket(bytes, '0'.repeat(64))).rejects.toThrow(/digest/);
    await expect(makeRigPacket(bytes, '../invalid')).rejects.toThrow(/Invalid/);
  });
  it('does not install a late worker result after cancellation', async () => {
    let worker;
    vi.stubGlobal(
      'Worker',
      class {
        constructor() {
          worker = this;
        }
        postMessage({ id }) {
          this.id = id;
        }
        terminate() {}
      },
    );
    const ctrl = new AbortController();
    const result = decodeRig(bytes, fox.asset, ctrl.signal);
    ctrl.abort();
    worker.onmessage({ data: { id: worker.id, packet: {} } });
    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('recovers from a blocked worker, checking the same digest on the calling thread', async () => {
    vi.stubGlobal(
      'Worker',
      class {
        postMessage() {
          throw Error('blocked');
        }
        terminate() {}
      },
    );
    await expect(decodeRig(bytes, fox.asset)).resolves.toMatchObject({
      mesh: { rig: { bones: expect.any(Array) } },
    });
    await expect(decodeRig(bytes, '0'.repeat(64))).rejects.toThrow(/digest/);
  });
  it('shares one texture between both levels and releases all GPU memory', async () => {
    const { packet } = await makeRigPacket(bytes, fox.asset);
    const { mesh } = unpackRig(packet),
      far = simplifyRigMesh(mesh);
    const gl = {};
    for (const key of [
      'createBuffer',
      'createTexture',
      'createVertexArray',
      'bindBuffer',
      'bindVertexArray',
      'bufferData',
      'vertexAttribPointer',
      'enableVertexAttribArray',
      'activeTexture',
      'bindTexture',
      'texImage2D',
      'texParameteri',
      'generateMipmap',
      'deleteBuffer',
      'deleteTexture',
      'deleteVertexArray',
    ])
      gl[key] = vi.fn(() => ({}));
    const stats = { uploadBytes: 0 };
    const pass = createSkinPass(gl, { program: () => ({}), stats, own: () => {} });
    const frame = {
      rigs: [
        { mesh, start: 0, end: 576 },
        { mesh: far, start: 576, end: 864 },
      ],
      count: 864,
    };
    pass.set(frame);
    expect(gl.createTexture).toHaveBeenCalledTimes(1);
    expect(stats.rigGpuBytes).toBeGreaterThan(0);
    const { uploadBytes } = stats;
    pass.set(frame);
    expect(stats.uploadBytes).toBe(uploadBytes);
    pass.clear();
    expect(gl.deleteTexture).toHaveBeenCalledTimes(1);
    expect(stats.rigGpuBytes).toBe(0);
  });
});
