// Y is up. A local +Z axis faces forward. Keep points local until
// emission so the same mesh can dress a moving figure or a carved statue.
const rings = new Map();
function circle(n) {
  let ring = rings.get(n);
  if (!ring) {
    ring = Array.from({ length: n }, (_, i) => {
      const a = ((i + 0.5) * Math.PI * 2) / n;
      return [Math.sin(a), Math.cos(a)];
    });
    rings.set(n, ring);
  }
  return ring;
}
export function tint(color, factor) {
  return (
    (Math.min(255, ((color >> 16) & 255) * factor) << 16) |
    (Math.min(255, ((color >> 8) & 255) * factor) << 8) |
    Math.min(255, (color & 255) * factor)
  );
}
export function rig(g, x, y, z, yaw = 0, scale = 1, textured = false, build = null) {
  const s = Math.sin(yaw) * scale,
    c = Math.cos(yaw) * scale;
  function point(x0, h, z0) {
    if (build) {
      x0 *= build[0];
      h *= build[1];
      z0 *= build[2];
    }
    if (textured)
      return [x + x0 * c + z0 * s, y + h * scale, z + z0 * c - x0 * s, z0 + x0 * 0.74, h - x0 * 0.36];
    return [x + x0 * c + z0 * s, y + h * scale, z + z0 * c - x0 * s];
  }
  function quad(a, b, c, d, col, material = 0, brightness = 1) {
    g.quad(point(...a), point(...b), point(...c), point(...d), col, brightness, material);
  }
  function tri(a, b, c, col, material = 0, brightness = 1) {
    g.face(point(...a), point(...b), point(...c), col, brightness, material);
  }
  // Closed rings share a single winding, with a triangular tip at either end
  // when the contour shrinks to zero. A four-sided ring is axis-aligned.
  function taper(x, y, z, rx, rz, topX, topZ, h, col, m = 0, n = 7, leanX = 0, leanZ = 0, cap = 1) {
    const ring = circle(n);
    const extended = n === 4 ? Math.SQRT2 : 1;
    const tip = !topX && !topZ,
      bottom = !rx && !rz;
    const up = tip && point(x + leanX, y + h, z + leanZ),
      down = bottom && point(x, y, z);
    let a, b, firstA, firstB;
    for (let i = 0; i <= n; i++) {
      const [u, v] = ring[i % n];
      const p = i === n ? firstA : down || point(x + u * rx * extended, y, z + v * rz * extended);
      const q =
        i === n
          ? firstB
          : up || point(x + leanX + u * topX * extended, y + h, z + leanZ + v * topZ * extended);
      if (i === 0) {
        firstA = p;
        firstB = q;
      } else {
        if (!bottom) g.face(a, p, q, col, 1, m);
        if (!tip) g.face(q, b, a, col, 1, m);
        if (i > 1 && i < n) {
          if (!tip && cap & 1) g.face(firstB, b, q, col, 1, m);
          if (!bottom && cap & 2) g.face(firstA, p, a, col, 1, m);
        }
      }
      a = p;
      b = q;
    }
  }
  function block(x, y, z, w, h, d, c, m = 0) {
    taper(x, y, z, w / 2, d / 2, w / 2, d / 2, h, c, m, 4, 0, 0, 3);
  }
  // Ellipsoid with a flattened top. Offsets place the widest section
  // slightly below the middle, keeping leaves and fabric faceted.
  function oval(x, y, z, rx, ry, rz, c, m = 0, n = 7) {
    taper(x, y - ry, z, rx * 0.33, rz * 0.33, rx, rz, ry * 0.86, tint(c, 0.87), m, n, 0, 0, 2);
    taper(x, y - ry * 0.14, z, rx, rz, rx * 0.73, rz * 0.73, ry * 0.84, c, m, n, 0, 0, 0);
    taper(x, y + ry * 0.7, z, rx * 0.73, rz * 0.73, 0, 0, ry * 0.3, tint(c, 1.1), m, n);
  }
  // A limb, bough or rail between arbitrary endpoints.
  function link(a, b, r, s, col, m = 0, n = 5) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const length = Math.hypot(...d);
    if (length < 0.00001) return;
    const i = d[0] / length,
      j = d[1] / length,
      k = d[2] / length;
    const v = Math.hypot(i, k);
    const u = v < 1e-5 ? [1, 0, 0] : [k / v, 0, -i / v];
    const w = [j * u[2], k * u[0] - i * u[2], -j * u[0]];
    const ring = circle(n);
    let p, q;
    for (let l = 0; l <= n; l++) {
      const [a1, b1] = ring[l % n];
      const dx = u[0] * a1 + w[0] * b1,
        dy = w[1] * b1,
        dz = u[2] * a1 + w[2] * b1;
      const o = point(a[0] + dx * r, a[1] + dy * r, a[2] + dz * r);
      const t = point(b[0] + dx * s, b[1] + dy * s, b[2] + dz * s);
      if (l) {
        if (r) g.face(p, o, t, col, 1, m);
        if (s) g.face(t, q, p, col, 1, m);
      }
      p = o;
      q = t;
    }
  }
  return { point, taper, oval, block, link, quad, tri };
}
