import { TRIANGLE_SIZE } from './diorama-geometry.js';

// Partition the *static* triangle soup in the worker. Actors keep their
// contiguous serial spans. Counting sort is linear, preserves coplanar
// material order inside a cell and needs no GPU index buffer.
export function groupScenery(mesh) {
  const { data } = mesh;
  if (data.length < 4000 * TRIANGLE_SIZE) return mesh;
  const cells = new Map(),
    buckets = [];
  const ids = new Uint16Array(data.length / TRIANGLE_SIZE);
  for (let i = 0, k = 0; i < data.length; i += TRIANGLE_SIZE, k++) {
    const x = Math.floor(data[i] / 6),
      z = Math.floor(data[i + 2] / 6);
    const id = (x + 128) * 256 + z;
    let group = cells.get(id);
    if (!group) {
      group = {
        id: buckets.length,
        start: 0,
        count: 0,
        lo: [Infinity, Infinity, Infinity],
        hi: [-Infinity, -Infinity, -Infinity],
      };
      cells.set(id, group);
      buckets.push(group);
    }
    ids[k] = group.id;
    group.count += 3;
    for (let j = i; j < i + TRIANGLE_SIZE; j += 9)
      for (let a = 0; a < 3; a++) {
        group.lo[a] = Math.min(group.lo[a], data[j + a]);
        group.hi[a] = Math.max(group.hi[a], data[j + a]);
      }
  }
  let cursor = 0;
  const offset = new Uint32Array(buckets.length);
  for (const group of buckets) {
    group.start = cursor;
    group.center = group.lo.map((v, i) => (v + group.hi[i]) * 0.5);
    group.radius = Math.hypot(...group.lo.map((v, i) => v - group.center[i])) + 0.01;
    offset[group.id] = cursor * 9;
    cursor += group.count;
  }
  const sorted = new Float32Array(data.length);
  const owners = mesh.serials && new Uint32Array(ids.length);
  for (let k = 0, i = 0; k < ids.length; k++, i += TRIANGLE_SIZE) {
    const j = ids[k],
      p = offset[j];
    if (owners) owners[p / TRIANGLE_SIZE] = mesh.serials[k];
    for (let a = 0; a < TRIANGLE_SIZE; a++) sorted[p + a] = data[i + a];
    offset[j] += TRIANGLE_SIZE;
  }
  mesh.data = sorted;
  if (owners) mesh.serials = owners;
  mesh.groups = buckets;
  return mesh;
}

// Sphere/plane tests are conservative even for long roofs extending well
// outside their bucket. Front-to-back draw order lets early depth tests
// reject interiors behind solid walls before shading them.
export function visibleGroups(groups, { basis: b, eye, lens: [w, h] }) {
  const selected = [];
  const sx = Math.hypot(w, 1),
    sy = Math.hypot(h, 1);
  for (const group of groups) {
    const { center: c, radius: r } = group;
    const x = c[0] - eye[0],
      y = c[1] - eye[1],
      z = c[2] - eye[2];
    const d = x * b[6] + y * b[7] + z * b[8];
    if (
      d + r < 0.05 ||
      Math.abs((x * b[0] + y * b[1] + z * b[2]) * w) > d + r * sx ||
      Math.abs((x * b[3] + y * b[4] + z * b[5]) * h) > d + r * sy
    )
      continue;
    group.depth = d - r;
    selected.push(group);
  }
  return selected.sort((a, b) => a.depth - b.depth);
}
