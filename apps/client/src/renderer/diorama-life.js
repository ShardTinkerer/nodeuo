import { rig, tint } from './diorama-craft.js';
import { drawStatue } from './diorama-figures.js';
import { drawMoorings, anchor } from './diorama-docks.js';
import { detail, signs, signGraphic } from './diorama-interiors.js';
import { dungeonProp, mushroom } from './diorama-dungeon-props.js';
import { drawWorkshop, workshopIndex } from './diorama-workshops.js';
import { drawProp } from './diorama-props.js';
import { drawEquipment } from './diorama-equipment.js';
import { drawUndergrowth } from './diorama-undergrowth.js';
import { arbor } from './diorama-arbor.js';
import { drawRitual } from './diorama-rituals.js';
import { drawSundries } from './diorama-sundries.js';
import { eligible } from './diorama-relief.js';
export { drawFigures, sampleFigure, swatch } from './diorama-figures.js';

const iron = 0x303335,
  brass = 0xae8451,
  bronze = 0x97683c,
  oak = 0x744c32,
  stone = 0x989287;
const tau = Math.PI * 2;
const mix = (x, z) => ((Math.imul(x + 1147, 1597334677) ^ Math.imul(z + 367, 3812015801)) >>> 0) / 4294967296;
const prism = (g, x, y, z, r, h, c, m = 0, n = 7) => g.cone(x, y, z, r, r, h, c, n, 1, m);

