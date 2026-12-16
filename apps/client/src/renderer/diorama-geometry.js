// The terrain worker and live actors share an interleaved layout. No Pixi,
// GPU handles or network state cross the worker boundary.
export const STRIDE = 9;
export const TRIANGLE_SIZE = 3 * STRIDE;

export function createGeometry(budget = 170000, reuse = null) {
  const cap = budget * TRIANGLE_SIZE;
  const owners = [];
  let data = reuse ?? new Float32Array(Math.min(cap, 8192 * TRIANGLE_SIZE));
  let end = 0,
    limited = false,
    animated = false;
  function grow(required) {
    const next = new Float32Array(Math.min(cap, Math.max(required, data.length * 2)));
    next.set(data);
    data = next;
  }
  function point(p, c, s, m) {
    if (p.length === 7) s *= p[6];
    data[end++] = p[0];
    data[end++] = p[1];
    data[end++] = p[2];
    if (m === 26 || m === 27 || m === 38 || m === 39 || m === 41 || m === 46 || m === 47) {
      // Animated skins, hair and linked armour carry local UVs in the scalar channels.
      // Bake brightness into RGB so the stride stays at nine floats.
      data[end++] = (((c >>> 16) & 255) * s) / 255;
      data[end++] = (((c >>> 8) & 255) * s) / 255;
      // The exact negative integer contains an 8-bit blue channel and
      // an octahedral normal. Unmarked vertices keep the original layout.
      data[end++] =
        p[5] == null
          ? ((c & 255) * s) / 255
          : -(Math.min(255, Math.max(0, Math.round((c & 255) * s))) * 65536 + p[5] + 1);
      data[end++] = p[3] ?? p[2] + p[0] * 0.74;
      data[end++] = p[4] ?? p[1] - p[0] * 0.36;
      data[end++] = m;
      return;
    }
    data[end++] = ((c >>> 16) & 255) / 255;
    data[end++] = ((c >>> 8) & 255) / 255;
    data[end++] = (c & 255) / 255;
    data[end++] = s;
    data[end++] = p[5] == null ? (p[7] ?? 1) : -(p[5] + 1);
    data[end++] = m;
  }
  function face(a, b, c, color, s = 1, m = 0, colorB = color, colorC = color) {
    if (end + TRIANGLE_SIZE > cap) {
      limited = true;
      return;
    }
    if (
      m === 2 ||
      m === 18 ||
      m === 19 ||
      m === 45 ||
      m === 23 ||
      m === 28 ||
      m === 29 ||
      m === 30 ||
      m === 32 ||
      m === 33
    )
      animated = true;
    if (end + TRIANGLE_SIZE > data.length) grow(end + TRIANGLE_SIZE);
    point(a, color, s, m);
    point(b, colorB, s, m);
    point(c, colorC, s, m);
  }
  function quad(a, b, c, d, col, s = 1, m = 0) {
    face(a, b, c, col, s, m);
    face(c, d, a, col, s, m);
  }
  function box(x, y, z, w, h, d, c, s = 1, m = 0, finish = 1, runoff = 0) {
    const from = end;
    const u = w / 2,
      v = d / 2;
    const a = [x - u, y, z - v],
      b = [x + u, y, z - v],
      q = [x + u, y, z + v],
      e = [x - u, y, z + v];
    const f = [x - u, y + h, z - v],
      g = [x + u, y + h, z - v],
      r = [x + u, y + h, z + v],
      t = [x - u, y + h, z + v];
    quad(a, f, g, b, c, s, m);
    quad(b, g, r, q, c, s, m);
    quad(q, r, t, e, c, s, m);
    quad(e, t, f, a, c, s, m);
    quad(f, t, r, g, c, s, m);
    // Material.y has no normal on these rigid boxes. Preserve the same
    // vertex stride for depth, picking, instancing and cached geometry.
    if (runoff && (m === 3 || m === 4 || m === 8 || m === 5)) {
      // Distance below an actual sill or cornice, interpolated on each
      // upright face. No extra UV stream or facade overlay triangles.
      for (let k = from + 7; k < end; k += STRIDE)
        data[k] =
          k >= from + 24 * STRIDE
            ? finish
            : 100 + 8 * finish + (runoff === 1 ? 0 : 4) + Math.min(3, Math.max(0, y + h - data[k - 6]));
    } else if (finish > 1 && (m === 4 || m === 3))
      for (let k = from + 7; k < end; k += STRIDE) data[k] = finish;
  }
  function cone(x, y, z, r, top, h, c, n = 7, s = 1, m = 0) {
    let a, b, first;
    for (let i = 0; i <= n; i++) {
      const phi = ((i + 0.5) * Math.PI * 2) / n,
        dx = Math.sin(phi),
        dz = Math.cos(phi);
      const q = [x + dx * r, y, z + dz * r],
        t = [x + dx * top, y + h, z + dz * top];
      if (i) {
        face(a, q, t, c, s, m);
        if (top) face(t, b, a, c, s, m);
        if (i > 1 && top) face(first, b, t, c, s, m);
      } else first = t;
      a = q;
      b = t;
    }
  }
  return {
    face,
    quad,
    box,
    cone,
    // Independent snippets survive transfer of the finished mesh to WebGL.
    // Ownership is applied by the caller so two copies can have distinct serials.
    snapshot(start) {
      return { data: data.slice(start * TRIANGLE_SIZE, end), animated };
    },
    append(part, dx = 0, dy = 0, dz = 0) {
      const n = part.data.length;
      if (end + n > cap) return false;
      if (end + n > data.length) grow(end + n);
      data.set(part.data, end);
      if (dx || dy || dz) {
        for (let k = end; k < end + n; k += STRIDE) {
          data[k] += dx;
          data[k + 1] += dy;
          data[k + 2] += dz;
        }
      }
      end += n;
      animated ||= part.animated;
      return true;
    },
    get count() {
      return end / TRIANGLE_SIZE;
    },
    hungSign(start, pivot, alongZ) {
      // Only include the suspended board and its chains. Marking each
      // vertex by height keeps paint, inlay and frame swinging together.
      for (let k = start * TRIANGLE_SIZE; k < end; k += STRIDE) {
        data[k + 7] = (alongZ ? 32 : 30) + Math.max(0, Math.min(1, pivot - data[k + 1]));
      }
      animated = true;
    },
    get remaining() {
      return (cap - end) / TRIANGLE_SIZE;
    },
    // Keep ownership out of vertex attributes. Only live world items can be
    // picked and the index is allocated once, after the final face count.
    mark(start, serial) {
      if (serial && start < end / TRIANGLE_SIZE) owners.push([start, end / TRIANGLE_SIZE, serial]);
    },
    // reset() rewinds this array without clearing it. A section at the
    // exact same cursor is still intact, since geometry is append-only.
    // A changed layout falls through to normal drawing and budget checks.
    section(previous, draw) {
      if (previous && previous.start === end) {
        end = previous.end;
        animated ||= previous.animated;
        return previous;
      }
      const start = end,
        before = animated;
      animated = false;
      draw();
      const section = { start, end, animated };
      animated ||= before;
      return section;
    },
    get full() {
      return limited;
    },
    reset() {
      owners.length = 0;
      end = 0;
      limited = false;
      animated = false;
    },
    finish() {
      if (owners.length) {
        const serials = new Uint32Array(end / TRIANGLE_SIZE);
        for (const [from, to, serial] of owners) serials.fill(serial, from, to);
        return { data: data.subarray(0, end), count: serials.length, limited, animated, serials };
      }
      return { data: data.subarray(0, end), count: end / TRIANGLE_SIZE, limited, animated };
    },
  };
}
