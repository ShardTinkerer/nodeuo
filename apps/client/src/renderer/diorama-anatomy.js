import { wearerLight } from './diorama-wearer-light.js';
import { rig } from './diorama-craft.js';
import { packNormal } from './diorama-normal.js';

const circles = new Map();
function circle(n) {
  let rim = circles.get(n);
  if (!rim) {
    rim = Array.from({ length: n }, (_, i) => {
      const t = ((i + 0.5) * 2 * Math.PI) / n;
      return [Math.sin(t), Math.cos(t)];
    });
    circles.set(n, rim);
  }
  return rim;
}

// Only the rounded surfaces of a living model need interpolated normals.
// Keep plates, creases, teeth, buckles and other hard edges on the ordinary
// triangle path. Positions, UVs and hit test spans use the existing stream.
export function anatomy(g, x, y, z, yaw, scale = 1, build, wrapSkin = false) {
  const size = Array.isArray(build) ? build : null;
  const shape = rig(g, x, y, z, yaw, scale, true, size);
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const normal = (u, v, w) => {
    // Apply inverse transpose scale before yaw for nonuniform creature builds.
    if (size) {
      u /= size[0];
      v /= size[1];
      w /= size[2];
    }
    return packNormal(c * u + s * w, v, c * w - s * u);
  };
  let contact;
  function shadeWearer(m, cover) {
    contact = wearerLight(m, cover);
  }
  const cos = c * scale,
    sin = s * scale;
  // Allocate the full tuple once. Extending an already allocated point
  // with normals and contact values was expensive on animated hair.
  function vertex(u, h, v, n, mat) {
    if (size) {
      u *= size[0];
      h *= size[1];
      v *= size[2];
    }
    const shade =
      contact &&
      h > 1.12 &&
      h < 1.76 &&
      (mat === 17 || (h < 1.49 && (mat === 15 || mat === 16 || mat === 37 || mat === 38 || mat === 39)))
        ? contact(u, h, v)
        : 1;
    return [
      x + u * cos + v * sin,
      y + h * scale,
      z + v * cos - u * sin,
      v + u * 0.74,
      h - u * 0.36,
      n,
      shade,
    ];
  }

  // Procedural skin on large monsters needs both tangents. A single
  // planar projection collapses into stripes around the sides of limbs.
  // Only duplicate the seam UV. All positions, normals and costs stay put.
  function unwrap(row, width, v) {
    for (let i = 0; i < row.length; i++) {
      row[i][3] = (i * width) / row.length;
      row[i][4] = v;
    }
  }
  function strip(a, b, color, mat, width = 0) {
    const n = Math.max(a.length, b.length);
    let p = a[a.length - 1],
      q = b[b.length - 1];
    if (width) {
      p = p.slice();
      q = q.slice();
      p[3] = q[3] = -width / n;
    }
    for (let i = 0; i < n; i++) {
      const r = a[i] ?? a[0],
        t = b[i] ?? b[0];
      if (width && a.length === 1) p[3] = ((i - 0.5) * width) / n;
      if (width && b.length === 1) t[3] = ((i - 0.5) * width) / n;
      if (a.length > 1) g.face(p, r, t, color, 1, mat);
      if (b.length > 1) g.face(t, q, p, color, 1, mat);
      p = r;
      q = t;
    }
  }

  // A contour is [height, x radius, z radius, optional z offset, x offset].
  // The tangent along a meridian includes any drift of the centre line,
  // so a chin, sloping boot or curved snout can share a continuous surface.
  function profile(x, y, z, rows, color, mat = 0, n = 8, caps = 0) {
    const rim = circle(n);
    const width =
      (wrapSkin && (mat === 26 || mat === 27)) || mat === 38 || mat === 39 || mat === 41
        ? Math.PI * rows.reduce((v, r) => Math.max(v, r[1] + r[2]), 0) * 0.84
        : 0;
    let previous;
    for (let i = 0; i < rows.length; i++) {
      const [h, rx, rz, dz = 0, dx = 0] = rows[i];
      const a = rows[i - 1] ?? rows[i],
        b = rows[i + 1] ?? rows[i];
      let row;
      if (!rx && !rz) {
        row = [vertex(x + dx, y + h, z + dz, normal(0, i === 0 ? -1 : 1, 0), mat)];
      } else {
        const height = b[0] - a[0];
        const rise = height === 0 ? 0 : -1 / height;
        const ox = (b[4] ?? 0) - (a[4] ?? 0),
          oz = (b[3] ?? 0) - (a[3] ?? 0);
        const drx = b[1] - a[1],
          drz = b[2] - a[2];
        row = new Array(n);
        for (let j = 0; j < n; j++) {
          const [u, v] = rim[j];
          const nx = u * rz,
            nz = v * rx;
          const ny = rise * (nx * (ox + u * drx) + nz * (oz + v * drz));
          row[j] = vertex(x + dx + u * rx, y + h, z + dz + v * rz, normal(nx, ny, nz), mat);
        }
      }
      if (width) unwrap(row, width, h);
      if (previous) strip(previous, row, color, mat, width);
      if (row.length > 2 && ((i === 0 && caps & 2) || (i === rows.length - 1 && caps & 1))) {
        // Duplicate only cap normals. Side lighting must stop at this edge.
        const cap = row.map((p) => p.slice(0, 5));
        for (let j = 2; j < n; j++) g.face(cap[0], cap[i ? j - 1 : j], cap[i ? j : j - 1], color, 1, mat);
      }
      previous = row;
    }
  }

  function oval(x, y, z, rx, ry, rz, color, mat = 0, n = 7) {
    // Three latitude rings and two poles. Match the old faceted budget.
    // The actual poles give a hoof or paw an exact ground contact.
    profile(
      x,
      y,
      z,
      [
        [-ry, 0, 0],
        [-ry * 0.707, rx * 0.707, rz * 0.707],
        [0, rx, rz],
        [ry * 0.707, rx * 0.707, rz * 0.707],
        [ry, 0, 0],
      ],
      color,
      mat,
      n >= 6 ? n - 1 : n,
    );
  }
  function taper(x, y, z, u, v, a, b, h, col, mat = 0, n = 7, leanX = 0, leanZ = 0, cap = 1) {
    if (n <= 4 || mat === 4 || h <= 0)
      return shape.taper(x, y, z, u, v, a, b, h, col, mat, n, leanX, leanZ, cap);
    profile(
      x,
      y,
      z,
      [
        [0, u, v],
        [h, a, b, leanZ, leanX],
      ],
      col,
      mat,
      n,
      cap,
    );
  }
  function link(a, b, from, to, color, mat = 0, n = 5) {
    if (n < 5 || mat === 4) return shape.link(a, b, from, to, color, mat, n);
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2];
    const length = Math.hypot(dx, dy, dz);
    if (length < 1e-5) return;
    const i = dx / length,
      j = dy / length,
      k = dz / length;
    const f = Math.hypot(i, k);
    const ux = f < 1e-5 ? 1 : k / f,
      uz = f < 1e-5 ? 0 : -i / f;
    const wx = j * uz,
      wy = k * ux - i * uz,
      wz = -j * ux;
    const slope = (from - to) / length;
    const start = [],
      end = [];
    for (const [u, v] of circle(n)) {
      const x = ux * u + wx * v,
        y = wy * v,
        z = uz * u + wz * v;
      const packed = normal(x + slope * i, y + slope * j, z + slope * k);
      if (from || !start.length)
        start.push(
          vertex(a[0] + x * from, a[1] + y * from, a[2] + z * from, from ? packed : normal(-i, -j, -k), mat),
        );
      if (to || !end.length)
        end.push(vertex(b[0] + x * to, b[1] + y * to, b[2] + z * to, to ? packed : normal(i, j, k), mat));
    }
    const width =
      (wrapSkin && (mat === 26 || mat === 27)) || mat === 38 || mat === 39 || mat === 41
        ? Math.PI * (from + to)
        : 0;
    if (width) {
      unwrap(start, width, 0);
      unwrap(end, width, length);
    }
    strip(start, end, color, mat, width);
  }
  // Carry an elliptical cross section along a bent centre line. Project
  // the previous wide axis onto each new joint plane to keep knuckles and
  // wrists from flipping when the limb turns through the vertical.
  function sweep(rows, guide, color, mat = 17, n = 6) {
    let [ux, uy, uz] = guide;
    let prev;
    // Transport a constant UV seam around the section, then accumulate
    // distance along the spine. A planar projection on a turning shoulder
    // produced wood-grain bands across short fur. Opt in on live field
    // models only, so compiled skin coordinates stay byte-identical.
    const width =
      (wrapSkin === 'field' && (mat === 26 || mat === 27)) || mat === 38 || mat === 39 || mat === 41
        ? Math.PI * rows.reduce((max, [, x, z = x]) => Math.max(max, x + z), 0) * 0.84
        : 0;
    let distance = 0;
    const rim = circle(n);
    for (let j = 0; j < rows.length; j++) {
      const [p, a, b = a] = rows[j];
      const left = rows[j - 1] ?? rows[j],
        right = rows[j + 1] ?? rows[j];
      let x = right[0][0] - left[0][0],
        y = right[0][1] - left[0][1],
        z = right[0][2] - left[0][2];
      const len = Math.hypot(x, y, z);
      if (len < 1e-6) continue;
      x /= len;
      y /= len;
      z /= len;
      let vx = y * uz - z * uy,
        vy = z * ux - x * uz,
        vz = x * uy - y * ux;
      let span = Math.hypot(vx, vy, vz);
      if (span < 1e-5) {
        vx = Math.abs(y) < 0.9 ? -z : 0;
        vy = Math.abs(y) < 0.9 ? 0 : z;
        vz = Math.abs(y) < 0.9 ? x : -y;
        span = Math.hypot(vx, vy, vz);
      }
      vx /= span;
      vy /= span;
      vz /= span;
      ux = vy * z - vz * y;
      uy = vz * x - vx * z;
      uz = vx * y - vy * x;
      let row;
      if (a && b) {
        const da = (left[1] - right[1]) / len;
        const db = ((left[2] ?? left[1]) - (right[2] ?? right[1])) / len;
        row = new Array(n);
        for (let k = 0; k < n; k++) {
          const [u, v] = rim[k];
          const su = u * a,
            sv = v * b;
          const du = u * b,
            dv = v * a;
          const slope = du * u * da + dv * v * db;
          row[k] = vertex(
            p[0] + su * ux + sv * vx,
            p[1] + su * uy + sv * vy,
            p[2] + su * uz + sv * vz,
            normal(
              du * ux + dv * vx + slope * x,
              du * uy + dv * vy + slope * y,
              du * uz + dv * vz + slope * z,
            ),
            mat,
          );
        }
      } else {
        const sign = j ? 1 : -1;
        row = [vertex(p[0], p[1], p[2], normal(sign * x, sign * y, sign * z), mat)];
      }
      if (width) {
        distance += Math.hypot(p[0] - left[0][0], p[1] - left[0][1], p[2] - left[0][2]);
        unwrap(row, width, distance);
      }
      if (prev) strip(prev, row, color, mat, width);
      prev = row;
    }
  }
  // Open contours, for example the bridge of the nose blending into the
  // cheek. Rows run from bottom to top, columns from left to right.
  function surface(rows, color, mat = 17, closed = false) {
    let previous;
    for (let i = 0; i < rows.length; i++) {
      const current = [];
      for (let j = 0; j < rows[i].length; j++) {
        const p = rows[i][j],
          a = rows[i][j - 1] ?? (closed ? rows[i].at(-1) : p),
          b = rows[i][j + 1] ?? (closed ? rows[i][0] : p),
          c = rows[i - 1]?.[j] ?? p,
          d = rows[i + 1]?.[j] ?? p;
        const u = b[0] - a[0],
          v = b[1] - a[1],
          w = b[2] - a[2];
        const x = d[0] - c[0],
          y = d[1] - c[1],
          z = d[2] - c[2];
        const n = normal(v * z - w * y, w * x - u * z, u * y - v * x);
        const corner = vertex(p[0], p[1], p[2], n, mat);
        if (mat === 41 && p.length >= 5) {
          corner[3] = p[3];
          corner[4] = p[4];
        }
        current.push(corner);
        if (i && j) g.quad(previous[j - 1], previous[j], current[j], current[j - 1], color, 1, mat);
      }
      if (closed && previous) g.quad(previous.at(-1), previous[0], current[0], current.at(-1), color, 1, mat);
      previous = current;
    }
  }
  // Indexed skin has colour and normal at each shared vertex. Mirror the
  // half mesh in local space, with winding preserved after reflection.
  function skinPatch(points, indices, materials, side) {
    const corners = new Array(points.length);
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (p) corners[i] = vertex(side * p[0], p[1], p[2], normal(side * p[3], p[4], p[5]), 17);
    }
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i],
        b = indices[i + (side > 0 ? 1 : 2)],
        d = indices[i + (side > 0 ? 2 : 1)];
      g.face(
        corners[a],
        corners[b],
        corners[d],
        points[a][6],
        1,
        materials[i / 3],
        points[b][6],
        points[d][6],
      );
    }
  }
  return { ...shape, profile, taper, oval, link, sweep, surface, skinPatch, shadeWearer };
}
