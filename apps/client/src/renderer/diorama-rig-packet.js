// Local wire format stays unchanged. After verification, cross the worker
// boundary once with compact typed streams, including both GPU draw levels.
import {
  MAX_RIG_BYTES,
  SHA256,
  attachRigLod,
  decodeBytes,
  normalizeRigMesh,
  simplifyRigMesh,
} from '../shared/model-rig.js';

const buffers = new WeakMap();
export const SKIN_STRIDE = 20;
export function skinBuffers(mesh) {
  if (buffers.has(mesh)) return buffers.get(mesh);
  const { vertices, faces, rig } = mesh;
  const count = (3 * faces.length) / 4;
  const data = new Float32Array(count * SKIN_STRIDE),
    indices = new Uint16Array(count),
    keys = new Map();
  let end = 0,
    index = 0;
  for (let i = 0; i < faces.length; i += 4) {
    const rgb = faces[i + 3],
      material = rig.surfaces?.[i / 4] ?? -1,
      mask = rig.dyeMask?.[i / 4] ?? 0,
      surface = mask ? (material < 0 ? 31 : material) + mask * 32 : material;
    for (let k = 0; k < 3; k++) {
      const j = faces[i + k],
        key = (j * 128 + surface + 1) * 16777216 + rgb;
      if (!keys.has(key)) {
        keys.set(key, end / SKIN_STRIDE);
        for (let n = 0; n < 3; n++) data[end++] = vertices[j * 3 + n] / 10000;
        for (let n = 0; n < 3; n++) data[end++] = rig.normals[j * 3 + n] / 32767;
        for (let n = 0; n < 4; n++) data[end++] = rig.joints[j * 4 + n];
        for (let n = 0; n < 4; n++) data[end++] = rig.weights[j * 4 + n] / 255;
        for (let n = 0; n < 2; n++)
          data[end++] = rig.texture && rig.uv[j * 2] >= 0 ? rig.uv[j * 2 + n] / 65535 : -1;
        const access = (rig.occlusion?.[j] ?? 255) / 65025;
        data[end++] = ((rgb >> 16) & 255) * access;
        data[end++] = ((rgb >> 8) & 255) * access;
        data[end++] = (rgb & 255) * access;
        data[end++] = surface;
      }
      indices[index++] = keys.get(key);
    }
  }
  const packed = { data: end === data.length ? data : data.slice(0, end), indices };
  buffers.set(mesh, packed);
  return packed;
}

function pack(mesh, clips, texture) {
  const { rig } = mesh;
  const packed = {
    vertices: Int16Array.from(mesh.vertices),
    faces: Uint32Array.from(mesh.faces),
    rig: {
      ...rig,
      joints: Uint8Array.from(rig.joints),
      weights: Uint8Array.from(rig.weights),
      normals: Int16Array.from(rig.normals),
      occlusion: rig.occlusion && Uint8Array.from(rig.occlusion),
      surfaces: rig.surfaces && Uint8Array.from(rig.surfaces),
      dyeMask: rig.dyeMask && Uint8Array.from(rig.dyeMask),
      uv: Int32Array.from(rig.uv),
      clips,
      texture,
    },
  };
  return { mesh: packed, gpu: skinBuffers(packed) };
}

async function inflateSkin(bytes) {
  const reader = new Blob([bytes])
    .stream()
    .pipeThrough(new globalThis.DecompressionStream('gzip'))
    .getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_RIG_BYTES) {
      await reader.cancel();
      throw Error('Oversized anatomy model.');
    }
    chunks.push(value);
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

export async function makeRigPacket(bytes, hash) {
  if (!SHA256.test(hash) || bytes.byteLength > MAX_RIG_BYTES) throw Error('Invalid local rig.');
  if (bytes[0] === 31 && bytes[1] === 139) bytes = await inflateSkin(bytes);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (Array.from(digest, (n) => n.toString(16).padStart(2, '0')).join('') !== hash)
    throw Error('Rig digest mismatch.');
  const raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  const mesh = normalizeRigMesh(raw),
    far = simplifyRigMesh(mesh);
  const clips = mesh.rig.clips.map((c) => ({ ...c, data: decodeBytes(c.data) }));
  const atlas = mesh.rig.texture;
  const texture = atlas && { ...atlas, rgba: decodeBytes(atlas.rgba) };
  const near = pack(mesh, clips, texture);
  const reduced = far !== mesh ? pack(far, clips, texture) : null;
  const transfer = clips.map((c) => c.data.buffer);
  if (texture) transfer.push(texture.rgba.buffer);
  for (const entry of [near, reduced]) {
    if (!entry) continue;
    const {
      mesh: { vertices, faces, rig },
      gpu,
    } = entry;
    if (rig.surfaces) transfer.push(rig.surfaces.buffer);
    if (rig.dyeMask) transfer.push(rig.dyeMask.buffer);
    if (rig.occlusion) transfer.push(rig.occlusion.buffer);
    for (const a of [vertices, faces, rig.joints, rig.weights, rig.normals, rig.uv, gpu.data, gpu.indices])
      transfer.push(a.buffer);
  }
  const residentBytes = transfer.reduce((total, buffer) => total + buffer.byteLength, 0);
  return { packet: { near, reduced, residentBytes }, transfer };
}

export function unpackRig({ near, reduced, residentBytes }) {
  buffers.set(near.mesh, near.gpu);
  if (reduced) {
    attachRigLod(near.mesh, reduced.mesh);
    buffers.set(reduced.mesh, reduced.gpu);
  }
  return { mesh: near.mesh, residentBytes };
}