function lantern(g, o) {
  const { x, y, z, id } = o;
  const lit = ![0xb21, 0xb23, 0xb25].includes(id);
  const c = o.color ?? iron;
  const { link } = rig(g, x, y, z);
  g.cone(x, y, z, 0.328, 0.318, 0.24, stone, 8, 1, 4);
  g.cone(x, y + 0.24, z, 0.258, 0.139, 0.29, c, 8, 1, 16);
  g.cone(x, y + 0.491, z, 0.129, 0.097, 1.662, c, 8, 1, 16);
  for (const h of [0.49, 0.59, 1.922, 2.079]) prism(g, x, y + h, z, 0.124, 0.046, brass, 16, 8);
  g.cone(x, y + 2.084, z, 0.122, 0.336, 0.226, c, 6, 1, 16);
  prism(g, x, y + 2.302, z, 0.337, 0.062, brass, 16, 6);
  g.cone(x, y + 2.358, z, 0.226, 0.286, 0.503, lit ? 0xffdb79 : 0x374555, 6, 1, lit ? 1 : 0);
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) * tau) / 6,
      c = Math.sin(a),
      s = Math.cos(a);
    link([0.238 * c, 2.343, 0.238 * s], [0.303 * c, 2.889, 0.303 * s], 0.026, 0.03, iron, 16, 4);
    link([0.253 * c, 2.343, 0.253 * s], [0.278 * c, 2.558, 0.278 * s], 0.013, 0.009, brass, 16, 4);
  }
  prism(g, x, y + 2.85, z, 0.387, 0.058, brass, 16, 6);
  g.cone(x, y + 2.905, z, 0.413, 0.094, 0.291, c, 6, 1, 16);
  g.cone(x, y + 3.19, z, 0.069, 0, 0.203, brass, 6, 1, 16);
}
function portal(g, o) {
  const { x, y, z } = o;
  const { quad, tri, oval } = rig(g, x, y, z);
  g.cone(x, y, z, 1.292, 1.21, 0.201, 0x535b6b, 12, 1, 4);
  prism(g, x, y + 0.201, z, 1.194, 0.058, brass, 16, 12);
  g.cone(x, y + 0.259, z, 1.185, 1.106, 0.094, 0x677076, 12, 1, 4);
  const p = (a, r, depth) => [Math.cos(a) * r * 0.77, 1.637 + Math.sin(a) * r * 1.14, depth];
  // Tapered bands form a deep translucent-looking well inside a cut-stone ring.
  const rings = [0, 0.18, 0.39, 0.61, 0.76, 0.93, 1.02];
  const colours = [0x132d6f, 0x124b8f, 0x107ca4, 0x1699b3, 0x54d9d4, 0xc3faf1];
  for (let i = 0; i < 24; i++) {
    const a = (i * tau) / 24,
      b = a + tau / 24;
    for (let j = 1; j < rings.length; j++) {
      const h = rings[j],
        l = rings[j - 1],
        s = 0.224 * j;
      const c = tint(colours[j - 1], 0.84 + 0.16 * Math.sin(i * 0.68 + j));
      const u = p(a + s, l, l * 0.076),
        v = p(a + s + 0.224, h, h * 0.076);
      if (j === 1) tri(u, v, p(b + s + 0.224, h, h * 0.076), c, 18);
      else quad(u, v, p(b + s + 0.224, h, h * 0.076), p(b + s, l, l * 0.076), c, 18);
    }
    for (const sign of [-1, 1]) {
      const h = sign * 0.157;
      const wide = i % 6 === 0 ? 1.38 : 1.274;
      quad(p(a, 1, h), p(a, 1.063, h), p(b, 1.063, h), p(b, 1, h), brass, 16);
      quad(p(a, 1.063, h), p(a, wide, h), p(b, wide, h), p(b, 1.063, h), i % 2 ? 0x385263 : 0x577782, 4);
      quad(p(a, 1, h), p(b, 1, h), p(b, 1, 0), p(a, 1, 0), 0x6bb8ad, 18);
      quad(p(a, wide, h), p(b, wide, h), p(b, wide, 0), p(a, wide, 0), 0x2a455b, 4);
      if (i % 3 === 0) oval(...p((a + b) / 2, 1.166, h), 0.043, 0.069, 0.056, 0xa0f6dd, 18, 4);
    }
  }
  for (const i of [-1, 1]) {
    g.cone(x + i * 0.93, y + 0.31, z, 0.246, 0.163, 0.709, 0x456473, 6, 1, 4);
    prism(g, x + i * 0.93, y + 1, z, 0.23, 0.087, brass, 16, 6);
    oval(i * 0.93, 1.267, 0.012, 0.142, 0.261, 0.142, 0x5bddf3, 18, 5);
  }
  for (let i = 0; i < 9; i++) {
    const a = i * 2.7;
    oval(0.57 * Math.cos(a), 1.668 + Math.sin(a) * 0.887, 0.147, 0.019, 0.042, 0.019, 0xcafef9, 1, 4);
  }
}
function banner(g, o) {
  const { x, y, z, id } = o;
  const { block, link, point } = rig(g, x, y, z, id % 2 ? 0.31 : -0.31);
  const c = o.color ?? [0xad3f3c, 0x136e6c, 0x415e88, 0x8e3551][id % 4];
  block(0, 0, 0, 0.111, 2.085, 0.111, oak, 3);
  link([-0.601, 1.874, 0], [0.601, 1.874, 0], 0.047, 0.047, brass, 16, 6);
  g.cone(x, y + 2.01, z, 0.089, 0, 0.289, brass, 6, 1, 16);
  // Material 34 carries distance below the crossbar in the direction
  // channel. The woven border and diamond share every vertex with the cloth.
  const row = (u, h) => {
    const v = (1.818 - h) / 1.55;
    const z = 0.128 + 0.055 * v - 0.094 * Math.abs(u) + 0.065 * Math.cos(9 * u);
    return [...point(u, h, z), 0, 0, v];
  };
  const top = row(0, 1.818),
    crest = row(0, 1.57),
    centre = row(0, 1.169),
    base = row(0, 0.741),
    tip = row(0, 0.268);
  const tri = (a, b, d, col = c) => g.face(a, b, d, col, 1, 34);
  const quad = (a, b, d, e, col = c) => g.quad(a, b, d, e, col, 1, 34);
  for (const i of [-1, 1]) {
    const outer = row(0.223 * i, 1.169),
      inner = row(0.119 * i, 1.169);
    const a = row(0.437 * i, 1.818),
      b = row(0.437 * i, 1.169),
      d = row(0.437 * i, 0.586);
    const aa = row(0.486 * i, 1.818),
      bb = row(0.486 * i, 1.169),
      dd = row(0.486 * i, 0.621);
    quad(top, a, outer, crest);
    tri(a, b, outer);
    tri(outer, b, d);
    quad(outer, d, tip, base);
    tri(crest, outer, inner, brass);
    tri(inner, outer, base, 0xe9bb5e);
    tri(crest, inner, centre);
    tri(centre, inner, base);
    quad(a, aa, bb, b, brass);
    quad(b, bb, dd, d, brass);
  }
}
export function drawLife(g, model, handled = new Set(), leaves, unlisted, cache, displays) {
  const trees = new Set();
  const canopy = new Set();
  for (const o of model.objects)
    if (/tree|palm|cypress/.test(o.name) && !/leaves|needles/.test(o.name)) canopy.add(o.x * 128 + o.z);
  const workshop = workshopIndex(model.objects);
  const moorings = [],
    boards = [];
  for (const source of model.objects) {
    if (g.full) break;
    if (handled.has(source)) continue;
    const o = displays?.get(source) ?? source;
    const start = g.count;
    const { x, y, z, id, name = '' } = o;
    const n = mix(x + (model.ox ?? 0), z + (model.oz ?? 0));
    if (name === 'pier' || (name === 'rope' && id >= 0x3a6 && id <= 0x3a9)) moorings.push(o);
    else if (name === 'anchor') anchor(g, o);
    else if (signGraphic(o)) boards.push(o);
    else if ((id >= 0xb20 && id <= 0xb25) || name === 'lamp post') {
      if (cache) cache.prop(g, `lamp/${id}/${o.color}`, o, () => lantern(g, o));
      else lantern(g, o);
    } else if (id === 0xf6c || /moongate/.test(name)) {
      if (cache) cache.prop(g, 'portal', o, () => portal(g, o));
      else portal(g, o);
    } else if (
      name === 'sparkle' ||
      name === 'light' ||
      (id === 0x1647 && name === 'light source' && o.flags & 0x800000)
    ) {
      const points = name === 'sparkle' ? 9 : 1;
      for (let j = 0; j < points; j++) {
        const r = points === 1 ? 0.052 : 0.016 + (j % 3) * 0.008;
        const dx = x + (points === 1 ? 0 : Math.sin(j * 2.39 + n) * 0.277),
          dz = z + (points === 1 ? 0 : Math.cos(j * 2.39 + n) * 0.277);
        const h = y + 0.117 + j * 0.128,
          c = o.color ?? (points === 1 ? 0xffd277 : 0x9beee9);
        g.cone(dx, h, dz, 0, r, r * 2, c, 4, 1, 18);
        g.cone(dx, h + r * 2, dz, r, 0, r * 2, c, 4, 1, 18);
      }
    } else if (/statue/.test(name)) drawStatue(g, o);
    else if (/banner|flag$/.test(name)) banner(g, o);
    else if (drawWorkshop(g, o, x * x + z * z <= 144, workshop) || drawEquipment(g, o, x * x + z * z <= 81)) {
      // Flower garlands, Mushroom Hats and the Book of Bushido are gear.
    } else if (name === 'yew tree' && id >= 0x12b6 && id <= 0x12c7) {
      // The old art splits ONE yew into eight trunk slices and ten
      // canopy slices. The four central collision pieces are consecutive
      // along the isometric diagonal. Derive a stable centre from any
      // one of these, even where a block boundary cuts through the tree.
      if (id < 0x12b8 || id > 0x12bb) continue;
      const shift = id - 0x12b9 - 0.5;
      const a = x - shift,
        b = z + shift,
        k = a * 256 + b;
      if (trees.has(k)) continue;
      trees.add(k);
      greatYew(g, a, y, b, mix(a + (model.ox ?? 0), b + (model.oz ?? 0)));
    } else if (
      /tree|palm|cypress/.test(name) &&
      !/leaf|leaves|needles|potted|stump|blossom|sapling|small palm/.test(name)
    ) {
      const k = x * 256 + z;
      if (!trees.has(k)) {
        trees.add(k);
        if (cache) {
          const tier = canopyTier(g, x, z);
          const key = [id, name, o.color, o.hue, x + model.ox, z + model.oz, tier].join('/');
          cache.prop(g, key, o, () => tree(g, o, n, tier));
        } else tree(g, o, n, canopyTier(g, x, z));
      }
    } else if (drawUndergrowth(g, o, n, canopy)) {
      // Some canopy layers are already represented by the tree on this tile.
    } else if (/hedge|bush|fern|reed|flower|cactus|mushroom|potted|plant|small palm/.test(name))
      garden(g, o, n);
    else if (/pillar/.test(name) && name !== 'serpent pillar') g.box(x, y, z, 0.41, 1.29, 0.41, stone, 1, 4);
    else if (
      !drawProp(g, o, leaves, cache) &&
      !dungeonProp(g, o, n) &&
      !drawRitual(g, o, x * x + z * z <= 121) &&
      !detail(g, o, n) &&
      !drawSundries(g, o, x * x + z * z <= 100)
    ) {
      furniture(g, o);
      if (g.count === start && (o.serial || x * x + z * z <= 144) && eligible(o)) {
        if (unlisted && unlisted.length < 80)
          unlisted.push(o === source ? source : { ...source, display: { x, y, z } });
        else if (o.serial) {
          // A full relief buffer must not make live shard items disappear.
          const h = Math.max(0.129, Math.min(0.6, (o.height || 0) / 7));
          g.cone(x, y + 0.008, z, 0.172, 0.11, h, o.color ?? 0x996c49, 6, 1, 15);
        }
      }
    }
    if (o.serial) g.mark(start, o.serial);
  }
  if (moorings.length) drawMoorings(g, moorings);
  if (boards.length) signs(g, boards);
}

