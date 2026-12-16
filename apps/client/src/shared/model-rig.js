// A rig contains fixed vertex streams and sampled, normalized skin palettes.
// GLB nodes, source images, accessors and arbitrary URLs never enter the client.
export const MAX_RIG_FACES = 6000;
export const MAX_RIG_BYTES = 3 * 1024 * 1024;
export const MAX_JOINTS = 48;
export const MAX_CLIPS = 12;
export const RIG_ACTIONS = [
  'idle',
  'walk',
  'run',
  'attack',
  'archery',
  'cast',
  'hit',
  'block',
  'dodge',
  'death',
];
export const RIG_SOCKETS = ['head', 'left', 'right'];
export const RIG_LICENCES = ['CC0-1.0', 'CC-BY-4.0', 'CC-BY-3.0', 'Original', 'Other'];
export const SHA256 = /^[a-f0-9]{64}$/;
export const VISUAL_KEY = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export function validate(value, message = 'Invalid 3D rig.') {
  if (!value) throw Error(message);
}
function range(number, min, max) {
  validate(Number.isFinite(number) && number >= min && number <= max, 'Invalid rig parameter.');
  return number;
}
function whole(number, min, max) {
  validate(Number.isInteger(number));
  return range(number, min, max);
}
function text(value) {
  validate(
    typeof value === 'string' && value.length >= 1 && value.length <= 70 && !/[\p{Cc}\p{Cf}]/u.test(value),
    'Invalid clip or joint name.',
  );
  return value;
}
export function encodeBytes(array) {
  const view = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
  let text = '';
  for (let i = 0; i < view.length; i += 8192) text += String.fromCharCode(...view.subarray(i, i + 8192));
  return btoa(text);
}
export function decodeBytes(data) {
  // Only runtime workers supply packed arrays. The catalogue validator
  // still requires base64 text for every stored stream.
  if (data instanceof Uint8Array) return data;
  const raw = atob(data),
    bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}
function base64(data, bytes) {
  validate(
    typeof data === 'string' &&
      data.length === Math.ceil(bytes / 3) * 4 &&
      /^[a-zA-Z0-9+/]+={0,2}$/.test(data) &&
      (data.length / 4) * 3 - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0) === bytes,
    'Invalid packed rig data.',
  );
  return data;
}
function stream(items, count, min, max) {
  validate(Array.isArray(items) && items.length === count, 'Incorrect rig stream length.');
  for (const item of items) whole(item, min, max);
  return items;
}
export function normalizeRigMesh(mesh) {
  const rig = mesh?.rig;
  const count = whole(mesh?.vertices?.length / 3, 3, MAX_RIG_FACES * 3);
  const triangles = whole(mesh?.faces?.length / 4, 1, MAX_RIG_FACES);
  validate(
    Array.isArray(rig?.bones) && rig.bones.length > 0 && rig.bones.length <= MAX_JOINTS,
    'Invalid skeleton.',
  );
  const vertices = stream(mesh.vertices, count * 3, -10000, 10000);
  const faces = mesh.faces;
  validate(Array.isArray(faces));
  for (let i = 0; i < triangles * 4; i++) whole(faces[i], 0, i % 4 === 3 ? 0xffffff : count - 1);
  const bones = rig.bones.map(text);
  const joints = stream(rig.joints, count * 4, 0, bones.length - 1);
  const weights = stream(rig.weights, count * 4, 0, 255);
  for (let i = 0; i < weights.length; i += 4)
    validate(
      weights[i] + weights[i + 1] + weights[i + 2] + weights[i + 3] === 255,
      'Joint weights must total 255.',
    );
  const normals = stream(rig.normals, count * 3, -32767, 32767);
  const uv = stream(rig.uv, count * 2, -1, 65535);
  validate(
    Array.isArray(rig.clips) && rig.clips.length > 0 && rig.clips.length <= MAX_CLIPS,
    'No usable animation clips.',
  );
  const clips = rig.clips.map((clip) => {
    const frames = whole(clip.frames, 2, 61);
    return {
      name: text(clip.name),
      seconds: range(clip.seconds, 0.01, 12),
      frames,
      peak: range(clip.peak, 0.00001, 128),
      data: base64(clip.data, frames * bones.length * 24),
    };
  });
  const result = { bones, joints, weights, normals, uv, clips };
  // 0 applies the material rule, 1 takes the shard's hue, 2 preserves the source.
  if (rig.dyeMask) result.dyeMask = stream(rig.dyeMask, triangles, 0, 2);
  if (rig.occlusion) result.occlusion = stream(rig.occlusion, count, 0, 255);
  if (rig.surfaces) {
    const ids = stream(rig.surfaces, triangles, 0, 27);
    validate(
      ids.every((id) => [0, 1, 3, 15, 16, 17, 18, 26, 27].includes(id)),
      'Invalid actor surface.',
    );
    result.surfaces = ids;
  }
  if (rig.texture) {
    const width = whole(rig.texture.width, 1, 256),
      height = whole(rig.texture.height, 1, 256);
    result.texture = { width, height, rgba: base64(rig.texture.rgba, width * height * 4) };
  }
  if (rig.origins) result.origins = stream(rig.origins, bones.length * 3, -1000000, 1000000);
  if (rig.parents) {
    result.parents = stream(rig.parents, bones.length, -1, bones.length - 1);
    for (let joint = 0; joint < bones.length; joint++) {
      let n = joint,
        count = 0;
      while (n !== -1) {
        validate(++count <= bones.length, 'Invalid joint hierarchy.');
        n = result.parents[n];
      }
    }
  }
  return { vertices, faces, rig: result };
}
export function normalizeRigControls(record, result, mesh) {
  if (record.choreography != null) {
    const graph = record.choreography;
    validate(typeof graph === 'object' && !Array.isArray(graph), 'Invalid animation graph.');
    result.choreography = {};
    for (const action of RIG_ACTIONS) {
      const state = graph[action];
      if (state == null) continue;
      const { clips, contact, blend } = state;
      validate(Array.isArray(clips) && clips.length >= 1 && clips.length <= MAX_CLIPS);
      validate(new Set(clips).size === clips.length, 'Duplicate animation.');
      result.choreography[action] = {
        clips: clips.map((i) => whole(i, 0, (mesh?.rig.clips.length ?? MAX_CLIPS) - 1)),
        blend: range(blend, 0, 0.5),
        contact: range(contact, 0.1, 0.9),
      };
      if (state.from != null) {
        validate(typeof state.from === 'object' && !Array.isArray(state.from));
        const from = {};
        for (const name of RIG_ACTIONS)
          if (state.from[name] != null) from[name] = range(state.from[name], 0, 0.5);
        result.choreography[action].from = from;
      }
    }
  }
  if (record.strideLength != null) result.strideLength = range(record.strideLength, 0.25, 8);
  if (record.footLock != null) {
    validate(typeof record.footLock === 'boolean');
    result.footLock = record.footLock;
  }
  if (record.motion) {
    result.motion = {};
    for (const key of RIG_ACTIONS)
      if (record.motion[key] != null)
        result.motion[key] = whole(record.motion[key], 0, (mesh?.rig.clips.length ?? MAX_CLIPS) - 1);
  }
  if (record.sockets) {
    result.sockets = {};
    for (const key of RIG_SOCKETS) {
      const socket = record.sockets[key];
      if (socket)
        result.sockets[key] = {
          joint: whole(socket.joint, 0, (mesh?.rig.bones.length ?? MAX_JOINTS) - 1),
          x: range(socket.x, -1, 1),
          y: range(socket.y, -1, 1),
          z: range(socket.z, -1, 1),
        };
    }
  }
  if (record.speed != null) result.speed = range(record.speed, 0.25, 2);
  if (record.blend != null) result.blend = range(record.blend, 0, 0.5);
  for (const field of ['roughness', 'metallic', 'emissive'])
    if (record[field] != null) result[field] = range(record[field], 0, 1);
}
export function rigCost(mesh) {
  return new TextEncoder().encode(JSON.stringify(mesh)).byteLength;
}
export function matchesRigReference(record, mesh) {
  validate(mesh.faces.length === record.faceCount * 4, 'Rig triangle count mismatch.');
  normalizeRigControls(record, {}, mesh);
}

