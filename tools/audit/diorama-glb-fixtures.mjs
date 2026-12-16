// Original multi-material fixture, generated entirely in memory. A fitted
// crown makes clipping, orientation and loss of material colours visible.
export function circlet() {
  const brass = [],
    rim = [],
    gems = [];
  const point = (i, r, h) => [Math.sin((i * Math.PI) / 12) * r, h, Math.cos((i * Math.PI) / 12) * r * 1.08];
  const ring = (i) => [
    point(i, 0.42, 0.02),
    point(i, 0.49, 0),
    point(i, 0.5, 0.04),
    point(i, 0.48, 0.06),
    point(i, 0.49, 0.14),
    point(i, 0.54, i % 3 ? 0.16 : i % 24 ? 0.34 : 0.46),
    point(i, 0.43, 0.13),
  ];
  for (let i = 0; i < 24; i++) {
    const a = ring(i),
      b = ring(i + 1);
    for (let j = 0; j < a.length; j++) {
      const k = (j + 1) % a.length;
      (j % 2 ? rim : brass).push(a[j], b[j], b[k], a[j], b[k], a[k]);
    }
    if (i % 3) continue;
    const corners = [
      point(i, 0.54, 0.27),
      point(i + 0.52, 0.53, 0.15),
      point(i, 0.53, 0.05),
      point(i - 0.52, 0.53, 0.15),
    ];
    for (let j = 0; j < 4; j++) gems.push(corners[j], corners[(j + 1) % 4], point(i, 0.61, 0.15));
  }
  return glb(
    [brass, rim, gems],
    [
      [0.52, 0.21, 0.032, 1],
      [1, 0.71, 0.2, 1],
      [0.06, 0.84, 0.63, 1],
    ],
  );
}
export function glb(parts, colors = [[1, 1, 1, 1]]) {
  const bytes = Buffer.from(new Float32Array(parts.flat(2)).buffer);
  let offset = 0;
  const accessors = parts.map((part) => {
    const record = {
      bufferView: 0,
      byteOffset: offset,
      componentType: 5126,
      type: 'VEC3',
      count: part.length,
    };
    offset += part.length * 12;
    return record;
  });
  const definition = JSON.stringify({
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    buffers: [{ byteLength: bytes.length }],
    bufferViews: [{ buffer: 0, byteLength: bytes.length }],
    accessors,
    materials: colors.map((baseColorFactor) => ({ pbrMetallicRoughness: { baseColorFactor } })),
    meshes: [{ primitives: parts.map((_, i) => ({ attributes: { POSITION: i }, material: i })) }],
  });
  const json = Buffer.from(definition.padEnd(Math.ceil(definition.length / 4) * 4));
  const binary = (nums) => Buffer.from(new Uint32Array(nums).buffer);
  return Buffer.concat([
    binary([0x46546c67, 2, json.length + bytes.length + 28, json.length, 0x4e4f534a]),
    json,
    binary([bytes.length, 0x004e4942]),
    bytes,
  ]);
}

// A hand-sized brass orrery with a turquoise star. No external files.
export function orrery() {
  const brass = [],
    rim = [],
    jewel = [];
  const point = (i, r, z) => [Math.cos((i * Math.PI) / 12) * r, 0.687 + Math.sin((i * Math.PI) / 12) * r, z];
  for (let i = 0; i < 24; i++) {
    const slice = (j) => [
      point(j, 0.23, -0.025),
      point(j, 0.251, 0),
      point(j, 0.23, 0.025),
      point(j, 0.213, 0),
    ];
    const a = slice(i),
      b = slice(i + 1);
    for (let j = 0; j < 4; j++) {
      const k = (j + 1) % 4;
      (j % 2 ? brass : rim).push(a[j], b[j], b[k], a[j], b[k], a[k]);
    }
    const gem = (j) => point(j, j % 3 ? 0.092 : 0.15, 0);
    for (const z of [-1, 1]) {
      jewel.push(gem(i), gem(i + 1), point(i, 0, 0.112 * z));
      if (i % 3 === 0) {
        rim.push(point(i - 0.86, 0.081, 0.05 * z), point(i, 0.232, 0), point(i + 0.86, 0.081, 0.05 * z));
        brass.push(point(i - 0.83, 0.222, 0), point(i, 0.286, 0.018 * z), point(i + 0.83, 0.222, 0));
      }
    }
  }
  for (const [h, y, w, t, material] of [
    [0, 0.066, 0.054, 0.044, rim],
    [0.066, 0.377, 0.039, 0.037, brass],
    [0.377, 0.415, 0.037, 0.089, rim],
    [0.415, 0.466, 0.089, 0.059, brass],
  ]) {
    const at = (i, y, d) => [Math.sin((i * Math.PI) / 6) * d, y, Math.cos((i * Math.PI) / 6) * d];
    for (let i = 0; i < 12; i++) {
      const a = at(i, h, w),
        b = at(i + 1, h, w),
        c = at(i + 1, y, t),
        d = at(i, y, t);
      material.push(a, b, c, a, c, d);
    }
  }
  return glb(
    [brass, rim, jewel],
    [
      [0.4, 0.136, 0.029, 1],
      [1, 0.68, 0.215, 1],
      [0.03, 0.86, 0.92, 1],
    ],
  );
}