// Leave space for the next shop or path behind a dense grove. Only the
// decorative crown detail varies, never the positions of branch tips.
export function canopyTier(g, x, z) {
  const d = x * x + z * z;
  const capacity = g.remaining + g.count;
  if (d >= 144 || g.remaining < Math.max(1200, 0.1 * capacity)) return 0;
  return d < 81 && g.remaining > Math.max(2100, 0.2 * capacity) ? 2 : 1;
}

// A crown is a shallow mass of shaded leaves under several layers of
// perforated sprays. Keep seed and branch tips anchored to world coordinates
// even when the worker rebases the terrain or changes detail level.
function sprays(tri, x, y, z, r, c, seed, near) {
  tri.crown?.(x, y + r * 0.06, z);
  const k = 6;
  const base = [x, y - r * 0.21, z],
    tip = [x + r * 0.17, y + r * 0.49, z - r * 0.13];
  let previous;
  for (let j = 0; j <= k; j++) {
    const i = j % k,
      a = seed * 42 + (i * tau) / k;
    const u = Math.cos(a),
      v = Math.sin(a);
    const d = r * (0.62 + 0.125 * Math.sin(seed * 328 + i * 59));
    const edge = [x + d * u, y + r * (0.08 + 0.22 * Math.sin(i * 15 + seed * 37)), z + d * v];
    if (j) {
      tri(previous, base, edge, tint(c, 0.78), 10);
      tri(previous, edge, tip, tint(c, 0.88 + 0.065 * Math.cos(i * 21)), 10);
    }
    previous = edge;
    if (!j) continue;
    const b = tint(c, 0.88 + 0.18 * Math.sin(i * 36 + seed * 99));
    const fan = ((j % 3) + 0.1) * 0.19;
    // Lower, overhanging spray, then an upward bent one. Offset the
    // silhouettes and turn the ends so the tree reads well from below.
    for (let f = 0; f < (near ? 2 : 1); f++) {
      const h = y + (f ? 0.33 : 0.05) * r;
      const dr = r * (1.13 - 0.28 * fan - f * 0.168);
      const p = [x + u * dr, h + r * (fan - 0.46 + f * 0.23), z + v * dr];
      const q = [x + u * dr * 0.48 - v * r * 0.49, h - 0.2 * r, z + v * dr * 0.48 + u * r * 0.49];
      const t = [x + u * dr * 0.57 + v * r * 0.32, h + r * (fan + 0.15), z + v * dr * 0.57 - u * r * 0.32];
      const mid = [x + u * dr * 0.62, h + r * (0.11 + fan * 0.32), z + v * dr * 0.62];
      const col = f ? tint(c, 1.08 + fan * 0.22) : b;
      if (f) {
        if (j % 2) continue;
        // The extra spray diverges into a pair of curved leaflets. A
        // small fold near the midrib lets light through from either side.
        const bud = [x + u * r * 0.31, y + r * 0.24, z + v * r * 0.31];
        for (const sign of [-1, 1]) {
          const length = (0.64 + fan * 0.53 + 0.052 * sign) * r;
          const w = (0.27 + fan * 0.11) * r * sign;
          const corner = (distance, offset, rise) => [
            bud[0] + u * length * distance - v * w * offset,
            bud[1] + r * rise,
            bud[2] + v * length * distance + u * w * offset,
          ];
          const rib = corner(0.54, 0.42, 0.19 + fan * 0.27);
          const edge = corner(0.55, 1.19, 0.114);
          const end = corner(1, 0.74, fan * 0.57 - 0.04 + 0.079 * sign);
          tri(bud, rib, edge, col, 45);
          tri(edge, rib, end, tint(col, 1.13), 45);
          tri(bud, corner(0.56, -0.11, 0.066), rib, tint(col, 0.88), 45);
        }
        continue;
      }
      tri(mid, p, q, col, 19);
      tri(mid, t, p, tint(col, 1.12), 19);
      tri(mid, q, f ? tip : base, col, 19);
      tri(mid, f ? tip : base, t, col, 19);
      if (near) {
        tri(
          mid,
          [p[0] - 0.21 * v * r, p[1] + 0.19 * r, p[2] + 0.21 * u * r],
          [p[0] - 0.12 * r * u, p[1] - 0.12 * r, p[2] - 0.12 * r * v],
          tint(col, 1.21),
          45,
        );
      }
    }
  }
  tri.endCrown?.();
}

