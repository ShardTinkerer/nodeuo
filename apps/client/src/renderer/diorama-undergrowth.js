import { rig, tint } from './diorama-craft.js';
// These are authored statics on the facet, distinct from grass scattered
// on bare terrain. A tree's matching leaf graphics are already in its crown.
const flora =
  /^(?:grasses|grass|weed|rushes|bulrushes|pampas grass|cattails|brambles|sapling|tuscany pine|vines|decorative vines|grapevines|morning glories|snowdrops|.*poppies|flax|wheat|cotton|hops|lilypads?|lilly pads?|water lilly|seaweed|sea coral.*|sea sponge.*|bamboo|yucca|stump|sunken log|twigs?|fallen branch|rose of trinsic|leaves|.* leaves|.* needles)$/;
export function drawUndergrowth(g, o, seed, canopy) {
  const { name = '', x, y, z, id } = o;
  if (name === 'cherry blossoms' || name === 'plum blossoms') return canopy.has(x * 128 + z);
  if (!flora.test(name)) return false;
  const d = x * x + z * z,
    near = d <= 115 && g.count < 162000;
  if (/leaves|needles/.test(name) && canopy.has(x * 128 + z)) return true;
  if (!near && d > 400 && !/pine|bamboo|grapevine|stump/.test(name)) return true;
  const { tri, taper, oval, link, block } = rig(
    g,
    x,
    y,
    z,
    /grapevines/.test(name) ? ((id % 2) * Math.PI) / 2 : seed * 6.28,
  );
  const c = o.color ?? tint(0x7e8d3c, 0.73 + 0.38 * seed);
  if (
    name === 'stump' ||
    name === 'sunken log' ||
    name === 'twig' ||
    name === 'twigs' ||
    name === 'fallen branch'
  ) {
    if (name === 'stump') {
      taper(0, 0, 0, 0.34, 0.31, 0.217, 0.21, 0.401, 0x57381e, 20, 7);
      taper(0, 0.401, 0, 0.198, 0.185, 0.198, 0.185, 0.005, 0xb0834d, 3, 7);
      if (near)
        for (const r of [0.151, 0.082]) taper(0, 0.413 - r * 0.039, 0, r, r, r, r, 0.002, 0x8e6335, 3, 7);
    } else {
      const big = name === 'sunken log';
      link(
        [-0.51, 0.038, 0],
        [0.5, big ? 0.16 : 0.051, 0],
        big ? 0.14 : 0.03,
        big ? 0.163 : 0.014,
        0x5c402b,
        20,
        6,
      );
      if (near)
        link(
          [-0.18, 0.052, 0],
          [0.19, big ? 0.29 : 0.066, -0.24],
          big ? 0.064 : 0.02,
          0.009,
          0x63442b,
          20,
          5,
        );
    }
  } else if (/sapling|tuscany pine|bamboo/.test(name)) {
    const pine = name === 'tuscany pine',
      h = pine ? 3.2 : 0.81 + seed * 0.57;
    taper(0, 0, 0, h * 0.053, h * 0.046, 0.016, 0.018, h, 0x665234, 20, 5);
    for (let i = 0; i < 3; i++) {
      const side = i === 1 ? -0.169 : 0.131,
        k = h * (0.39 + i * 0.24);
      if (pine) taper(0, k, 0, 0.71 - i * 0.153, 0.71 - i * 0.153, 0, 0, 1.08, 0x3c5635, 19, 7);
      else {
        tri([0, k - 0.153, 0], [side * 2, k + 0.09, 0.07], [0, k, 0.081], c, 10);
        tri([0, k - 0.109, 0], [side, k + 0.17, -0.23], [0, k + 0.075, 0], tint(c, 1.22), 10);
      }
    }
  } else if (/lily|lilly/.test(name)) {
    const ry = 0.044 + seed * 0.017;
    // Notched, cupped lily pads. The raised rim and veins catch the sky
    // without introducing a second coplanar surface at the water line.
    const pad = tint(0x47702e, 0.93 + seed * 0.25);
    const centre = [0, ry + 0.008, -0.038];
    const count = near ? 18 : 10;
    let prev;
    for (let i = 0; i <= count; i++) {
      const a = 0.16 + ((Math.PI * 2 - 0.32) * i) / count;
      const radius = 0.302 + 0.062 * seed + 0.012 * Math.sin(4 * a + seed);
      const edge = [Math.sin(a) * radius, ry + 0.024 + 0.012 * Math.cos(a * 3), Math.cos(a) * radius * 0.92];
      if (i) {
        tri(centre, prev, edge, tint(pad, 0.94 + 0.067 * Math.cos(3 * a)), 15);
        if (near && i % 3 === 0) {
          tri(
            [0, centre[1] + 0.003, centre[2]],
            [prev[0], prev[1] + 0.002, prev[2]],
            [prev[0] * 0.91 + edge[0] * 0.09, prev[1] + 0.003, prev[2] * 0.91 + edge[2] * 0.09],
            tint(pad, 1.32),
            15,
          );
        }
      }
      prev = edge;
    }
    if (near && /water/.test(name))
      for (let i = 0; i < 6; i++) {
        const dx = Math.cos(i * 1.047),
          dz = Math.sin(i * 1.047);
        tri(
          [0, ry, 0],
          [dx * 0.191, ry + 0.139, dz * 0.191],
          [dx * 0.121 - dz * 0.084, ry + 0.012, dz * 0.121 + dx * 0.084],
          i % 2 ? 0xe796c0 : 0xffd9dc,
          15,
        );
      }
  } else if (name === 'grapevines') {
    for (const v of [-1, 1]) block(v * 0.455, 0, 0, 0.068, 1.37, 0.071, 0x6a4626, 3);
    block(0, 1.233, 0, 1, 0.072, 0.062, 0x704823, 3);
    for (let i = -1; i <= 1; i++) {
      taper(i * 0.305, 0.651, 0, 0.192, 0.131, 0.219, 0.143, 0.641, c, 19, 6);
      if (near) taper(i * 0.305, 0.574, 0.134, 0.021, 0.027, 0.077, 0.077, 0.212, 0x5e446b, 15, 5);
    }
  } else if (/vine|brambles|glories/.test(name)) {
    const bramble = name === 'brambles',
      h = bramble ? 0.573 : 0.323;
    for (let i = 0; i < (near ? 4 : 2); i++) {
      const s = i % 2 ? 1 : -1,
        t = (i - 1.5) * 0.177;
      tri([-0.481, 0, t], [s * 0.264, h, t - 0.21], [0.461, 0.04, t], tint(c, 0.74), 19);
      tri([-0.211, 0.031, t - 0.24], [-s * 0.087, h * 1.169, t], [0.343, 0.049, t + 0.19], c, 19);
      if (near && name === 'morning glories')
        g.cone(x + t, y + h, z + s * 0.133, 0.013, 0.067, 0.041, 0xc0adf7, 5, 1.03, 10);
    }
  } else {
    const dry = /pampas|wheat|rush|cattail|hops/.test(name);
    const bloom = /poppies|snowdrop|flax|rose|cotton/.test(name);
    const reed = /rush|cattail/.test(name);
    const coral = /coral|sponge/.test(name);
    const litter = /leaves|needles/.test(name);
    const leaf = coral ? 0xbb604d : dry ? 0xb29953 : litter ? 0x926635 : c;
    const h =
      (litter ? 0.053 : dry || coral ? 0.943 : bloom ? 0.49 : name === 'yucca' ? 0.737 : 0.273) *
      (0.73 + 0.511 * seed);
    for (let i = 0; i < (near ? 8 : 3); i++) {
      const a = i * 2.39,
        b = Math.sin(a),
        l = Math.cos(a),
        r = 0.088 + i * 0.034,
        k = h * (0.71 + 0.28 * Math.sin(i + seed));
      const w = reed ? 0.034 : coral ? 0.124 : 0.069;
      const tip = [b * (r + 0.18), k, l * (r + 0.18)];
      tri(
        [b * r - l * w, -0.016, l * r + b * w],
        [b * r + l * w, 0.018, l * r - b * w],
        tip,
        tint(leaf, i % 2 ? 1 : 0.81),
        10,
      );
      if (near && i < 4) {
        if (bloom)
          oval(
            ...tip,
            0.046,
            0.039,
            0.045,
            /snow|white|cotton/.test(name) ? 0xf4ebcd : /flax/.test(name) ? 0x728dcf : 0xd6472c,
            10,
            4,
          );
        else if (dry) taper(...tip, 0.023, 0.023, 0.014, 0.014, 0.148, reed ? 0x874732 : 0xf4cf83, 10, 4);
      }
    }
  }
  return true;
}
