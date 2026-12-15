import { MAX_FACES } from '../../../client/src/shared/model-catalogue.js';

// Local static geometry only. No glTF extension, URI, image, skeleton, animation,
// script, or name is ever evaluated, fetched, or sent to the game server.
export const MAX_GLB_BYTES = 2 * 1024 * 1024;
function requireValue(test, message = 'Invalid GLB structure.') {
  if (!test) throw Error(message);
}
function natural(n) {
  requireValue(Number.isSafeInteger(n) && n >= 0 && n <= MAX_GLB_BYTES);
  return n;
}
function vec(v, n) {
  requireValue(
    Array.isArray(v) && v.length === n && v.every(Number.isFinite),
    'Invalid GLB transform or colour.',
  );
  return v;
}
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function local(node) {
  if (node.matrix) {
    requireValue(!node.translation && !node.rotation && !node.scale);
    const m = vec(node.matrix, 16);
    requireValue(m[3] === 0 && m[7] === 0 && m[11] === 0 && m[15] === 1);
    return m;
  }
  const [x, y, z, w] = vec(node.rotation ?? [0, 0, 0, 1], 4);
  requireValue(Math.abs(x * x + y * y + z * z + w * w - 1) < 0.001, 'Invalid GLB rotation.');
  const [a, b, c] = vec(node.scale ?? [1, 1, 1], 3);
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
    ...vec(node.translation ?? [0, 0, 0], 3),
    1,
  ];
}
function transform(m, n) {
  return n.map((_, i) => {
    const r = i % 4,
      c = i - r;
    return m[r] * n[c] + m[r + 4] * n[c + 1] + m[r + 8] * n[c + 2] + m[r + 12] * n[c + 3];
  });
}
function pigment(material) {
  requireValue(
    (material?.alphaMode ?? 'OPAQUE') === 'OPAQUE' && !material?.pbrMetallicRoughness?.baseColorTexture,
    'Only opaque, flat GLB materials are supported.',
  );
  const values = vec(material?.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1], 4);
  requireValue(
    values.every((n) => n >= 0 && n <= 1),
    'GLB base colour is out of range.',
  );
  const srgb = (n) => Math.round(255 * (n <= 0.0031308 ? 12.92 * n : 1.055 * n ** (1 / 2.4) - 0.055));
  return (srgb(values[0]) << 16) | (srgb(values[1]) << 8) | srgb(values[2]);
}

