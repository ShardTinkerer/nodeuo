// Fit a linear blend skin to the actual deformation of the authored figure.
// Landmarks are chosen in pose space as well as bind space. A folded wing
// should not pick up a nearby foreleg just because they touch at rest.
export function bind(sites, samples, scale) {
  const anchors = [],
    count = Math.min(42, Math.max(12, Math.round(Math.sqrt(sites.length) * 1.25)));
  const baseCount = sites.findIndex((p) => p.between) < 0 ? sites.length : sites.findIndex((p) => p.between);
  for (const p of sites) {
    const vector = p.pos.map((x) => x * 0.17);
    for (const sample of samples) {
      for (let axis = 0; axis < 3; axis++) {
        const d = p.between
          ? (sites[p.between[0]].vector[vector.length] + sites[p.between[1]].vector[vector.length]) * 0.5
          : sample[p.at + axis] - p.pos[axis];
        vector.push(d);
      }
    }
    p.vector = vector;
    p.best = [Infinity, Infinity, Infinity, Infinity];
    p.ids = [0, 0, 0, 0];
  }
  // Start at the centre of mass, then sample the least represented movement.
  const centre = [0, 0, 0];
  for (const site of sites) for (let d = 0; d < 3; d++) centre[d] += site.pos[d] / sites.length;
  let next = 0,
    closest = Infinity;
  for (let i = 0; i < baseCount; i++) {
    const [x, y, z] = sites[i].pos;
    const d = (x - centre[0]) ** 2 + (y - centre[1]) ** 2 + (z - centre[2]) ** 2;
    if (d < closest) {
      closest = d;
      next = i;
    }
  }
  while (anchors.length < count) {
    const anchor = sites[next],
      j = anchors.length;
    const v = anchor.vector;
    let far = 0;
    let parent = -1,
      distance = Infinity;
    for (let i = 0; i < anchors.length; i++) {
      const p = anchors[i].pos;
      const d = (p[0] - v[0] / 0.17) ** 2 + (p[1] - v[1] / 0.17) ** 2 + (p[2] - v[2] / 0.17) ** 2;
      if (d < distance) {
        distance = d;
        parent = i;
      }
    }
    anchors.push({ pos: anchor.pos, parent, sites: [], mass: 0 });
    for (let i = 0; i < sites.length; i++) {
      const { vector, best, ids } = sites[i];
      let d = 0;
      for (let k = 0; k < v.length; k++) {
        const x = vector[k] - v[k];
        d += x * x;
      }
      let r = 3;
      if (d < best[r]) {
        while (r && d < best[r - 1]) {
          best[r] = best[r - 1];
          ids[r] = ids[r - 1];
          r--;
        }
        best[r] = d;
        ids[r] = j;
      }
      if (i < baseCount && best[0] > far) {
        far = best[0];
        next = i;
      }
    }
    if (far < scale * scale * 0.00001) break;
  }
  for (const p of sites) {
    const { ids, best } = p;
    const w = best.map((d) => 1 / (d + scale * scale * 0.00001) ** 2);
    const sum = w[0] + w[1] + w[2] + w[3];
    for (let k = 1; k < 4; k++) w[k] = Math.round((255 * w[k]) / sum);
    w[0] = 255 - w[1] - w[2] - w[3];
    p.weights = w;
    if (!p.between)
      for (let k = 0; k < 4 && w[k]; k++) {
        const bone = anchors[ids[k]],
          weight = w[k] ** 2;
        bone.sites.push({ p, weight });
        bone.mass += weight;
      }
  }
  for (const bone of anchors) {
    const center = [0, 0, 0];
    for (const { p, weight } of bone.sites)
      for (let d = 0; d < 3; d++) center[d] += (p.pos[d] * weight) / bone.mass;
    bone.pos = center;
  }
  return anchors;
}

// Absolute orientation by the principal eigenvector of Horn's symmetric
// quaternion matrix. The diagonal shift keeps the iteration on the positive
// eigenvalue even for a thin, nearly planar wing or a single-point cluster.
function transform(bone, frame, scale, out, offset) {
  const [x, y, z] = bone.pos;
  let tx = 0,
    ty = 0,
    tz = 0;
  let xx = 0,
    xy = 0,
    xz = 0,
    yx = 0,
    yy = 0,
    yz = 0,
    zx = 0,
    zy = 0,
    zz = 0;
  for (const { p, weight } of bone.sites) {
    const k = p.at,
      a = p.pos[0] - x,
      b = p.pos[1] - y,
      c = p.pos[2] - z;
    const u = frame[k] * weight,
      v = frame[k + 1] * weight,
      w = frame[k + 2] * weight;
    tx += u;
    ty += v;
    tz += w;
    xx += a * u;
    xy += a * v;
    xz += a * w;
    yx += b * u;
    yy += b * v;
    yz += b * w;
    zx += c * u;
    zy += c * v;
    zz += c * w;
  }
  const shift =
    Math.sqrt(3 * (xx * xx + xy * xy + xz * xz + yx * yx + yy * yy + yz * yz + zx * zx + zy * zy + zz * zz)) +
    1e-8;
  const a = shift + xx + yy + zz,
    b = shift + xx - yy - zz,
    c = shift - xx + yy - zz,
    d = shift - xx - yy + zz;
  const h = yz - zy,
    i = zx - xz,
    j = xy - yx,
    k = xy + yx,
    l = xz + zx,
    m = yz + zy;
  let qw = 1,
    qx = 0,
    qy = 0,
    qz = 0;
  for (let r = 0; r < 7; r++) {
    const w = qw * a + qx * h + qy * i + qz * j,
      u = qw * h + qx * b + qy * k + qz * l,
      v = qw * i + qx * k + qy * c + qz * m,
      t = qw * j + qx * l + qy * m + qz * d;
    const len = Math.sqrt(w * w + u * u + v * v + t * t) || 1;
    qw = w / len;
    qx = u / len;
    qy = v / len;
    qz = t / len;
  }
  const write = (o, ax, ay, az, tr) => {
    out[offset + o] = ax;
    out[offset + o + 1] = ay;
    out[offset + o + 2] = az;
    out[offset + o + 3] = (tr / bone.mass - x * ax - y * ay - z * az) / scale;
  };
  write(0, 1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - qw * qz), 2 * (qx * qz + qw * qy), tx);
  write(4, 2 * (qx * qy + qw * qz), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz - qw * qx), ty);
  write(8, 2 * (qx * qz - qw * qy), 2 * (qy * qz + qw * qx), 1 - 2 * (qx * qx + qy * qy), tz);
}
export function fit(anchors, frame, scale) {
  const result = new Float32Array(anchors.length * 12);
  for (let i = 0; i < anchors.length; i++) transform(anchors[i], frame, scale, result, 12 * i);
  if (!result.every(Number.isFinite)) throw Error('Non-finite skin palette');
  return result;
}
