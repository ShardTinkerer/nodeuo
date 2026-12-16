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
  // Split dense rooms by storey. A temple wall can hide a furnished
  // room without also hiding the roof that shares its ground cell.
  const storeys = data.length >= 12000 * TRIANGLE_SIZE;
  for (let i = 0, k = 0; i < data.length; i += TRIANGLE_SIZE, k++) {
    const x = Math.floor(data[i] / 6),
      z = Math.floor(data[i + 2] / 6);
    const level = storeys ? Math.floor((data[i + 1] * 7 + 2) / 20) : 0;
    const id = (x + 128) * 256 + z + level * 65536;
    let group = cells.get(id);
    if (!group) {
      group = {
        id: buckets.length,
        displacement: 0.01,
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
    // Pad both horizontal axes. A front can change direction before
    // the next scenery build. Rigid floors keep their tighter bounds.
    const kind = data[i + 8];
    if (kind === 34 || kind === 35) group.displacement = 0.83;
    else if (kind === 10 || kind === 19 || kind === 45 || kind === 46 || kind === 47)
      group.displacement = Math.max(group.displacement, 0.47);
    else if (data[i + 7] >= 30 && data[i + 7] <= 33) group.displacement = Math.max(group.displacement, 0.19);
    else if (kind === 2) group.displacement = Math.max(group.displacement, 0.094);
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
    group.extent = group.hi.map((v, i) => v - group.center[i] + group.displacement);
    group.radius = Math.hypot(...group.extent);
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
export function visibleGroups(groups, { basis: b, eye, lens: [w, h] }, selected = [], cutawayY = Infinity) {
  selected.length = 0;
  // Plane support of the actual box is tighter than its sphere, especially
  // for tall walls or long beams that would keep entire streets visible.
  const planes = [];
  for (const [k, scale] of [
    [0, w],
    [0, -w],
    [3, h],
    [3, -h],
  ]) {
    planes.push([b[6] + b[k] * scale, b[7] + b[k + 1] * scale, b[8] + b[k + 2] * scale]);
  }
  outer: for (const group of groups) {
    const { center: c, extent: e, radius: r } = group;
    if (group.lo?.[1] > cutawayY) continue;
    const x = c[0] - eye[0],
      y = c[1] - eye[1],
      z = c[2] - eye[2];
    const d = x * b[6] + y * b[7] + z * b[8];
    const depth = e ? Math.abs(b[6]) * e[0] + Math.abs(b[7]) * e[1] + Math.abs(b[8]) * e[2] : r;
    if (d + depth < 0.05) continue;
    for (const p of planes) {
      const support = e
        ? Math.abs(p[0]) * e[0] + Math.abs(p[1]) * e[1] + Math.abs(p[2]) * e[2]
        : r * Math.hypot(...p);
      if (x * p[0] + y * p[1] + z * p[2] < -support) continue outer;
    }
    group.depth = d - depth;
    selected.push(group);
  }
  return selected.sort((a, b) => a.depth - b.depth);
}

// Equal-length or prefix-preserving updates can reuse a previous GL buffer.
// Compare the occupied range only. Trailing capacity belongs to the allocator.
export function changedRange(previous, next) {
  let start = 0,
    end = next.length;
  if (previous) {
    const n = Math.min(previous.length, end);
    while (start < n && previous[start] === next[start]) start++;
    if (previous.length === next.length) {
      while (end > start && previous[end - 1] === next[end - 1]) end--;
    }
  }
  return { start, end };
}