export function importGlb(buffer) {
  requireValue(
    buffer instanceof ArrayBuffer && buffer.byteLength >= 32 && buffer.byteLength <= MAX_GLB_BYTES,
    'Choose a GLB up to 2 MiB.',
  );
  const source = new DataView(buffer);
  const word = (offset) => source.getUint32(offset, true);
  requireValue(
    word(0) === 0x46546c67 && word(4) === 2 && word(8) === buffer.byteLength && word(16) === 0x4e4f534a,
    'Expected a binary glTF 2.0 file.',
  );
  const size = word(12),
    start = 20 + size;
  requireValue(
    size % 4 === 0 &&
      start + 8 <= buffer.byteLength &&
      word(start + 4) === 0x004e4942 &&
      start + 8 + word(start) === buffer.byteLength &&
      word(start) % 4 === 0,
    'Missing embedded GLB binary data.',
  );
  const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(buffer, 20, size)));
  requireValue(
    data?.asset?.version === '2.0' &&
      data.buffers?.length === 1 &&
      !('uri' in data.buffers[0]) &&
      !data.extensionsRequired?.length &&
      !data.skins?.length &&
      !data.animations?.length &&
      !data.images?.length &&
      !data.textures?.length,
    'Export static, uncompressed GLB with flat colours, no textures, animations or external files.',
  );
  const bytes = natural(data.buffers[0].byteLength);
  requireValue(bytes <= word(start) && word(start) - bytes < 4);
  const bin = new DataView(buffer, start + 8, bytes);
  function accessor(slot, index) {
    const acc = data.accessors?.[natural(slot)];
    requireValue(acc && !acc.sparse && !acc.normalized && !acc.extensions, 'Unsupported GLB accessor.');
    const view = data.bufferViews?.[natural(acc.bufferView)];
    requireValue(
      view?.buffer === 0 && !view.extensions,
      'Only embedded, uncompressed geometry is supported.',
    );
    const count = natural(acc.count);
    const code = acc.componentType;
    requireValue(
      index
        ? acc.type === 'SCALAR' && [5121, 5123, 5125].includes(code)
        : acc.type === 'VEC3' && code === 5126,
      'Unsupported GLB vertex format.',
    );
    const width = index ? (code === 5121 ? 1 : code === 5123 ? 2 : 4) : 12;
    const stride = natural(view.byteStride ?? width);
    const offset = natural(view.byteOffset ?? 0),
      length = natural(view.byteLength);
    const skip = natural(acc.byteOffset ?? 0);
    requireValue(
      count &&
        stride >= width &&
        stride <= 252 &&
        offset + length <= bytes &&
        skip + (count - 1) * stride + width <= length,
      'GLB accessor outside its buffer.',
    );
    const at = (i) => offset + skip + i * stride;
    return {
      count,
      at,
      index: (i) =>
        width === 1
          ? bin.getUint8(at(i))
          : width === 2
            ? bin.getUint16(at(i), true)
            : bin.getUint32(at(i), true),
    };
  }
  const points = [],
    colors = [];
  let triangles = 0;
  function primitive(p, m) {
    requireValue(
      (p.mode ?? 4) === 4 && !p.targets && !p.extensions,
      'Only static GLB triangles are supported.',
    );
    const vertices = accessor(p.attributes?.POSITION, false);
    const indices = p.indices == null ? null : accessor(p.indices, true);
    const n = indices?.count ?? vertices.count;
    triangles += n / 3;
    requireValue(n % 3 === 0 && triangles <= MAX_FACES, 'Use up to ' + MAX_FACES + ' triangles per model.');
    const material = p.material == null ? null : data.materials?.[natural(p.material)];
    requireValue(p.material == null || material);
    const color = pigment(material);
    for (let i = 0; i < n; i++) {
      const index = indices ? indices.index(i) : i;
      requireValue(index < vertices.count, 'GLB vertex index out of bounds.');
      const at = vertices.at(index);
      const x = bin.getFloat32(at, true),
        y = bin.getFloat32(at + 4, true),
        z = bin.getFloat32(at + 8, true);
      const xyz = [0, 1, 2].map((j) => m[j] * x + m[j + 4] * y + m[j + 8] * z + m[j + 12]);
      requireValue(
        xyz.every((v) => Number.isFinite(v) && Math.abs(v) <= 1e8),
        'Invalid GLB vertex.',
      );
      points.push(xyz);
      if (i % 3 === 0) colors.push(color);
    }
  }
  requireValue(
    Array.isArray(data.nodes) && data.nodes.length <= 512 && Array.isArray(data.meshes),
    'GLB requires mesh nodes.',
  );
  const seen = new Set();
  function visit(index, parent, depth) {
    const node = data.nodes[natural(index)];
    requireValue(
      node && depth <= 32 && !seen.has(index) && node.skin == null && !node.extensions,
      'GLB hierarchy must be a static tree up to 32 levels deep.',
    );
    seen.add(index);
    const matrix = transform(parent, local(node));
    if (node.mesh != null) {
      const mesh = data.meshes[natural(node.mesh)];
      requireValue(Array.isArray(mesh?.primitives));
      for (const p of mesh.primitives) primitive(p, matrix);
    }
    for (const child of node.children ?? []) visit(child, matrix, depth + 1);
  }
  const roots = data.scenes?.[natural(data.scene ?? 0)]?.nodes;
  requireValue(Array.isArray(roots), 'GLB needs a default scene.');
  for (const root of roots) visit(root, identity, 0);
  requireValue(points.length, 'The GLB scene is empty.');
  // Normalise to one unit on the longest axis, centred at the footprint and
  // grounded on Y. Quantisation also deduplicates transformed shared vertices.
  const lo = [0, 1, 2].map((i) => Math.min(...points.map((p) => p[i])));
  const hi = [0, 1, 2].map((i) => Math.max(...points.map((p) => p[i])));
  const length = Math.max(...hi.map((n, i) => n - lo[i]));
  requireValue(length > 1e-8, 'GLB has no extent.');
  const anchor = [(hi[0] + lo[0]) / 2, lo[1], (hi[2] + lo[2]) / 2];
  const vertices = [],
    faces = [],
    keys = new Map();
  for (let i = 0; i < points.length; i++) {
    const xyz = points[i].map((n, j) => Math.round(((n - anchor[j]) * 10000) / length));
    const key = xyz.join(',');
    if (!keys.has(key)) {
      keys.set(key, vertices.length / 3);
      vertices.push(...xyz);
    }
    faces.push(keys.get(key));
    if (i % 3 === 2) faces.push(colors[(i - 2) / 3]);
  }
  return { vertices, faces };
}