function greatYew(g, x, y, z, n) {
  const bark = 0x59402b;
  const near = x * x + z * z < 256;
  const { taper, link, tri } = arbor(g, x, y, z, Math.PI / 4, near);
  taper(0, -0.15, 0, 1.87, 1.26, 1.24, 0.82, 1.91, bark, 20, 13, 0.11, -0.07);
  taper(0.11, 1.74, -0.07, 1.24, 0.82, 0.83, 0.62, 3.8, bark, 20, 13, -0.31, 0.16);
  for (let i = 0; i < 13; i++) {
    const a = i * 2.399 + n;
    const u = Math.cos(a),
      v = Math.sin(a);
    const root = [u * 1.78, 0.52, v * 1.15],
      knee = [u * 2.42 - v * 0.32, 0.147, v * 1.71 + u * 0.36];
    const c = tint(bark, 0.85 + 0.25 * Math.sin(i * 17));
    link([u * 0.72, 3.68 + 0.54 * v, v * 0.46], root, 0.195, 0.44, c, 20, 6);
    link(root, knee, 0.43, 0.25, c, 20, 6);
    link(knee, [u * 3.21 - v * 0.09, -0.07, v * 2.88 + u * 0.33], 0.26, 0.067, c, 20, 6);
    if (near) {
      link(knee, [u * 2.72 - v * 0.91, -0.04, v * 1.93 + u * 0.98], 0.173, 0.012, c, 20);
      link([u * 1.87, 0.69, v * 1.26], [knee[0], 0.35, knee[2]], 0.115, 0.085, 0x53502b, 10, 5);
    }
    const h = 3.12 + i * 0.25,
      spread = 3.88 - i * 0.155;
    const b = [u * 1.7, h + 0.94, v * 1.29];
    const d = [u * spread, h + 1.23, v * spread * 0.93];
    const tip = [u * (spread + 0.28) + v * 0.42, h + 2.42, v * (spread + 0.28) - u * 0.42];
    const twig = [u * spread - v * 0.86, h + 1.816, v * spread + u * 0.91];
    link([-0.11, h - 0.61, 0], b, 0.63 - i * 0.023, 0.392 - i * 0.012, bark, 20, 7);
    link(b, d, 0.404 - i * 0.012, 0.211, bark, 20, 6);
    link(d, tip, 0.217, 0.078, bark, 20, 6);
    link(d, twig, 0.174, 0.059, bark, 20, 6);
    const c1 = tint(0x596134, 0.72 + i * 0.031);
    sprays(tri, ...tip, 1.79, c1, n + i * 0.131, near);
    sprays(tri, ...twig, 1.52, tint(c1, 0.93), n + i * 0.076, near);
    sprays(tri, b[0], h + 1.94, b[2], 1.934, c1, n + i * 0.181, near);
    if (near && i % 3 !== 1) {
      for (let j = 0; j < 4; j++) {
        const q = twig[0] + j * 0.086,
          p = twig[2] + j * 0.06;
        const end = twig[1] - 0.65 - 0.71 * Math.sin(1 + j * 0.68 + i * 4) ** 2;
        tri(
          [q - 0.064, twig[1], p],
          [q + 0.099, twig[1], p + 0.11],
          [q - 0.08, end, p + 0.061],
          0x526132,
          19,
        );
      }
    }
  }
}

