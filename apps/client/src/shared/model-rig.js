// A rig contains fixed vertex streams and sampled, normalized skin palettes.
// GLB nodes, source images, accessors and arbitrary URLs never enter the client.
export const MAX_RIG_FACES = 6000;
export const MAX_RIG_BYTES = 3 * 1024 * 1024;
export const MAX_JOINTS = 48;
export const MAX_CLIPS = 12;
export const RIG_ACTIONS = ['idle', 'walk', 'run', 'attack', 'archery', 'cast', 'hit', 'death'];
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
  if (rig.texture) {
    const width = whole(rig.texture.width, 1, 256),
      height = whole(rig.texture.height, 1, 256);
    result.texture = { width, height, rgba: base64(rig.texture.rgba, width * height * 4) };
  }
  if (rig.origins) result.origins = stream(rig.origins, bones.length * 3, -1000000, 1000000);
  return { vertices, faces, rig: result };
}
export function normalizeRigControls(record, result, mesh) {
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
