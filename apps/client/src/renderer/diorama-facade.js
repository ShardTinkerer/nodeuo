// Match a classic static family only when the local tile description agrees.
// Alternate shards often reuse IDs. The selected art still supplies the grain
// and relief via the material sheets, and the radar palette is optional.
const stocks = [
  [0x006, 0x019, /\bwood(?:en)?\b/, 0x96643e, 3, 'plank', 1],
  [0x01a, 0x032, /\bstone\b/, 0x999188, 4, 'ashlar', 1],
  [0x033, 0x056, /brick/, 0xb96749, 8, 'kiln', 1],
  [0x057, 0x08f, /\bstone\b/, 0x858b8e, 4, 'ashlar', 2],
  [0x090, 0x0a5, /log/, 0x7d5032, 3, 'log', 1],
  [0x0a6, 0x0c4, /\bwood(?:en)?\b/, 0xa57649, 3, 'plank', 1],
  [0x0c5, 0x0f7, /\bstone\b/, 0x948975, 4, 'ashlar', 1],
  [0x0f8, 0x126, /marble/, 0xd3cdbf, 4, 'marble', 2],
  [0x127, 0x157, /plaster/, 0xe7d5b9, 5, 'halfTimber', 1],
  [0x158, 0x19a, /sandstone/, 0xdab575, 4, 'sandstone', 3],
  [0x1a5, 0x1b0, /rattan/, 0xb8874b, 3, 'reed', 1],
  [0x1b1, 0x1b5, /sandstone/, 0xcd9560, 4, 'sandstone', 3],
  [0x1cf, 0x1eb, /\bstone\b/, 0x88847b, 4, 'ashlar', 2],
  [0x1ff, 0x20e, /plaster/, 0xe7c994, 5, 'lime', 3],
  [0x20f, 0x21c, /bamboo/, 0x978446, 3, 'reed', 1],
  [0x24c, 0x25b, /sandstone/, 0xba784c, 4, 'sandstone', 3],
  [0x291, 0x2cd, /marble/, 0xb4bdc4, 4, 'marble', 2],
  [0x334, 0x353, /\bwood(?:en)?\b/, 0x754b36, 3, 'plank', 1],
  [0x37f, 0x39b, /plaster/, 0xdec4a5, 5, 'halfTimber', 1],
  [0x3c7, 0x3ed, /\bstone\b/, 0x828073, 4, 'ashlar', 2],
];

function sampleTone(base, ink) {
  if (!Number.isInteger(ink) || ink <= 0 || ink > 0xffffff) return base;
  // Restrict the tint to preserve readability of extremely dark radar art.
  const blend = (n) => Math.round(0.8 * ((base >> n) & 255) + 0.2 * ((ink >> n) & 255)) << n;
  return blend(16) | blend(8) | blend(0);
}

export function facade(t) {
  const { name = '', id } = t;
  if (!Number.isInteger(id) || id > 0x3ed || id < 6) return;
  for (const [lo, hi, match, base, material, pattern, glass] of stocks) {
    if (id < lo) break;
    if (id > hi) continue;
    if (name !== 'window' && !match.test(name)) return;
    return [t.color ?? sampleTone(base, t.radarTone), material, pattern, glass];
  }
}

// Rigid panels use the spare positive material channel. The ordinary
// value is one, negative entries continue to carry packed normals.
export function finishCode(pattern) {
  if (pattern === 'marble') return 2;
  if (pattern === 'sandstone') return 3;
  if (pattern === 'log') return 4;
  if (pattern === 'reed') return 5;
  return 1;
}

// A wall lamp niche keeps an unbroken back plane. The lip sits on the
// existing wall, inside the original tile. Openings and roofs remain intact.
export function recessedBay(block, side, h, depth, tone, material, trim) {
  const offset = side * (depth / 2 - 0.045),
    low = h * 0.36,
    gap = Math.min(h * 0.365, 0.91);
  block(0, 0, -side * 0.045, 1, h, depth - 0.09, tone, material);
  block(0, 0, offset, 1, low, 0.09, tone, material);
  block(0, low + gap, offset, 1, h - low - gap, 0.09, tone, material);
  for (const s of [-1, 1]) block(s * 0.372, low, offset, 0.256, gap, 0.09, tone, material);
  block(0, low, side * (depth / 2 - 0.09), 0.488, gap, 0.01, tone, material, 0.53);
  block(0, low - 0.059, side * (depth / 2), 0.613, 0.071, 0.149, trim, 4);
  block(0, low + gap - 0.018, side * (depth / 2), 0.61, 0.062, 0.105, trim, 4, 0.9);
}

export function panelFinish(g, point, pattern, side, h, tone, trim, seed) {
  if (!side || !pattern || h < 2 || g.remaining < 56000) return;
  const strip = (a, b, c, d, col, material, light = 1) =>
    g.quad(
      point(a[0], a[1], side * a[2]),
      point(b[0], b[1], side * b[2]),
      point(c[0], c[1], side * c[2]),
      point(d[0], d[1], side * d[2]),
      col,
      light,
      material,
    );
  if (pattern === 'log') {
    const n = Math.max(6, Math.round(h / 0.311));
    for (let i = 0; i < n; i++) {
      const lo = (h * i) / n,
        hi = (h * (i + 1)) / n,
        mid = (lo + hi) * 0.5;
      for (const [a, da, b, db, s] of [
        [lo, 0.101, mid, 0.147, 0.74],
        [mid, 0.147, hi, 0.101, 1.08],
      ])
        strip([-0.5, a, da], [0.5, a, da], [0.5, b, db], [-0.5, b, db], tone, 3, s);
    }
  } else if (pattern === 'reed' || pattern === 'plank') {
    const n = pattern === 'reed' ? 12 : 5;
    for (let i = 0; i < n; i++) {
      const u = i / n - 0.5;
      strip(
        [u, 0.147, 0.102],
        [u + 0.023, 0.147, 0.12],
        [u + 0.023, h - 0.17, 0.12],
        [u, h - 0.17, 0.102],
        tone,
        3,
        0.72,
      );
    }
    strip([-0.5, 0.37, 0.127], [0.5, 0.37, 0.127], [0.5, 0.455, 0.127], [-0.5, 0.455, 0.127], 0x63412d, 3);
  } else if (pattern === 'halfTimber') {
    // Mortised knee brace with a separate dark reveal underneath.
    const flip = seed < 0.5 ? -1 : 1;
    const a = flip * 0.465,
      b = -flip * 0.319;
    strip(
      [a, h - 0.98, 0.113],
      [a, h - 0.85, 0.113],
      [b, h - 0.166, 0.113],
      [b, h - 0.289, 0.113],
      0x67452c,
      3,
    );
    strip(
      [a, h - 0.98, 0.113],
      [b, h - 0.289, 0.113],
      [b, h - 0.314, 0.101],
      [a, h - 1.005, 0.101],
      0x432919,
      3,
    );
  } else if (pattern === 'marble' || pattern === 'sandstone' || pattern === 'lime') {
    const depth = pattern === 'lime' ? 0.101 : 0.149;
    const cap = pattern === 'marble' ? 0xb29b65 : 0x9c6545;
    for (const [a, b, d, c] of [
      [0.244, 0.344, 0.034, trim],
      [0.344, 0.371, 0.038, cap],
      [0.372, 0.413, 0, tone],
    ]) {
      strip([-0.5, a, depth + d], [0.5, a, depth + d], [0.5, b, depth + d], [-0.5, b, depth + d], c, 4, 0.93);
    }
  }
}
