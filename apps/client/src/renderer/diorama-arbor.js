import { rig } from './diorama-craft.js';
import { packNormal } from './diorama-normal.js';

// Reuse the same ring vertices as furniture, but shade each bough as a
// tapered tube. The normals follow bends, independent of face winding.
// Far branches and tiny twigs use the simple geometry path.
export function arbor(g, x, y, z, yaw, near) {
  if (!near) return rig(g, x, y, z, yaw);
  let axis = false;
  let ax, ay, az, dx, dy, dz, slope;
  function radial(p) {
    if (p[5] != null) return;
    const u = p[0] - ax,
      v = p[1] - ay,
      w = p[2] - az;
    const offset = u * dx + v * dy + w * dz;
    const rx = u - dx * offset,
      ry = v - dy * offset,
      rz = w - dz * offset;
    const rise = slope * Math.sqrt(rx * rx + ry * ry + rz * rz);
    p[5] = packNormal(rx + dx * rise, ry + dy * rise, rz + dz * rise);
  }
  const base = rig(
    {
      quad: g.quad,
      face(a, b, c, tint, shade, kind) {
        if (axis) {
          radial(a);
          radial(b);
          radial(c);
        }
        g.face(a, b, c, tint, shade, kind);
      },
    },
    x,
    y,
    z,
    yaw,
  );
  function stem(a, b, r, s) {
    [ax, ay, az] = base.point(...a);
    const top = base.point(...b);
    dx = top[0] - ax;
    dy = top[1] - ay;
    dz = top[2] - az;
    const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (length < 0.00001) return;
    slope = (r - s) / length;
    dx /= length;
    dy /= length;
    dz /= length;
    axis = true;
  }
  const cs = Math.cos(yaw),
    sn = Math.sin(yaw);
  // A leaf spray takes its normals from a common crown, even across gaps
  // in individual leaves. This prevents a canopy full of black triangles.
  let centre;
  function sprayPoint(p) {
    const v = base.point(...p);
    const u = p[0] - centre[0],
      h = p[1] - centre[1],
      w = p[2] - centre[2];
    v[5] = packNormal(u * cs + w * sn, h * 1.72, w * cs - u * sn);
    return v;
  }
  function tri(a, b, c, tint, kind) {
    if (!centre) return base.tri(a, b, c, tint, kind);
    g.face(sprayPoint(a), sprayPoint(b), sprayPoint(c), tint, 1, kind);
  }
  tri.crown = (x, y, z) => {
    centre = [x, y, z];
  };
  tri.endCrown = () => {
    centre = null;
  };
  return {
    ...base,
    tri,
    link(a, b, r, s, c, m, n) {
      if (m === 20 && Math.max(r, s) > 0.058) stem(a, b, r, s);
      base.link(a, b, r, s, c, m, n);
      axis = false;
    },
    taper(x, y, z, rx, rz, topX, topZ, h, c, m, n, leanX = 0, leanZ = 0) {
      if (m === 20 || m === 10 || m === 13) stem([x, y, z], [x + leanX, y + h, z + leanZ], rx, topX);
      base.taper(x, y, z, rx, rz, topX, topZ, h, c, m, n, leanX, leanZ);
      axis = false;
    },
  };
}