function tree(g, o, n, tier) {
  const { x, y, z, id, name = '' } = o;
  const pine = /pine|cedar|fir tree/.test(name);
  const palm = /palm/.test(name);
  const bloom = id === 0x2476 || name.includes('cherry');
  const fruit = /apple|pear|peach/.test(name);
  const near = tier > 0;
  const c =
    o.color ??
    (bloom ? 0xac654b : pine ? 0x344c39 : [0x7d7939, 0x5e6638, 0x485a39, 0x985e2b][Math.floor(n * 4)]);
  const bark = 0x533e2d;
  const height = (fruit ? 1.82 : 2.9) + n * (fruit ? 1 : 1.55);
  const { taper, link, oval, tri } = arbor(g, x, y, z, n * tau, near);
  const bend = Math.sin(n * 17) * 0.35;
  taper(0, 0, 0, 0.323, 0.29, 0.211, 0.207, 0.506, bark, 20, 7);
  taper(0, 0.503, 0, 0.211, 0.207, 0.093, 0.092, height - 0.481, bark, 20, 7, bend, 0.02);
  if (near) {
    // Five asymmetric buttresses, each with a curved exposed ridge,
    // two flanks and a split reaching back down into the soil.
    for (let i = 0; i < 5; i++) {
      const a = i * 1.257 + n * 0.417,
        c = Math.cos(a),
        s = Math.sin(a);
      const arc = Math.sin(4.291 * i + n * 7),
        span = 0.741 + 0.153 * arc;
      const p = (r, y, w) => [r * c - w * s, y, r * s + w * c];
      const spine = [
        p(0.127, 0.63 + 0.15 * arc, 0),
        p(0.359, 0.224, 0.056 * arc),
        p(span * 0.759, 0.089, 0.092 * arc),
        p(span, -0.046, 0.043 * arc),
      ];
      const shade = tint(bark, 0.92 + 0.12 * arc);
      for (const sign of [-1, 1]) {
        const inner = p(0.19, 0.084, sign * 0.138),
          outer = p(span * 0.77, -0.027, sign * 0.083 + 0.092 * arc);
        tri(spine[0], inner, spine[1], shade, 20);
        tri(spine[1], inner, outer, shade, 20);
        tri(spine[1], outer, spine[2], shade, 20);
        tri(spine[2], outer, spine[3], shade, 20);
      }
      const root = p(span * 0.622, 0.077, 0.066 * arc);
      tri(spine[2], root, p(span * 0.905, -0.017, 0.224), shade, 20);
      if (tier === 2 && i % 2) {
        const knuckle = p(0.451, 0.074, 0.127);
        link(spine[1], knuckle, 0.068, 0.049, shade, 20, 4);
        link(knuckle, p(span * 1.14, -0.066, 0.281 * arc), 0.057, 0.011, shade, 20, 4);
      }
      if (i % 2 === 0) tri(spine[2], spine[1], p(0.43, 0.11, 0.053), 0x526132, 10);
    }
  }
  if (pine) {
    for (let i = 0; i < 4; i++) {
      const h = i * 0.774 + height * 0.336,
        r = 1.455 - i * 0.235,
        snow = o.hue === 0x481;
      taper(bend, h, 0, r * 0.3, r * 0.3, r, r, 0.26, tint(c, 0.73), 10, 8);
      taper(bend, h + 0.26, 0, r, r, 0, 0, 1.71, tint(c, 0.89 + i * 0.092), 10, 8);
      if (snow) taper(bend, h + 0.57, 0, r * 0.85, r * 0.85, 0, 0, 1.48, 0xe3f0fc, 13, 8);
      if (near)
        for (let j = 0; j < 8; j++) {
          const a = (j * tau) / 8,
            d = r * (0.94 + 0.156 * Math.sin(j + 3 * i));
          const dx = Math.cos(a),
            dz = Math.sin(a);
          const top = [bend + dx * d * 0.43, h + 1.312, dz * d * 0.43],
            tip = [bend + dx * d, h + 0.122, dz * d];
          const left = [tip[0] - 0.285 * dz, tip[1] + 0.22, tip[2] + 0.285 * dx];
          const right = [tip[0] + 0.285 * dz, tip[1] + 0.22, tip[2] - 0.285 * dx];
          tri(top, left, tip, tint(c, 0.96 + i * 0.118), 10);
          tri(top, tip, right, c, 10);
        }
    }
    return;
  }
  if (palm) {
    for (let i = 0; i < 11; i++) {
      const a = (tau * i) / 11,
        dx = Math.sin(a),
        dz = Math.cos(a),
        w = 0.26;
      const tip = [bend + dx * 2, height + 0.42 * Math.sin(2 * i), dz * 2];
      const p = [bend + dx, height + 0.663, dz],
        u = [bend, height, 0];
      for (const s of [-1, 1]) {
        const q = [p[0] + s * w * dz, p[1] - 0.12, p[2] - s * w * dx];
        tri(u, p, q, c, 10);
        tri(q, p, tip, tint(c, 1.11), 10);
      }
    }
    return;
  }
  const r = fruit ? 0.87 : 1 + n * 0.34;
  const dead = /dead|bare|burnt/.test(name);
  for (let i = 0; i < 6; i++) {
    const a = i * 2.399 + n * 4,
      l = r * (1.17 + 0.318 * Math.sin(i + 3 * n) - i * 0.104);
    const h = height + r * (i * 0.308 - 0.674 + 0.21 * Math.cos(2 * i + 6 * n));
    const u = Math.cos(a),
      v = Math.sin(a);
    const tip = [bend + l * u, h, l * v];
    const k = [bend * 0.64 + l * 0.65 * u - v * 0.15, h - 0.43 - r * 0.22, l * 0.636 * v + u * 0.14];
    const shaft = height * (0.397 + i * 0.083);
    const arm = [(bend * (shaft - 0.5)) / (height - 0.5), shaft, 0.01];
    const twig = [
      k[0] + u * r * 0.47 + v * 0.49,
      h - 0.36 + Math.sin(17 * i) * 0.267,
      k[2] + v * r * 0.47 - u * 0.49,
    ];
    if (tier === 2) {
      const joint = [
        arm[0] * 0.39 + k[0] * 0.61 - v * 0.056,
        arm[1] * 0.39 + k[1] * 0.61 + 0.083,
        k[2] * 0.61 + u * 0.056,
      ];
      link(arm, joint, 0.146 - i * 0.008, 0.108 - i * 0.004, bark, 20, 6);
      link(joint, k, 0.113 - i * 0.004, 0.077, bark, 20, 5);
      const knot = [joint[0] + v * 0.146, joint[1] + 0.171, joint[2] - u * 0.145];
      link(joint, knot, 0.066, 0.021, tint(bark, 0.85), 20, 4);
    } else link(arm, k, 0.132 - i * 0.008, 0.077, bark, 20, 5);
    link(k, tip, 0.084, 0.026, bark, 20, 4);
    link(k, twig, 0.063, 0.021, tint(bark, 0.85), 20, 4);
    if (near || dead) {
      link(twig, [twig[0] + 0.31 * u, twig[1] + 0.35, twig[2] + 0.39 * v], 0.028, 0, bark, 20, 4);
      link(twig, [twig[0] + 0.54 * u, twig[1] + 0.116, twig[2] + 0.51 * v], 0.029, 0, bark, 20, 4);
    }
    if (dead) continue;
    const shade = tint(c, 0.81 + i * 0.054);
    const seed = n + i * 0.211;
    sprays(tri, ...tip, r * (0.824 + i * 0.041), shade, seed, near);
    if (near) {
      const t = [twig[0] + u * 0.24, twig[1] + 0.23, twig[2] + v * 0.22];
      if (i % 2 === 0) sprays(tri, ...t, r * 0.47, tint(shade, 1.16), seed + 0.27, false);
      if (fruit) oval(t[0], t[1] - 0.18, t[2], 0.062, 0.062, 0.059, 0x883426, 0, 4);
    }
  }
  if (!dead) sprays(tri, bend, height + r * 1.39, 0, r * 0.882, tint(c, 1.14), n, near);
}

