// Import only the typed subset needed to bake fixed-size skin palettes.
// No URI, shader, extension or source node graph survives the conversion.
import {
  MAX_CLIPS,
  MAX_JOINTS,
  MAX_RIG_FACES,
  MAX_RIG_BYTES,
  validate as check,
  encodeBytes,
  normalizeRigMesh,
  rigCost,
} from '../../../client/src/shared/model-rig.js';
import { defaultMotion } from '../../../client/src/renderer/diorama-rig.js';
export const MAX_RIG_GLB_BYTES = 8 * 1024 * 1024;
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const types = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const clean = (value, fallback) =>
  String(value ?? '')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .trim()
    .slice(0, 70) || fallback;
function nat(v, max = MAX_RIG_GLB_BYTES) {
  check(Number.isSafeInteger(v) && v >= 0 && v <= max, 'Invalid GLB index or offset.');
  return v;
}
function vector(v, len) {
  check(
    Array.isArray(v) && v.length === len && v.every((n) => Number.isFinite(n) && Math.abs(n) < 1e8),
    'Invalid GLB vector.',
  );
  return v;
}
function normalize(v) {
  const n = Math.hypot(...v);
  check(n > 1e-8 && Number.isFinite(n), 'Invalid GLB orientation or normal.');
  return v.map((t) => t / n);
}
function mul(a, b) {
  const out = [];
  for (let i = 0; i < 16; i++) {
    const j = i % 4,
      k = i - j;
    out.push(a[j] * b[k] + a[j + 4] * b[k + 1] + a[j + 8] * b[k + 2] + a[j + 12] * b[k + 3]);
  }
  return out;
}
const point = (m, [x, y, z]) => [0, 1, 2].map((j) => x * m[j] + y * m[j + 4] + z * m[j + 8] + m[j + 12]);
// Solve inverseBind * origin = [0,0,0,1] in mesh-local coordinates.
function jointOrigin(m) {
  const det = (a, b, c) =>
    a[0] * (b[1] * c[2] - b[2] * c[1]) -
    b[0] * (a[1] * c[2] - a[2] * c[1]) +
    c[0] * (a[1] * b[2] - a[2] * b[1]);
  const a = m.slice(0, 3),
    b = m.slice(4, 7),
    c = m.slice(8, 11),
    t = m.slice(12, 15).map((n) => -n);
  const divisor = det(a, b, c);
  check(Number.isFinite(divisor) && divisor !== 0, 'Invalid inverse bind matrix.');
  return [det(t, b, c) / divisor, det(a, t, c) / divisor, det(a, b, t) / divisor];
}
function matrix({ translation = [0, 0, 0], rotation = [0, 0, 0, 1], scale = [1, 1, 1], matrix }) {
  if (matrix) return vector(matrix, 16);
  const [x, y, z, w] = normalize(vector(rotation, 4)),
    [a, b, c] = vector(scale, 3);
  return [
    a * (1 - 2 * (y * y + z * z)),
    a * 2 * (x * y + z * w),
    a * 2 * (x * z - y * w),
    0,
    b * 2 * (x * y - z * w),
    b * (1 - 2 * (x * x + z * z)),
    b * 2 * (y * z + x * w),
    0,
    c * 2 * (x * z + y * w),
    c * 2 * (y * z - x * w),
    c * (1 - 2 * (x * x + y * y)),
    0,
    ...vector(translation, 3),
    1,
  ];
}
function affine(points) {
  const lo = [Infinity, Infinity, Infinity],
    hi = lo.map(() => -Infinity);
  for (const p of points)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], p[k]);
      hi[k] = Math.max(hi[k], p[k]);
    }
  const len = Math.max(...lo.map((x, k) => hi[k] - x));
  check(len > 1e-8 && Number.isFinite(len), 'Empty or invalid rig geometry.');
  const anchor = [(hi[0] + lo[0]) / 2, lo[1], (hi[2] + lo[2]) / 2];
  return {
    to: matrix({ translation: anchor.map((v) => -v / len), scale: [1 / len, 1 / len, 1 / len] }),
    from: matrix({ translation: anchor, scale: [len, len, len] }),
  };
}
function read(buffer) {
  check(
    buffer instanceof ArrayBuffer && buffer.byteLength >= 32 && buffer.byteLength <= MAX_RIG_GLB_BYTES,
    'Choose a GLB up to 8 MiB.',
  );
  const bytes = new DataView(buffer);
  const u32 = (i) => bytes.getUint32(i, true);
  check(
    u32(0) === 0x46546c67 && u32(4) === 2 && u32(8) === buffer.byteLength && u32(16) === 0x4e4f534a,
    'Expected a binary glTF 2.0 file.',
  );
  const size = u32(12),
    start = size + 20;
  check(
    size % 4 === 0 &&
      start + 8 <= buffer.byteLength &&
      u32(start + 4) === 0x004e4942 &&
      start + 8 + u32(start) === buffer.byteLength,
    'Incomplete GLB.',
  );
  const doc = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(buffer, 20, size)));
  return { doc, bin: new DataView(buffer, start + 8, u32(start)) };
}
export function isRigGlb(buffer) {
  return !!read(buffer).doc?.skins?.length;
}
function choices(animations = []) {
  check(Array.isArray(animations) && animations.length <= 256, 'Reduce the number of source clips.');
  const all = animations.map((c, i) => ({ name: clean(c.name, 'Clip ' + (i + 1)) }));
  const selected = [...new Set([...Object.values(defaultMotion(all)), ...all.map((_, i) => i)])].slice(
    0,
    MAX_CLIPS,
  );
  return { all, selected };
}
export function availableRigClips(buffer) {
  return choices(read(buffer).doc.animations);
}
function reader(doc, bin) {
  const limit = nat(doc.buffers[0].byteLength);
  check(limit <= bin.byteLength && limit + 4 > bin.byteLength, 'Invalid GLB buffer length.');
  function viewAt(i) {
    const view = doc.bufferViews?.[nat(i)];
    check(view?.buffer === 0 && !view.extensions, 'Only embedded, uncompressed data is supported.');
    const start = nat(view.byteOffset ?? 0),
      length = nat(view.byteLength);
    check(start + length <= limit, 'GLB view exceeds buffer.');
    return { start, length, step: view.byteStride };
  }
  function access(i, type, codes = [5126], max = MAX_RIG_FACES * 3) {
    const a = doc.accessors?.[nat(i)];
    check(
      a?.type === type && codes.includes(a.componentType) && !a.sparse && !a.extensions,
      'Unsupported GLB accessor.',
    );
    const { start, length, step } = viewAt(a.bufferView),
      skip = nat(a.byteOffset ?? 0);
    const count = nat(a.count, max),
      n = types[type],
      code = a.componentType,
      width = code === 5121 ? 1 : code === 5123 ? 2 : 4;
    const stride = nat(step ?? n * width, 252);
    check(
      count > 0 && stride >= n * width && skip + (count - 1) * stride + n * width <= length,
      'GLB accessor outside buffer.',
    );
    const divisor = a.normalized ? (width === 1 ? 255 : 65535) : 1;
    check(!a.normalized || width < 4, 'Invalid normalization.');
    const get = (row, c = 0) => {
      const offset = start + skip + nat(row, count - 1) * stride + c * width;
      const v =
        code === 5126
          ? bin.getFloat32(offset, true)
          : code === 5125
            ? bin.getUint32(offset, true)
            : code === 5123
              ? bin.getUint16(offset, true)
              : bin.getUint8(offset);
      check(Number.isFinite(v), 'GLB contains non-finite values.');
      return v / divisor;
    };
    return { count, get, vec: (r) => Array.from({ length: n }, (_, k) => get(r, k)) };
  }
  return { access, viewAt };
}
async function image(bytes, mime) {
  check(typeof globalThis.createImageBitmap === 'function', 'Use a browser with image decoding support.');
  const bitmap = await globalThis.createImageBitmap(new Blob([bytes], { type: mime }), {
    premultiplyAlpha: 'none',
  });
  try {
    check(bitmap.width <= 2048 && bitmap.height <= 2048, 'Use an image up to 2048 × 2048.');
    const factor = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas'),
      width = (canvas.width = Math.max(1, Math.round(bitmap.width * factor))),
      height = (canvas.height = Math.max(1, Math.round(bitmap.height * factor)));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(bitmap, 0, 0, width, height);
    return { width, height, rgba: encodeBytes(ctx.getImageData(0, 0, width, height).data) };
  } finally {
    bitmap.close();
  }
}
function colors(material = {}) {
  check(
    !material.alphaMode || ['OPAQUE', 'MASK'].includes(material.alphaMode),
    'Use opaque or masked materials.',
  );
  const pbr = material.pbrMetallicRoughness ?? {};
  const rgba = vector(pbr.baseColorFactor ?? [1, 1, 1, 1], 4);
  check(
    rgba.every((v) => v >= 0 && v <= 1),
    'Invalid base colour.',
  );
  const srgb = (v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
  return {
    color: (srgb(rgba[0]) << 16) | (srgb(rgba[1]) << 8) | srgb(rgba[2]),
    texture: pbr.baseColorTexture,
  };
}
function meshData(doc, order, access, bones) {
  const points = [],
    faces = [],
    normals = [],
    joints = [],
    weights = [],
    uv = [];
  let imageId;
  for (const i of order) {
    const n = doc.nodes[i];
    if (n.mesh == null) continue;
    check(n.skin === 0, 'Bind every visible mesh to the same skeleton.');
    const mesh = doc.meshes?.[nat(n.mesh)];
    check(Array.isArray(mesh?.primitives), 'Missing skinned primitives.');
    for (const p of mesh.primitives) {
      check(
        (p.mode ?? 4) === 4 &&
          !p.targets &&
          !p.extensions &&
          p.attributes.JOINTS_1 == null &&
          p.attributes.WEIGHTS_1 == null,
        'Use triangles, four joints per vertex and no morph targets.',
      );
      const { color, texture } = colors(p.material == null ? undefined : doc.materials?.[nat(p.material)]);
      if (texture) {
        const id = nat(doc.textures?.[nat(texture.index)]?.source);
        check(
          (imageId == null || imageId === id) && !texture.extensions,
          'Use one embedded base-colour atlas.',
        );
        imageId = id;
      }
      const attr = (name, type, codes) => access(p.attributes[name], type, codes);
      const positions = attr('POSITION', 'VEC3'),
        joint = attr('JOINTS_0', 'VEC4', [5121, 5123]),
        weight = attr('WEIGHTS_0', 'VEC4', [5121, 5123, 5126]);
      const normal = p.attributes.NORMAL != null ? attr('NORMAL', 'VEC3') : null;
      const tex = texture ? attr('TEXCOORD_' + (texture.texCoord ?? 0), 'VEC2', [5121, 5123, 5126]) : null;
      const indices = p.indices == null ? null : access(p.indices, 'SCALAR', [5121, 5123, 5125]);
      const count = indices?.count ?? positions.count,
        base = points.length;
      check(
        count % 3 === 0 &&
          count / 3 + faces.length / 4 <= MAX_RIG_FACES &&
          base + positions.count <= MAX_RIG_FACES * 3,
        'Use up to 6,000 skinned triangles.',
      );
      for (let k = 0; k < positions.count; k++) {
        points.push(positions.vec(k));
        const values = weight.vec(k),
          total = values.reduce((a, b) => a + b, 0);
        check(total > 0 && values.every((v) => v >= 0), 'Invalid skin weights.');
        let sum = 0,
          last = 0;
        for (let l = 0; l < 4; l++) {
          const next = Math.round(((sum += values[l]) * 255) / total);
          joints.push(nat(joint.get(k, l), bones.length - 1));
          weights.push(next - last);
          last = next;
        }
        normals.push(...(normal ? normalize(normal.vec(k)) : [0, 0, 0]).map((v) => Math.round(v * 32767)));
        if (tex) uv.push(...tex.vec(k).map((v) => Math.round(65535 * Math.max(0, Math.min(v, 1)))));
        else uv.push(-1, -1);
      }
      for (let j = 0; j < count; j++) {
        faces.push(base + nat(indices ? indices.get(j) : j, positions.count - 1));
        if (j % 3 === 2) faces.push(color);
      }
      if (!normal) {
        // Area-weighted vertex normals for exporters without NORMAL streams.
        for (let t = faces.length - (count / 3) * 4; t < faces.length; t += 4) {
          const [a, b, c] = faces.slice(t, t + 3).map((i) => points[i]);
          for (let axis = 0; axis < 3; axis++) {
            const j = (axis + 1) % 3,
              k = (axis + 2) % 3;
            const n = (b[j] - a[j]) * (c[k] - a[k]) - (b[k] - a[k]) * (c[j] - a[j]);
            for (let v = 0; v < 3; v++) normals[3 * faces[t + v] + axis] += n;
          }
        }
        for (let vertex = base * 3; vertex < normals.length; vertex += 3) {
          const length = Math.hypot(normals[vertex], normals[vertex + 1], normals[vertex + 2]);
          if (!length) normals[vertex + 1] = 32767;
          else
            for (let j = 0; j < 3; j++)
              normals[vertex + j] = Math.round((normals[vertex + j] * 32767) / length);
        }
      }
    }
  }
  check(faces.length, 'No visible skin.');
  return { points, faces, normals, joints, weights, uv, imageId };
}
function sample(channel, t) {
  const { times, values, step, path } = channel;
  let a = 0,
    b = times.count - 1;
  while (b - a > 1) {
    const k = (a + b) >> 1;
    if (times.get(k) <= t) a = k;
    else b = k;
  }
  const start = values.vec(a),
    end = values.vec(b);
  if (a === b || t <= times.get(a)) return start;
  if (t >= times.get(b)) return end;
  if (step) return start;
  const f = (t - times.get(a)) / (times.get(b) - times.get(a));
  const rotation = path === 'rotation';
  const sign = rotation && start.reduce((s, v, i) => s + v * end[i], 0) < 0 ? -1 : 1;
  const blended = start.map((v, k) => v * (1 - f) + end[k] * sign * f);
  return rotation ? normalize(blended) : blended;
}
function channelData(clip, doc, access) {
  check(clip.channels.length > 0 && clip.channels.length <= 384, 'Too many animation channels.');
  let seconds = 0,
    samples = 0;
  const channels = clip.channels.map((channel) => {
    const { path, node } = channel.target;
    check(
      ['translation', 'rotation', 'scale'].includes(path) && doc.nodes[nat(node)] && !doc.nodes[node].matrix,
      'Unsupported animation target.',
    );
    const sampler = clip.samplers?.[nat(channel.sampler)];
    check(
      ['LINEAR', 'STEP'].includes(sampler.interpolation ?? 'LINEAR'),
      'Export LINEAR or STEP animation channels.',
    );
    const times = access(sampler.input, 'SCALAR', [5126], 2048);
    const values = access(sampler.output, path === 'rotation' ? 'VEC4' : 'VEC3', [5126], 2048);
    check(times.count === values.count && (samples += times.count) < 120000, 'Invalid animation sampler.');
    for (let i = 0; i < times.count; i++)
      check(times.get(i) >= 0 && (!i || times.get(i) > times.get(i - 1)), 'Animation times must increase.');
    seconds = Math.max(seconds, times.get(times.count - 1));
    return { path, node, times, values, step: sampler.interpolation === 'STEP' };
  });
  return { channels, seconds: Math.max(0.01, Math.min(12, seconds)) };
}
function pose(doc, order, parents, skin, inverse, channels = [], seconds = 0) {
  const nodes = doc.nodes.map(({ translation, rotation, scale, matrix }) => ({
    translation,
    rotation,
    scale,
    matrix,
  }));
  for (const ch of channels) nodes[ch.node][ch.path] = sample(ch, seconds);
  const world = [];
  for (const i of order) world[i] = mul(world[parents[i]] ?? identity, matrix(nodes[i]));
  return skin.joints.map((node, k) => mul(world[node], inverse[k]));
}
function bakeClip(name, seconds, bones, at) {
  const frames = Math.min(61, 1 + Math.ceil(seconds * 18)),
    mats = new Float32Array(frames * bones.length * 12);
  let index = 0,
    peak = 0.00001;
  for (let i = 0; i < frames; i++) {
    for (const m of at((seconds * i) / (frames - 1)))
      for (let j = 0; j < 3; j++)
        for (let k = 0; k < 4; k++) {
          const v = m[j + k * 4];
          peak = Math.max(peak, Math.abs(v));
          mats[index++] = v;
        }
  }
  check(peak <= 128, 'Animation is outside the normalized stage.');
  const data = encodeBytes(Int16Array.from(mats, (n) => Math.round((n * 32767) / peak)));
  return { name, seconds, frames, peak, data };
}
export async function importRigGlb(buffer, { decodeImage = image, clipIndices } = {}) {
  const { doc, bin } = read(buffer);
  check(
    doc.asset?.version === '2.0' &&
      doc.buffers?.length === 1 &&
      doc.buffers[0].uri == null &&
      !doc.extensionsRequired?.length &&
      doc.skins?.length === 1 &&
      doc.nodes?.length <= 128,
    'Use a single embedded GLB 2.0 skin without compression or external files.',
  );
  check(!doc.images?.some((item) => item.uri != null), 'External images are not supported.');
  const { access, viewAt } = reader(doc, bin);
  const order = [],
    parents = [];
  function walk(i, parent) {
    const node = doc.nodes[nat(i)];
    check(node && !node.extensions && parents[i] === undefined, 'Invalid GLB hierarchy.');
    parents[i] = parent;
    order.push(i);
    for (const child of node.children ?? []) walk(child, i);
  }
  for (const i of doc.scenes[nat(doc.scene ?? 0)].nodes) walk(i, -1);
  const skin = doc.skins[0];
  check(skin?.joints?.length > 0 && skin.joints.length <= MAX_JOINTS, 'Use up to 48 joints.');
  const bones = skin.joints.map((i) => {
    check(parents[nat(i)] !== undefined, 'Joint outside active scene.');
    return clean(doc.nodes[i].name, 'Joint ' + i);
  });
  const inverseStream =
    skin.inverseBindMatrices == null ? null : access(skin.inverseBindMatrices, 'MAT4', [5126], MAX_JOINTS);
  const inverse = bones.map((_, k) => (inverseStream ? inverseStream.vec(k) : identity));
  const { points, faces, joints, weights, normals, uv, imageId } = meshData(doc, order, access, bones);
  const bind = pose(doc, order, parents, skin, inverse);
  const reference = affine(points),
    world = affine(
      points.map((v, i) => {
        const sum = [0, 0, 0];
        for (let k = i * 4; k < i * 4 + 4; k++)
          if (weights[k]) {
            const p = point(bind[joints[k]], v);
            for (let j = 0; j < 3; j++) sum[j] += (p[j] * weights[k]) / 255;
          }
        return sum;
      }),
    );
  const vertices = points.flatMap((p) => point(reference.to, p).map((n) => Math.round(n * 10000)));
  const normalizePose = (palette) => palette.map((m) => mul(world.to, mul(m, reference.from)));
  const animations = doc.animations ?? [];
  const { all, selected: defaultIndices } = choices(animations);
  const selected = clipIndices ?? defaultIndices;
  check(
    Array.isArray(selected) &&
      selected.length <= MAX_CLIPS &&
      new Set(selected).size === selected.length &&
      selected.every((i) => Number.isInteger(i) && i >= 0 && i < animations.length),
    'Choose up to 12 unique clips.',
  );
  const clips = selected.map((i) => {
    const { channels, seconds } = channelData(animations[nat(i)], doc, access);
    return bakeClip(all[i].name, seconds, bones, (t) =>
      normalizePose(pose(doc, order, parents, skin, inverse, channels, t)),
    );
  });
  if (!clips.length) clips.push(bakeClip('Bind pose', 1, bones, () => normalizePose(bind)));
  const origins = inverse.flatMap((m) =>
    point(reference.to, jointOrigin(m)).map((n) => Math.round(n * 10000)),
  );
  const ancestor = skin.joints.map((node) => {
    for (let i = parents[node]; i !== -1; i = parents[i]) {
      const joint = skin.joints.indexOf(i);
      if (joint >= 0) return joint;
    }
    return -1;
  });
  const rig = { bones, joints, weights, normals, uv, clips, origins, parents: ancestor };
  if (imageId != null) {
    const src = doc.images[imageId],
      { start, length } = viewAt(src.bufferView);
    check(['image/png', 'image/jpeg', 'image/webp'].includes(src.mimeType), 'Use PNG, JPEG or WebP.');
    rig.texture = await decodeImage(new Uint8Array(bin.buffer, bin.byteOffset + start, length), src.mimeType);
  }
  const mesh = normalizeRigMesh({ vertices, faces, rig });
  check(rigCost(mesh) <= MAX_RIG_BYTES, 'Use fewer clips or triangles to stay within the 3 MiB rig budget.');
  return mesh;
}
