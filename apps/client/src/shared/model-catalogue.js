// The studio, server and isolated worker speak only this numeric, declarative format.
// No GLB, images, JS, paths or glTF extension data are published to the client.
export const MODEL_KINDS = { art: 'Item / static', body: 'Mobile body', multi: 'Multi / house' };
// Built-in rigs are reusable as animated bodies or stationary sculptures.
export const MODEL_CREATURES = {
  wyrm: [12, 'Dragon', '#824239'],
  demon: [9, 'Daemon', '#993e37'],
  troll: [53, 'Troll', '#757a5a'],
  orc: [7, 'Orc', '#6a784d'],
  skeleton: [50, 'Skeleton', '#bbae94'],
  earth: [14, 'Earth elemental', '#89654f'],
  fire: [15, 'Fire elemental', '#f79860'],
  serpent: [21, 'Serpent', '#477265'],
};
export const MODEL_SHAPES = {
  beacon: 'Wayfarer’s lantern',
  shrine: 'Runic obelisk',
  arch: 'Masonry gateway',
  sentinel: 'Clockwork guardian',
  tower: 'Watchtower',
  ...Object.fromEntries(Object.entries(MODEL_CREATURES).map(([key, [, name]]) => [key, name])),
  glb: 'Imported GLB',
};
export const MODEL_MATERIALS = {
  plain: [0, 'Paint'],
  oak: [3, 'Oak'],
  masonry: [4, 'Ashlar'],
  plaster: [5, 'Plaster'],
  shingle: [6, 'Shingles'],
  brick: [8, 'Brick'],
  iron: [16, 'Iron'],
  glow: [18, 'Arcane glow'],
};
export const MAX_MODEL_BYTES = 1024 * 1024;
export const MAX_FACES = 2400;
export const MAX_CATALOGUE_FACES = 12000;
export const MODEL_RANGE = { scale: [0.1, 8], yaw: [-180, 180], lift: [-2, 4] };
export const MAX_ENTRIES = 256;

function check(condition, message) {
  if (!condition) throw Error(message);
}
function options(value, table, label) {
  check(typeof value === 'string' && Object.hasOwn(table, value), 'Unknown ' + label + '.');
  return value;
}
function packedMesh(mesh) {
  const { vertices, faces } = mesh ?? {};
  check(
    Array.isArray(vertices) &&
      vertices.length >= 9 &&
      vertices.length <= MAX_FACES * 9 &&
      vertices.length % 3 === 0,
    'Invalid GLB vertex list.',
  );
  check(
    Array.isArray(faces) && faces.length >= 4 && faces.length <= MAX_FACES * 4 && faces.length % 4 === 0,
    'Invalid GLB triangle list.',
  );
  for (let i = 0; i < vertices.length; i++) {
    const n = vertices[i];
    check(Number.isInteger(n) && n >= -10000 && n <= 10000, 'Invalid GLB coordinate.');
  }
  for (let i = 0; i < faces.length; i++) {
    const n = faces[i];
    check(
      Number.isInteger(n) && n >= 0 && n < (i % 4 === 3 ? 0x1000000 : vertices.length / 3),
      'Invalid GLB index or material colour.',
    );
  }
  // An invisible model after quantization must not replace a real object.
  let visible = false;
  for (let i = 0; i < faces.length && !visible; i += 4) {
    const a = faces[i] * 3,
      b = faces[i + 1] * 3,
      c = faces[i + 2] * 3;
    for (let j = 0; j < 3; j++) {
      const k = (j + 1) % 3;
      if (
        (vertices[b + j] - vertices[a + j]) * (vertices[c + k] - vertices[a + k]) !==
        (vertices[b + k] - vertices[a + k]) * (vertices[c + j] - vertices[a + j])
      ) {
        visible = true;
        break;
      }
    }
  }
  check(visible, 'The imported mesh has no visible triangles.');
  return { vertices, faces };
}
export function normalizeModel(record) {
  const { kind, id, shape, material, color, scale, yaw, lift } = record ?? {};
  options(kind, MODEL_KINDS, 'ID type');
  check(Number.isInteger(id) && id >= 0 && id <= 65535, 'Enter a UO ID between 0 and 65535.');
  options(shape, MODEL_SHAPES, 'model');
  options(material, MODEL_MATERIALS, 'material');
  check(typeof color === 'string' && /^#[\da-f]{6}$/i.test(color), 'Invalid model colour.');
  const result = { kind, id, shape, material, color: color.toLowerCase(), scale, yaw, lift };
  for (const [key, [a, b]] of Object.entries(MODEL_RANGE)) {
    check(
      Number.isFinite(result[key]) && result[key] >= a && result[key] <= b,
      `Enter ${key} between ${a} and ${b}.`,
    );
  }
  if (shape === 'glb') {
    result.mesh = packedMesh(record.mesh);
    if (kind === 'body')
      check(result.mesh.faces.length <= 800 * 4, 'Use up to 800 triangles for a moving body.');
  }
  return result;
}
export function normalizeCatalogue(source) {
  check(
    source?.schema === 1 && Array.isArray(source?.entries) && source.entries.length <= MAX_ENTRIES,
    'Expected a version 1 catalogue of at most ' + MAX_ENTRIES + ' models.',
  );
  const keys = new Set();
  let total = 0;
  const entries = source.entries.map((raw) => {
    const item = normalizeModel(raw);
    const key = item.kind + ':' + item.id;
    check(!keys.has(key), 'Duplicate mapping for ' + key + '.');
    keys.add(key);
    total += (item.mesh?.faces.length ?? 0) / 4;
    check(total <= MAX_CATALOGUE_FACES, 'Imported models exceed the catalogue triangle budget.');
    return item;
  });
  return { schema: 1, entries };
}