function garden(g, o, n) {
  const { x, y, z, name, id } = o;
  const { link, oval, taper, tri } = arbor(
    g,
    x,
    y,
    z,
    n * tau,
    x * x + z * z < 81 && /hedge|bush|tree/.test(name),
  );
  const potted = /pot|plant/.test(name),
    bloom = /flower/.test(name);
  if (/cactus/.test(name)) {
    const hi = 1 + n;
    taper(0, 0, 0, 0.171, 0.171, 0.121, 0.121, hi, 0x6d8b49, 10, 7);
    for (const s of [-1, 1]) {
      link([0, hi * 0.52, 0], [s * 0.308, hi * 0.56, 0], 0.082, 0.071, 0x768d43, 10);
      taper(s * 0.308, hi * 0.56, 0, 0.09, 0.09, 0.062, 0.062, 0.37, 0x719649, 10, 5);
      oval(s * 0.308, hi * 0.56 + 0.37, 0, 0.07, 0.092, 0.057, 0xf3786f, 10, 5);
    }
    return;
  }
  if (/hedge|bush/.test(name)) {
    const foliage = o.color ?? (id === 0xc90 ? 0x43573a : 0x685f32);
    sprays(tri, 0, 0.343, 0, 0.61, foliage, n, true);
    sprays(tri, 0.046, 0.59, 0.038, 0.482, tint(foliage, 1.19), n + 0.18, false);
    return;
  }
  if (/mushroom/.test(name)) {
    return mushroom(g, o, n);
  }
  if (potted) {
    taper(0, 0, 0, 0.21, 0.21, 0.337, 0.337, 0.461, 0x89503c, 0, 8);
    taper(0, 0.383, 0, 0.363, 0.363, 0.373, 0.373, 0.091, 0x996145, 0, 8);
    if (name.includes('tree')) {
      link([0, 0.441, 0], [0, 1.112, 0], 0.069, 0.043, oak, 20, 6);
      for (let j = 0; j < 4; j++) {
        const a = j * 2.45;
        const q = [Math.cos(a) * 0.21, 0.95 + j * 0.083, Math.sin(a) * 0.21];
        link([0, 0.729, 0], q, 0.031, 0.013, oak, 20, 4);
        sprays(tri, ...q, 0.263, j % 2 ? 0x58613b : 0x736836, j + n, false);
      }
      sprays(tri, 0.018, 1.36, 0.06, 0.265, 0x897941, n, false);
      return;
    }
  }
  const h = potted ? 0.477 : 0.112;
  const length = potted ? 0.24 : 0.367;
  for (let i = 0; i < 8; i++) {
    const a = (tau * i) / 8,
      dx = Math.sin(a) * length,
      dz = Math.cos(a) * length;
    const leaf = h + 0.231 + 0.1 * Math.sin(i * 3.13 + n * 9);
    tri(
      [0, h, 0],
      [dx * 0.57 - dz * 0.26, leaf, dz * 0.57 + dx * 0.26],
      [dx, leaf + 0.047, dz],
      0x495034,
      10,
    );
    tri(
      [0, h, 0],
      [dx * 0.57 + dz * 0.26, leaf, dz * 0.57 - dx * 0.26],
      [dx, leaf + 0.047, dz],
      0x697344,
      10,
    );
    if (bloom && i % 2 === 0) {
      const cy = leaf + 0.13;
      link([0, h, 0], [dx, cy, dz], 0.018, 0.012, 0x597329, 10, 3);
      const c = o.color ?? [0xc59252, 0x9f4432, 0x987179, 0xaf6566, 0xd3caac][(id + i) % 5];
      taper(dx, cy - 0.047, dz, 0.027, 0.027, 0.083, 0.086, 0.092, c, 10, 5);
      taper(dx, cy + 0.045, dz, 0.03, 0.03, 0.027, 0.026, 0.027, 0xffc241, 10, 5);
    }
  }
}