// Collapse bind-space cells once per mesh. Shared edges get identical skin
// weights on both sides while texture seams keep their own UVs and normals.
const lodCache = new WeakMap();
export function attachRigLod(mesh, far) {
  if (far && far !== mesh) lodCache.set(mesh, far);
}
export function simplifyRigMesh(mesh) {
  if (!mesh?.rig || mesh.faces.length <= 640) return mesh;
  if (lodCache.has(mesh)) return lodCache.get(mesh);
  const { vertices, faces, rig } = mesh;
  const cells = new Map(),
    clusters = new Uint16Array(vertices.length / 3);
  let triangles = [],
    surfaces,
    dyeMask;
  for (const density of [24, 17, 12]) {
    cells.clear();
    triangles = [];
    surfaces = rig.surfaces ? [] : undefined;
    dyeMask = rig.dyeMask ? [] : undefined;
    for (let i = 0; i < clusters.length; i++) {
      const quant = (k) => Math.round((vertices[3 * i + k] * density) / 10000);
      const key = quant(0) + 64 * quant(1) + 4096 * quant(2);
      if (!cells.has(key)) cells.set(key, i);
      clusters[i] = cells.get(key);
    }
    for (let i = 0; i < faces.length; i += 4) {
      const a = clusters[faces[i]],
        b = clusters[faces[i + 1]],
        c = clusters[faces[i + 2]];
      if (a !== b && b !== c && a !== c) {
        triangles.push(faces[i], faces[i + 1], faces[i + 2], faces[i + 3]);
        if (surfaces) surfaces.push(rig.surfaces[i / 4]);
        if (dyeMask) dyeMask.push(rig.dyeMask[i / 4]);
      }
    }
    if (triangles.length <= faces.length * 0.58) break;
  }
  if (triangles.length < 240 || triangles.length > faces.length * 0.93) {
    lodCache.set(mesh, mesh);
    return mesh;
  }
  const coarse = {
    vertices: [],
    faces: triangles,
    rig: { ...rig, surfaces, dyeMask, weights: [], joints: [], uv: [], normals: [] },
  };
  const used = new Map();
  if (rig.occlusion) coarse.rig.occlusion = [];
  for (let i = 0; i < triangles.length; i++) {
    if (i % 4 === 3) continue;
    const original = triangles[i],
      anchor = clusters[original];
    if (!used.has(original)) {
      used.set(original, used.size);
      coarse.vertices.push(...vertices.slice(anchor * 3, anchor * 3 + 3));
      if (rig.occlusion) coarse.rig.occlusion.push(rig.occlusion[original]);
      for (const k of ['weights', 'joints']) coarse.rig[k].push(...rig[k].slice(anchor * 4, anchor * 4 + 4));
      coarse.rig.normals.push(...rig.normals.slice(original * 3, original * 3 + 3));
      coarse.rig.uv.push(...rig.uv.slice(original * 2, original * 2 + 2));
    }
    triangles[i] = used.get(original);
  }
  lodCache.set(mesh, coarse);
  return coarse;
}
