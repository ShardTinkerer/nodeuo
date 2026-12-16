import { noise } from './diorama-ground.js';

// Restrict decoration to a thin skin on already classified full-height walls.
// No inferred doors, openings, stairs or collision changes.
export function joinery(g, t, phase, block, point, h, wood, framed) {
  if (h < 2.1 || t.x * t.x + t.z * t.z > 169 || g.remaining < 48000) return;
  const n = noise(t.x + phase, t.z - phase);
  const oak = 0x5d402c,
    iron = 0x454039,
    copper = 0x93724c;
  if (framed) {
    const sill = h * 0.33,
      height = h * 0.47;
    // Slender leaded diamonds, recessed behind the upright mullion.
    for (const sign of [-1, 1]) {
      const lead = (a, b, c, d) => {
        const pa = (x, y) => point(x, sill + y * height, sign * 0.034);
        g.quad(pa(a - 0.007, b), pa(a + 0.007, b), pa(c + 0.007, d), pa(c - 0.007, d), 0x554937, 1, 16);
      };
      for (let row = 0; row < 4; row++)
        for (const u of [-0.36, 0]) {
          const v = row / 4;
          lead(u, v + 0.125, u + 0.18, v);
          lead(u + 0.18, v, u + 0.36, v + 0.125);
          lead(u, v + 0.125, u + 0.18, v + 0.25);
          lead(u + 0.18, v + 0.25, u + 0.36, v + 0.125);
        }
    }
    for (const u of [-0.314, 0.314]) {
      block(u, sill - 0.177, 0, 0.098, 0.1, 0.414, wood ? oak : 0xa08c6b, wood ? 3 : 4);
      block(u, sill - 0.253, 0, 0.075, 0.08, 0.356, iron, 16);
    }
    if (n > 0.48)
      for (const u of [-0.423, 0.423])
        for (const v of [0.17, 0.84])
          block(u, sill + height * v, 0, 0.071, 0.05, wood ? 0.239 : 0.365, copper, 16);
  }
  if (wood) {
    block(0.47, h - 0.31, 0, 0.131, 0.053, 0.29, iron, 16);
    block(0.47, h - 0.298, 0, 0.032, 0.032, 0.301, copper, 16);
    if (n > 0.68) block(0.47, 0.135, 0, 0.123, 0.064, 0.281, iron, 16);
  }
  // Projecting drip course, corbels and occasional drain with copper bands.
  block(0, h - 0.172, 0, 1, 0.047, wood ? 0.345 : 0.387, wood ? oak : 0x877761, wood ? 3 : 4, 0.94);
  if (n < 0.24 && !framed) {
    const side = n < 0.12 ? 1 : -1;
    const tube = (v, w, a, b, c) => block(0.31, v, side * w, a, b, a, c, 16);
    tube(0.084, 0.207, 0.062, h - 0.243, 0x59665b);
    tube(0.062, 0.226, 0.083, 0.101, 0x605e49);
    for (const y of [0.23, h * 0.52, h - 0.328]) tube(y, 0.207, 0.081, 0.034, copper);
    tube(h - 0.267, 0.207, 0.106, 0.102, 0x6a644f);
  } else if (n > 0.49)
    block(-0.24, h - 0.27, 0, 0.12, 0.099, wood ? 0.317 : 0.366, wood ? oak : 0x998872, wood ? 3 : 4);
}
