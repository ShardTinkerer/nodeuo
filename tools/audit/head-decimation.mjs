// Offline endpoint-only quadric decimation. Every retained index still
// addresses the same point in every morph target and in the neutral mesh.
function normal([ax, ay, az], [bx, by, bz], [cx, cy, cz]) {
  const u = bx - ax,
    v = by - ay,
    w = bz - az;
  const x = cx - ax,
    y = cy - ay,
    z = cz - az;
  return [v * z - w * y, w * x - u * z, u * y - v * x];
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const distance2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

// Store the upper triangle of the symmetric plane-error matrix.
function accumulate(q, n, p) {
  const length = Math.sqrt(dot(n, n));
  if (!length) return;
  const plane = [n[0] / length, n[1] / length, n[2] / length, -dot(n, p) / length];
  for (let i = 0, k = 0; i < 4; i++) for (let j = i; j < 4; j++) q[k++] += plane[i] * plane[j];
}

function error(q, [x, y, z]) {
  return Math.max(
    0,
    q[0] * x * x +
      q[4] * y * y +
      q[7] * z * z +
      q[9] +
      2 * (x * (q[1] * y + q[2] * z + q[3]) + y * (q[5] * z + q[6]) + z * q[8]),
  );
}

export function simplifyHead(points, triangles, locked, goal) {
  const faces = new Set();
  const fan = points.map(() => new Set());
  const near = points.map(() => new Set());
  const quadrics = points.map(() => new Float64Array(10));
  const edges = new Map();
  const fixed = new Set(locked);
  for (const triangle of triangles) {
    const ids = [...triangle];
    const n = normal(...ids.map((i) => points[i]));
    const face = { ids, n, original: n };
    faces.add(face);
    for (let k = 0; k < 3; k++) {
      const i = ids[k],
        j = ids[(k + 1) % 3];
      fan[i].add(face);
      near[i].add(j);
      near[j].add(i);
      accumulate(quadrics[i], n, points[i]);
      const key = Math.min(i, j) * points.length + Math.max(i, j);
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  // Keep the entire open rim, including the mirror seam and neck.
  for (const [key, count] of edges) {
    if (count === 2) continue;
    fixed.add(Math.floor(key / points.length));
    fixed.add(key % points.length);
  }

  function safe(from, to) {
    // The link of an interior edge must consist of exactly its two
    // opposite vertices. Extra shared neighbours would pinch a hole.
    let shared = 0,
      removed = 0;
    for (const v of near[from]) if (near[to].has(v)) shared++;
    if (shared !== 2) return false;
    for (const f of fan[from]) {
      const i = f.ids.indexOf(from);
      const a = f.ids[(i + 1) % 3],
        b = f.ids[(i + 2) % 3];
      if (a === to || b === to) {
        removed++;
        continue;
      }
      if (near[to].has(a) && near[to].has(b)) {
        for (const other of fan[to]) if (other.ids.includes(a) && other.ids.includes(b)) return false;
      }
      // Reject local flips and cumulative folds, including a collapse
      // that leaves a virtually zero-area triangle along a feature.
      const n = normal(points[to], points[a], points[b]);
      const area2 = dot(n, n);
      const longest2 = Math.max(
        distance2(points[to], points[a]),
        distance2(points[to], points[b]),
        distance2(points[a], points[b]),
      );
      // The shortest altitude must be at least 12% of the longest edge.
      if (
        area2 <= (0.12 * longest2) ** 2 ||
        dot(n, f.n) <= 0.4 * Math.sqrt(area2 * dot(f.n, f.n)) ||
        dot(n, f.original) <= 0.1 * Math.sqrt(area2 * dot(f.original, f.original))
      )
        return false;
    }
    return removed === 2;
  }

  // The head is small enough to rescan all directed edges. Stable ordering
  // avoids a mutable heap and tie-dependent output between repeated bakes.
  const active = new Set(points.keys());
  for (const i of fixed) active.delete(i);
  while (faces.size - 2 >= goal) {
    let from,
      to,
      best = Infinity;
    for (const i of active) {
      for (const j of near[i]) {
        // A small length penalty keeps planar areas evenly sampled.
        const score =
          error(quadrics[i], points[j]) +
          error(quadrics[j], points[j]) +
          0.005 * distance2(points[i], points[j]);
        if (score >= best || !safe(i, j)) continue;
        best = score;
        from = i;
        to = j;
      }
    }
    if (from == null) break;
    active.delete(from);
    for (const f of fan[from]) {
      if (f.ids.includes(to)) {
        faces.delete(f);
        for (const v of f.ids) fan[v].delete(f);
      } else {
        f.ids[f.ids.indexOf(from)] = to;
        f.n = normal(...f.ids.map((v) => points[v]));
        fan[to].add(f);
      }
    }
    for (const v of near[from]) {
      near[v].delete(from);
      if (v !== to) {
        near[v].add(to);
        near[to].add(v);
      }
    }
    for (let k = 0; k < 10; k++) quadrics[to][k] += quadrics[from][k];
  }
  return Array.from(faces, (f) => f.ids);
}
