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
  function point(p, c, s, m) {
    data[end++] = p[0];
    data[end++] = p[1];
    data[end++] = p[2];
    if (m === 26 || m === 27) {
      // Animated skins carry local UVs in the two scalar channels.
      // Bake brightness into RGB so the stride stays at nine floats.
      data[end++] = (((c >>> 16) & 255) * s) / 255;
      data[end++] = (((c >>> 8) & 255) * s) / 255;
      data[end++] = ((c & 255) * s) / 255;
      data[end++] = p[3] ?? p[2] + p[0] * 0.74;
      data[end++] = p[4] ?? p[1] - p[0] * 0.36;
      data[end++] = m;
      return;
    }
    data[end++] = ((c >>> 16) & 255) / 255;
    data[end++] = ((c >>> 8) & 255) / 255;
    data[end++] = (c & 255) / 255;
    data[end++] = s;
    data[end++] = 1;
    data[end++] = m;
  }
  function face(a, b, c, color, s = 1, m = 0) {
    if (end + TRIANGLE_SIZE > cap) {
      limited = true;
      return;
    }
    if (
      m === 2 ||
      m === 18 ||
      m === 19 ||
      m === 23 ||
      m === 28 ||
      m === 29 ||
      m === 30 ||
      m === 32 ||
      m === 33
    )
      animated = true;
    if (end + TRIANGLE_SIZE > data.length) {
      const next = new Float32Array(Math.min(cap, Math.max(TRIANGLE_SIZE, data.length * 2)));
      next.set(data);
      data = next;
    }
    point(a, color, s, m);
    point(b, color, s, m);
    point(c, color, s, m);
  }
  function quad(a, b, c, d, col, s = 1, m = 0) {
    face(a, b, c, col, s, m);
    face(c, d, a, col, s, m);
  }
  function box(x, y, z, w, h, d, c, s = 1, m = 0) {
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
    get count() {
      return end / TRIANGLE_SIZE;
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