function furniture(g, o) {
  const { id, x, y, z, name = '' } = o;
  const { block, taper, oval, link } = rig(g, x, y, z, id % 2 && id !== 0x821 ? Math.PI * 0.5 : 0);
  if (/snowman/.test(name)) {
    oval(0, 0.51, 0, 0.51, 0.51, 0.51, 0xe4f6ff, 13, 8);
    oval(0, 1.055, 0, 0.367, 0.391, 0.367, 0xffffff, 13, 7);
    oval(0, 1.571, 0, 0.278, 0.308, 0.278, 0xffffff, 13, 7);
    taper(0, 1.778, 0, 0.421, 0.421, 0.41, 0.41, 0.081, iron, 0, 9);
    taper(0, 1.829, 0, 0.231, 0.231, 0.252, 0.252, 0.273, iron, 0, 9);
    taper(0, 1.291, 0, 0.31, 0.31, 0.321, 0.321, 0.122, 0xae3836, 15, 8);
    for (const s of [-1, 1]) {
      link([s * 0.221, 1.03, 0], [s * 0.825, 1.258, 0.11], 0.042, 0.016, oak, 3);
      oval(s * 0.094, 1.588, 0.253, 0.03, 0.046, 0.023, iron, 0, 4);
    }
    link([0, 1.55, 0.238], [0, 1.542, 0.51], 0.058, 0, 0xff7722);
  } else if (/fence|hitching post|iron gate/.test(name)) {
    const metal = name.includes('iron'),
      c = metal ? iron : oak;
    for (const i of [0, 1]) block(0, 0.287 + i * 0.56, 0, 1, 0.094, 0.1, c, metal ? 16 : 3);
    block(-0.448, 0, 0, 0.126, 1.136, 0.126, c, metal ? 16 : 3);
    if (metal)
      for (let i = -1; i < 3; i++) {
        block(i * 0.211 - 0.103, 0.08, 0, 0.037, 0.97, 0.037, c, 16);
        taper(i * 0.211 - 0.103, 1.038, 0, 0.049, 0.049, 0, 0, 0.129, c, 16, 5);
      }
  } else if (/barrel|keg|basket/.test(name)) {
    const fruit = name.includes('basket'),
      h = fruit ? 0.347 : 0.86;
    taper(0, 0, 0, 0.315, 0.315, 0.393, 0.393, h * 0.5, oak, 3, 9);
    taper(0, h * 0.5, 0, 0.393, 0.393, 0.335, 0.335, h * 0.5, oak, 3, 9);
    for (const k of [0.1, 0.81])
      taper(0, k * h, 0, 0.368, 0.368, 0.365, 0.365, 0.061, fruit ? bronze : iron, 16, 9);
    if (fruit)
      for (let j = 0; j < 7; j++)
        oval(
          0.195 * Math.cos(j),
          0.346,
          0.195 * Math.sin(j),
          0.103,
          0.122,
          0.103,
          j % 2 ? 0xa9bf51 : 0xc55334,
          0,
          5,
        );
  } else if (/crate|chest|box|coffer/.test(name)) {
    block(0, 0.01, 0, 0.852, 0.655, 0.718, oak, 3);
    for (const s of [-1, 1]) block(s * 0.294, 0, 0, 0.087, 0.691, 0.733, iron, 16);
    block(0, 0.448, 0, 0.883, 0.051, 0.747, brass, 16);
    block(0, 0.356, 0.388, 0.135, 0.174, 0.059, bronze, 16);
  } else if (/bench|chair|table|stool|throne/.test(name)) {
    const table = name.includes('table'),
      seat = table ? (o.height || 6) / 7 - 0.117 : 0.522;
    for (const i of [-1, 1])
      for (const j of [-1, 1]) block(i * 0.341, 0, j * 0.238, 0.106, seat, 0.111, oak, 3);
    block(0, seat, 0, 0.995, 0.117, table ? 0.989 : 0.731, oak, 3);
    if (/chair|throne/.test(name)) {
      for (const i of [-1, 1]) block(i * 0.321, seat, -0.337, 0.098, 0.886, 0.098, oak, 3);
      block(0, seat + 0.491, -0.334, 0.774, 0.317, 0.103, oak, 3);
    }
  } else if (/trough/.test(name)) {
    block(0, 0.03, 0, 0.981, 0.621, 0.846, oak, 3);
    block(0, 0.653, 0, 0.85, 0.042, 0.75, 0x4e8397, 2);
    for (const k of [-1, 1]) block(0, 0.613, k * 0.411, 0.98, 0.14, 0.08, oak, 3);
  } else if (/gravestone|tombstone/.test(name)) {
    block(0, 0, 0, 0.82, 0.238, 0.55, stone, 4);
    block(0, 0.223, 0, 0.652, 0.881, 0.284, stone, 4);
    taper(0, 1.1, 0, 0.33, 0.15, 0.233, 0.15, 0.187, stone, 4, 4);
    for (const s of [-1, 1]) {
      block(0, 0.485, 0.148 * s, 0.058, 0.523, 0.023, iron);
      block(0, 0.813, 0.148 * s, 0.315, 0.065, 0.023, iron);
    }
  } else if (/anvil|training dummy|archery butte/.test(name)) {
    taper(0, 0, 0, 0.39, 0.39, 0.318, 0.316, 0.6, oak, 3, 8);
    if (name.includes('anvil')) {
      block(0, 0.578, 0, 0.396, 0.394, 0.447, iron, 16);
      block(0, 0.873, 0, 0.807, 0.132, 0.477, iron, 16);
    } else if (name.includes('archery')) {
      block(0, 0.6, 0, 0.141, 0.752, 0.112, oak, 3);
      for (let j = 0; j < 4; j++)
        oval(
          0,
          1.263,
          0.08 * j,
          0.608 - j * 0.138,
          0.608 - j * 0.138,
          0.1,
          j % 2 ? 0xc04535 : 0xefcd89,
          15,
          12,
        );
    } else {
      block(0, 0.55, 0, 0.134, 1.223, 0.134, oak, 3);
      block(0, 1.4, 0, 1.423, 0.15, 0.15, oak, 3);
      oval(0, 1.224, 0, 0.294, 0.437, 0.252, bronze, 15, 7);
      oval(0, 1.822, 0, 0.235, 0.234, 0.219, 0xddb368, 15, 7);
    }
  } else if (/forge|brazier|torch|campfire|candle|lantern/.test(name)) {
    const big = /forge|brazier/.test(name);
    if (big) taper(0, 0.01, 0, 0.449, 0.449, 0.45, 0.45, 0.701, stone, 4, 8);
    else block(0, 0, 0, 0.105, 0.48, 0.105, oak, 3);
    taper(
      0,
      big ? 0.69 : 0.48,
      0,
      big ? 0.318 : 0.055,
      big ? 0.318 : 0.055,
      big ? 0.448 : 0.103,
      big ? 0.448 : 0.103,
      0.171,
      iron,
      16,
      7,
    );
    for (let i = 0; i < 4; i++) {
      const d = big ? 0.149 : 0.036,
        r = big ? 0.161 : 0.061;
      taper(
        d * Math.sin(i * 2),
        big ? 0.857 : 0.651,
        d * Math.cos(i * 2),
        r,
        r,
        0,
        0,
        r * (2.08 + i * 0.402),
        i % 2 ? 0xffba39 : 0xffe4a6,
        1,
        6,
        0.067,
        0.038,
      );
    }
  } else if (/rock|stone$|boulder/.test(name) && o.height > 0) {
    oval(0, 0.157, 0, 0.377, 0.257, 0.334, stone, 4, 6);
  }
}
