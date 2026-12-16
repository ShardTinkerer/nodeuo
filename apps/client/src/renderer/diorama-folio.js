import { tint } from './diorama-craft.js';

export function isFolio(item) {
  return item && (/book|tome|codex/i.test(item.name) || [0xefa, 0xe3b, 0x2252, 0x2253].includes(item.id));
}

// Bound volumes open towards the viewer's hands. Measure from the spine
// in the same frame as the palm so the visible page follows each cast.
export function openFolio(r, p, item, side, scale = 1, turn = 0, glow) {
  const hide = item.color ?? 0x603744;
  const leaf = 0xe6ca8d;
  const gild = 0xc49951;
  const angle = 0.66 + 0.18 * Math.sin(turn * Math.PI);
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const at = (u, v, h) => [
    p[0] + (u - side * 0.051) * scale,
    p[1] + (0.074 + s * v + c * h) * scale,
    p[2] + (0.088 + c * v - s * h) * scale,
  ];
  const surface = (u, v, h = 0) => at(u, v, h + 0.028 * (1 - (1 - Math.abs(u) / 0.137) ** 2));
  for (const d of [-1, 1]) {
    const page = (u, v, h) => surface(u * d, v, h);
    const patch = (u, v, w, t, h, color, mat = 0) =>
      r.quad(page(u, v, h), page(w, v, h), page(w, t, h), page(u, t, h), color, mat);
    patch(0, -0.109, 0.151, 0.109, -0.036, hide, 3);
    patch(0, -0.109, 0.151, 0.109, -0.029, hide, 3);
    for (const edge of [-1, 1]) {
      const v = edge * 0.099;
      r.quad(page(0, v, -0.029), page(0, v), page(0.137, v), page(0.137, v, -0.029), tint(leaf, 0.74), 15);
      r.tri(page(0.151, v, -0.028), page(0.118, v, -0.028), page(0.151, v * 0.71, -0.028), gild, 16);
    }
    r.quad(
      page(0.137, -0.099, -0.029),
      page(0.137, -0.099),
      page(0.137, 0.099),
      page(0.137, 0.099, -0.029),
      gild,
      16,
    );
    patch(0, -0.099, 0.026, 0.099, 0, tint(leaf, 0.85));
    patch(0.026, -0.099, 0.137, 0.099, 0, leaf);
    patch(0.018, 0.079, 0.123, 0.083, 0.006, 0x983f2d);
    patch(0.018, -0.083, 0.123, -0.079, 0.006, 0x983f2d);
    for (let i = 0; i < 10; i++) {
      if (d < 0 && i < 6) continue;
      const v = 0.065 - i * 0.0146;
      patch(0.022, v, 0.118 - ((i * 13) % 7) * 0.005, v - 0.003, 0.006, i % 4 ? 0x54382a : 0x833227);
    }
    if (d < 0) {
      const rune = (i, radius, h = 0.006) =>
        page(0.074 + radius * Math.sin((i * Math.PI) / 6), 0.026 + radius * Math.cos((i * Math.PI) / 6), h);
      for (let a = 0; a < 12; a++) {
        r.quad(rune(a, 0.04), rune(a, 0.036), rune(a + 1, 0.036), rune(a + 1, 0.04), 0x893523);
        if (!(a % 2))
          r.tri(rune(a, 0.032), rune(a + 1, 0.011), rune(a + 3, 0.016), glow ?? 0x335962, glow ? 1 : 0);
      }
    }
  }
  r.link(at(0, -0.108, -0.022), at(0, 0.109, -0.022), 0.021, 0.021, hide, 3, 6);
  r.quad(
    at(0, 0.1, 0.002),
    at(0.009, 0.1, 0.004),
    at(0.018, -0.157, -0.023),
    at(0.006, -0.145, -0.023),
    0x842629,
    15,
  );
  if (!(turn > 0 && turn < 1)) return;
  const a = turn * Math.PI;
  const fold = (u, v) => surface(u * Math.cos(a), v, u * Math.sin(a) * (1.12 - 2.2 * u + 0.35 * v) + 0.009);
  for (let i = 0; i < 4; i++) {
    const u = i * 0.034;
    r.quad(
      fold(u, -0.098),
      fold(u, 0.098),
      fold(u + 0.034, 0.098),
      fold(u + 0.034, -0.098),
      tint(leaf, 1.08),
    );
  }
}
