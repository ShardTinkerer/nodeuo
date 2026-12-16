// Repeatable height and colour fields for the shared 256 px material atlas.
// Generate once per page. These maps also provide the physical structure
// under locally extracted art, whose highlights are baked for a 2D camera.
const N = 256;
const mask = N - 1;
const clamp = (x) => Math.min(1, Math.max(0, x));
const ease = (x) => x * x * (3 - 2 * x);
const fract = (x) => x - Math.floor(x);
const mix = (x, y, a) => x + (y - x) * a;

function noiseMap(seed) {
  const values = new Float32Array(N * N);
  for (let i = 0; i < values.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    values[i] = seed / 4294967296;
  }
  return values;
}

function sample(values, x, y, step, stride = step) {
  const x0 = Math.floor(x / step) * step;
  const y0 = Math.floor(y / stride) * stride;
  const u = ease((x - x0) / step);
  const v = ease((y - y0) / stride);
  const a = x0 & mask,
    b = (x0 + step) & mask;
  const s = (y0 & mask) * N,
    t = ((y0 + stride) & mask) * N;
  return mix(mix(values[a + s], values[b + s], u), mix(values[a + t], values[b + t], u), v);
}

// A rounded, chipped border around each stone. A row is displaced as a
// unit so neighbouring blocks share the same seam, including at a wrap.
function laidSurface(layer, field, out) {
  const [cols, rows, radius] = [[0], [2, 8, 1], [4, 6, 5], [6, 12, 2], [6, 9, 3], [6, 7, 8]][layer];
  const w = N / cols,
    h = N / rows;
  const wood = layer === 1,
    paving = layer === 5;
  for (let y = 0, k = 0; y < N; y++) {
    for (let x = 0; x < N; x++, k += 4) {
      const grit = field[k >> 2] - 0.5;
      const grain = sample(field, x, y, 4) - 0.5;
      const swell = sample(field, x, y, 16) - 0.5;
      const lean = sample(field, x + 92, y + 24, 32) - 0.5;
      const waviness = wood ? 0.56 : paving ? 3.8 : 1.65;
      const v = (y + 0.5 + (swell + 0.58 * grain + 0.31 * grit + lean) * waviness) / h;
      const row = (Math.floor(v) + rows) % rows;
      const u =
        (x + 0.5 + (lean - 0.53 * grain - 0.4 * grit) * waviness) / w +
        (row & 1) * 0.5 +
        (field[row + 77] - 0.5) * (wood ? 0.56 : 0.31);
      const id = ((Math.floor(u) + cols) % cols) + cols * row;
      const tint = field[id + 131] - 0.5;
      const dx = (0.5 - Math.abs(fract(u) - 0.5)) * w;
      const dy = (0.5 - Math.abs(fract(v) - 0.5)) * h;
      const corner = radius * (0.86 + 0.53 * tint);
      const du = Math.max(0, corner - dx),
        dv = Math.max(0, corner - dy);
      const edge = du && dv ? corner - Math.sqrt(du * du + dv * dv) : Math.min(dx, dy);
      const bevel = ease(clamp((edge - 0.25) / (wood ? 1.62 : paving ? 4.7 : 3.25)));
      let tone = grit * 27 + grain * 22 + swell * 19;
      if (wood) {
        const streak = sample(field, x, y + 1.35 * swell + 1.6 * lean, 32, 1);
        const peg = Math.sqrt((dx - 4) ** 2 + (dy - 5) ** 2);
        tone += (streak - 0.5) * 68 - 104 * clamp(1.53 - peg);
      }
      out[k] = 97 + bevel * (92 + 36 * tint) + tone;
      out[k + 1] = 75 + bevel * (118 + 25 * tint) + 0.57 * tone;
      out[k + 2] = 128 + tint * 21 + swell * 9;
      out[k + 3] = 255;
    }
  }
}

export function surfaceSheet(layer) {
  const out = new Uint8ClampedArray(N * N * 4);
  if (layer === 0) {
    // Keep existing sky, vegetation and water noise bit-for-bit stable.
    let seed = 431;
    for (let k = 0; k < out.length; k += 4) {
      for (let i = -1; i < 2; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        if (i >= 0) out[k + i] = seed * (255 / 4294967296);
      }
      out[k + 2] = 128;
      out[k + 3] = 255;
    }
    return new Uint8Array(out.buffer);
  }
  const field = noiseMap(layer * 1299709 + 431);
  if (layer <= 5) laidSurface(layer, field, out);
  else
    for (let y = 0, k = 0; y < N; y++) {
      for (let x = 0; x < N; x++, k += 4) {
        const n = field[k >> 2];
        const patch = sample(field, x, y, 16) - 0.5;
        const fleck = sample(field, x, y, 4) - 0.5;
        const blades = layer === 6 ? sample(field, x, y, 1, 8) - 0.5 : 0;
        const grain = (n - 0.5) * 43 + patch * 53 + fleck * 32 + blades * 61;
        out[k] = 184 + grain;
        out[k + 1] = 151 + grain * 0.85;
        out[k + 2] = 128;
        out[k + 3] = 255;
      }
    }
  return new Uint8Array(out.buffer);
}
