// Map-only decorations. Live goods and custom shard art keep their own
// item/override paths. The original sprite files are never modified.
import { rig, tint } from './diorama-craft.js';
import { drawDisplayFigure } from './diorama-displays.js';
import { drawTownscape } from './diorama-townscape.js';
import { drawCuriosities } from './diorama-curiosities.js';

const soil = 0x674633,
  rock = 0x70695e,
  copper = 0xb48043,
  white = 0xe6d6ba,
  teal = 0x327376;
const sides = [-1, 1];
// Directional or frame variants which use the same named object as a
// catalogued item. This is a local render copy, never a serial or map edit.
const aliases = new Map([
  ['torso', 0x1d9f],
  ['body', 0x1d1a],
  ['head', 0x1f1f],
  ['legs', 0x1cdf],
  ['fork', 0x9f5],
  ['canteloupe%s%', 0xc79],
  ['cabinet', 0x2817],
  ['crossbow bolts', 0x1bfc],
  ['right arm', 0x1da2],
  ['full vials', 0x185d],
  ['saddle', 0xf38],
  ['right leg', 0x1da4],
  ['left leg', 0x1da3],
  ['fur', 0x1875],
  ['fishing weight', 0xdcf],
  ['left arm', 0x1da1],
  ['scales', 0x1852],
  ['shafts', 0x1bd5],
  ['slab%s% of bacon', 0x976],
  ['empty vials', 0x185b],
  ['tray', 0x991],
  ['string of shells', 0xfd3],
  ['heating stand', 0x1849],
  ['futon', 0x295e],
  ['knife', 0x9f7],
  ['frypan', 0x97f],
  ['skinned goat', 0x1e88],
  ['glass pitcher', 0xff6],
  ['arrow shafts', 0x1024],
  ['arrow fletching', 0x1022],
  ['guillotine', 0x1230],
  ['hook', 0x1e9a],
  ['feathers', 0x1021],
  ['nails', 0x102e],
  ['ceramic mug', 0x996],
  ['moulding board', 0x14e9],
  ['tray of sushi', 0x2840],
  ['hourglass', 0x1811],
  ['lockpicks', 0x14fd],
  ['checkers', 0xe1b],
  ['wasabi', 0x24eb],
  ['lever', 0x108e],
  ['beeswax', 0x1426],
  ['iron maiden', 0x124d],
  ['basin', 0xe78],
  ['elven reading desk', 0x2df5],
  ['spoon', 0x9f9],
  ['ship plans', 0x14f2],
  ['millstone', 0x1884],
  ['bust', 0x12cb],
  ['simple elvin armoir', 0x2d05],
  ['inkwell', 0x2d61],
  ['jointing plane', 0x1030],
  ['glass', 0x1f81],
  ['easel', 0xf69],
  ['knitting', 0xdf6],
  ['floor saw', 0x11ac],
  ['gargoyle musical ins', 0x403b],
  ['ballista', 0x1700],
  ['smoothing plane', 0x1032],
  ['moulding planes', 0x102c],
  ['bamboo flute', 0x2805],
  ['mini house', 0x2304],
  ['banana%s%', 0x171f],
  ['dartboard', 0x1e2e],
  ['mangled dread horn', 0x3156],
]);
const unnamed = new Map([
  [0x2db, 'sprouts'],
  [0xafa, 'goza mat'],
  [0xeb0, 'flower vase'],
  [0xfc2, 'feathers'],
  [0x1944, 'ship plans'],
  [0x1949, 'crystal altar'],
  [0x194f, 'basket'],
  [0x1c11, 'codex'],
  [0x1f23, 'wildfire scroll'],
  [0x2004, 'basket'],
  [0x207d, 'spire'],
  [0x207e, 'side table'],
  [0x207f, 'lectern'],
  [0x2a5c, 'side table'],
  [0x2a61, 'landscape'],
  [0x2a6d, 'landscape'],
  [0x2fdc, 'emerald spire'],
  [0x3128, 'bare sapling'],
  [0x3184, 'sprouts'],
  [0x318c, 'entrails'],
  [0x32f0, 'spire'],
  [0x3612, 'pylon'],
  [0x364c, 'gruesome standard'],
  [0x364d, 'gruesome standard'],
  [0x364e, 'spire'],
  [0x364f, 'spire'],
  [0x3650, 'spire'],
  [0x365a, 'vault east'],
  [0x365b, 'vault east'],
  [0x3660, 'magical crystal'],
  [0x369c, 'gruesome standard'],
  [0x3b0e, 'jellyfish'],
  [0x3b10, 'seahorse'],
  [0x3b15, 'coral'],
  [0x3bb6, 'landscape'],
  [0x3bb7, 'landscape'],
  [0x3db1, 'spit'],
  [0x3ee9, 'ship rail'],
  [0x3eea, 'ship rail'],
  [0x3eec, 'ship rail'],
  [0x3f0c, 'cherry blossoms'],
  [0x3f16, 'decorative topiary'],
  [0x3f24, 'side chair'],
]);
const unused = new Set([
  0xe5a, 0x18c9, 0x229a, 0x229b, 0x229d, 0x229e, 0x22a0, 0x22a3, 0x22a4, 0x22aa, 0x22ab, 0x2821, 0x3b42,
  0x3b43,
]);
export function hiddenDecoration(o) {
  return (
    !o.serial &&
    ((o.name === 'dark source' && o.id === 0x1646) ||
      (!o.name && o.exhibit === 'district' && o.unnamed && !o.height && !o.flags && unused.has(o.id)))
  );
}

function unlabelled(o) {
  const id = o.id;
  if (!o.unnamed || (o.exhibit !== 'district' && o.exhibit !== 'collection')) return;
  if ((id >= 0x35ea && id <= 0x35ec) || (id >= 0x3605 && id <= 0x3608)) return 'ice spire';
  if (id >= 0x3651 && id <= 0x3656) return 'fiery rune';
  if (id >= 0x365c && id <= 0x365f) return 'cityflag';
  if (id >= 0x3af9 && id <= 0x3afb) return 'coral';
  if (id >= 0x3afe && id <= 0x3b0b) return 'tropical fish';
  if (id >= 0x3d9c && id <= 0x3dae) return 'curtain sash';
  if (id >= 0x3f08 && id <= 0x3f18) return 'goza mat';
  if (id >= 0x3f19 && id <= 0x3f1c) return 'knight';
  return unnamed.get(id);
}

function marine({ oval, quad, link, taper }, name, id, near) {
  if (name === 'jellyfish') {
    oval(0, 0.42, 0, 0.19, 0.11, 0.19, 0x66c480, 18);
    for (let i = 0; i < 6; i++)
      link(
        [0.13 * Math.sin(i), 0.38, 0.13 * Math.cos(i)],
        [0.12 * Math.sin(i) + 0.051, 0.03 + i * 0.02, 0.12 * Math.cos(i)],
        0.014,
        0.004,
        0x9dda8c,
      );
  } else if (name === 'seahorse') {
    oval(0, 0.19, 0, 0.081, 0.159, 0.058, 0xc3a352);
    link([0, 0.31, 0], [0.16, 0.29, 0], 0.063, 0.019, 0xafa054);
    link([0, 0.06, 0], [-0.113, 0.013, 0], 0.035, 0.008, 0xafa054);
  } else if (name === 'coral') {
    for (let i = 0; i < (near ? 6 : 3); i++) {
      const a = id + i * 2.39,
        c = 0xaaa49b;
      taper(
        Math.sin(a) * 0.143,
        0,
        Math.cos(a) * 0.161,
        0.122,
        0.109,
        0.098,
        0.072,
        0.198 + i * 0.026,
        c,
        4,
        5,
        0.07 * Math.sin(a),
        0.07 * Math.cos(a),
      );
    }
  } else {
    const c = [
      0x4768bc, 0xc59a39, 0xde6440, 0xcac343, 0x3d4d7f, 0xdd7339, 0x8c9395, 0xb55621, 0xe3c944, 0x717da5,
      0xca7024, 0xe3a54c, 0x9251ac, 0xe68c55,
    ][id - 0x3afe];
    const h = 0.077 + 0.013 * (id % 4);
    oval(0, 0.12, 0, 0.22, h, 0.057, c, 0, 6);
    for (const s of sides) {
      quad(
        [-0.15, 0.132, 0],
        [-0.295, 0.246, s * 0.042],
        [-0.295, 0.027, s * 0.02],
        [-0.15, 0.109, 0],
        tint(c, 0.8),
        0,
      );
      if (near) {
        oval(0.126, 0.14, s * 0.046, 0.013, 0.014, 0.012, 0x181616, 0, 4);
        if (id % 3)
          link(
            [0, 0.12 - h, s * 0.025],
            [0.01, 0.12 + h, s * 0.029],
            0.026,
            0.023,
            id % 2 ? white : 0x332427,
            0,
            4,
          );
      }
    }
  }
}

function orchard({ oval, link, taper }, n, id, near) {
  const blossom = n === 'cherry blossoms' || n === 'plum blossoms',
    bare = n === 'bare sapling';
  const h = bare ? 0.68 : blossom ? 1.69 : 0.85;
  const c = n === 'cherry blossoms' ? 0xe688a5 : n === 'plum blossoms' ? 0xaa528f : 0x618239;
  if (n === 'decorative topiary') taper(0, 0, 0, 0.23, 0.23, 0.31, 0.31, 0.39, 0x967154, 11, 7);
  link([0, 0, 0], [0.055, h, 0], h * 0.077, h * 0.042, soil, 20);
  for (let i = 0; i < (near ? 6 : 3); i++) {
    const a = i * 2.4 + id,
      d = h * (0.39 - 0.037 * i),
      x = d * Math.sin(a),
      z = d * Math.cos(a),
      y = h * (0.88 + 0.088 * i);
    if (i < 4) link([0, h * (0.51 + 0.1 * i), 0], [x, y, z], 0.048, 0.011, soil, 20, 4);
    if (!bare) oval(x, y, z, h * 0.32, h * 0.29, h * 0.34, tint(c, 0.78 + 0.06 * i), 10, near ? 6 : 4);
  }
  if (!bare) oval(0, h * 1.35, 0, h * 0.35, h * 0.28, h * 0.36, tint(c, 1.12), 10, 6);
}

function canal({ block }, id) {
  const i = Math.floor((id - 0x437e) / 4);
  block(0, 0, 0, 1, 0.29, 1, 0x837866, 4);
  block(0, 0.291, 0, 0.996, 0.086, 0.996, 0x3d90a6, 2);
  for (const sign of sides) {
    const u = sign * 0.42;
    block(u, 0.292, 0, 0.16, 0.33, 1, 0x9c937d, 4);
    block(u, 0.619, 0, 0.19, 0.068, 1, 0xc9bb99, 11);
  }
  if (i !== 0 && i !== 1 && i !== 7 && i !== 8 && i !== 9) return;
  block(-0.355, 0.31, 0, 0.29, 0.988, 0.99, 0xa69c86, 4);
  block(-0.345, 1.296, 0, 0.321, 0.078, 1, 0xbfb18b, 11);
}

function natural(r, o, near) {
  const { name: n, id } = o;
  const { taper, oval, link, block, quad } = r;
  if (n === 'decorative acorn') {
    taper(0, 0.061, 0, 0.043, 0.206, 0.178, 0.171, 0.308, 0xaa7744, 3);
    taper(0, 0.366, 0, 0.202, 0.193, 0.103, 0.109, 0.145, 0x765034, 20);
    link([0, 0.489, 0], [0.066, 0.612, 0.016], 0.027, 0.012, soil, 20);
    for (const s of sides) link([s * 0.068, 0.184, 0], [s * 0.099, 0, 0], 0.026, 0.031, soil, 3);
  } else if (n === 'hammock' && id >= 0x11f0 && id <= 0x11f3) {
    // Two sprites per sling. Each half reaches half a tile past its centre.
    const s = id === 0x11f0 || id === 0x11f3 ? -1 : 1;
    const p = (u, v) =>
      id < 0x11f2
        ? [s * (1.5 * u - 1), 0.351 + 0.162 * u * u + v * v * 0.51, v]
        : [v, 0.351 + 0.162 * u * u + v * v * 0.51, s * (1.5 * u - 1)];
    for (const side of sides) {
      quad(p(0, 0), p(0, side * 0.351), p(0.73, side * 0.351), p(0.73, 0), 0xc9ac83, 15);
      link(p(0, side * 0.351), p(0.73, side * 0.351), 0.022, 0.022, 0x85924b, 15);
      const end = p(1, 0);
      end[1] += 0.29;
      link(p(0.73, side * 0.351), end, 0.018, 0.025, 0x85924b, 15);
      if (near) link(p(0.73, side * 0.151), end, 0.012, 0.012, white, 15);
    }
  } else if (n === 'clouds') {
    // Keep the banks light. Eodon can contain hundreds in one camera view.
    for (let i = 0; i < (near ? 3 : 1); i++) {
      const h = i ? 0.35 : 0.53;
      taper(
        Math.sin(id + i * 3) * 0.63,
        -0.156,
        i ? 0.2 : -0.31,
        0.77,
        0.7,
        0.26,
        0.39,
        h,
        0xe0ded3,
        0,
        5,
        0,
        0,
        3,
      );
    }
  } else if (
    n === 'sprouts' ||
    n === 'wheat sprouts' ||
    n === 'dried herbs' ||
    n === 'mandrake' ||
    n === 'hops cones' ||
    n === 'morning glory' ||
    n === 'valentinerose dropsp' ||
    n === 'gargoyle tower vines'
  ) {
    const hanging = n === 'dried herbs' || n === 'gargoyle tower vines';
    const h = hanging ? (n === 'dried herbs' ? 0.49 : 2.86) : 0.26;
    for (let i = 0; i < (near ? 5 : 3); i++) {
      const a = id + i * 2.399,
        x = Math.sin(a) * 0.145,
        z = Math.cos(a) * 0.143;
      const top = h * (0.71 + 0.043 * i),
        c = hanging ? 0xa78a48 : 0x5c8831;
      link([0, hanging ? h : 0, 0], [x, hanging ? h - top : top, z], 0.019, 0.006, c, 10, 4);
      if (near)
        oval(
          x,
          hanging ? h - top : top,
          z,
          0.05,
          0.088,
          0.035,
          n === 'morning glory' ? 0x655da0 : n.startsWith('valentine') ? 0xb72d4b : c,
          10,
          4,
        );
    }
  } else if (
    n === 'rock' ||
    n === 'rocks' ||
    n === 'sandstone' ||
    n === 'rock and sand' ||
    n === 'sand' ||
    n === 'zen rock garden' ||
    n === 'ree' ||
    n === 'forest'
  ) {
    if (!o.height || n === 'zen rock garden')
      block(
        0,
        0.002,
        0,
        1,
        0.021,
        1,
        n === 'forest' ? 0x45723b : n === 'rock' || n === 'rocks' ? 0x2a6475 : 0xba9664,
        n === 'rock' || n === 'rocks' ? 2 : 21,
      );
    if (n === 'sand' && !o.height) return true;
    const h = Math.max(0.215, o.height / 7 || 0);
    for (let i = 0; i < (near ? 3 : 1); i++) {
      const a = id + i * 2.4;
      taper(
        Math.sin(a) * 0.226,
        0,
        Math.cos(a) * 0.212,
        0.27,
        0.29,
        0.132,
        0.125,
        h / (1 + 0.47 * i),
        n.startsWith('sand') ? 0xb69267 : rock,
        21,
        6,
        0.06,
        0.054,
      );
    }
  } else if (
    n === 'spire' ||
    n === 'emerald spire' ||
    n === 'ice spire' ||
    n === 'crystal altar' ||
    n === 'magical crystal' ||
    n === 'moonstone_element_c'
  ) {
    const c =
      o.color ??
      (n === 'spire' ? (id === 0x32f0 ? 0x696464 : 0x3d2c37) : n === 'emerald spire' ? 0x45b767 : 0x6cbfc8);
    const h = Math.max(0.46, o.height / 7 || 0);
    if (n === 'crystal altar') block(0, 0, 0, 0.83, 0.42, 0.83, 0xb0a595, 4);
    for (let i = 0; i < (near ? 3 : 1); i++) {
      const u = i ? 0.26 * Math.sin(i * 3 + id) : 0,
        v = i ? 0.26 * Math.cos(i * 3 + id) : 0;
      const m = n === 'spire' ? 4 : 18,
        y = n === 'crystal altar' ? 0.399 : 0;
      const half = h * (i ? 0.29 : 0.71);
      taper(u, y, v, 0.216, 0.204, 0.14, 0.15, half, c, m, 5, u * 0.44, v * 0.44);
      taper(
        u * 1.44,
        y + half,
        v * 1.44,
        0.14,
        0.15,
        0,
        0,
        half * 0.42,
        tint(c, 1.19),
        m,
        5,
        u * 0.55,
        v * 0.55,
      );
    }
  } else if (n === 'wave' || n === 'ripples' || n === 'pond' || n === 'missing_name') {
    const dirt = n === 'missing_name' && id === 0x415;
    block(0, 0.006, 0, 1, 0.026, 1, dirt ? soil : teal, dirt ? 21 : 2);
    if (n === 'wave' || n === 'ripples')
      for (let i = 0; i < 3; i++) {
        const z = 0.24 * i - 0.25;
        quad(
          [-0.48, 0.041, z],
          [0.48, 0.045, z],
          [0.4, 0.053, z + 0.047],
          [-0.39, 0.048, z + 0.058],
          0xc6d8d1,
          2,
        );
      }
  } else if (n === 'ant hill') {
    taper(0, 0, 0, 0.49, 0.49, 0.18, 0.18, 0.84, 0x957052, 21);
    taper(0, 0.842, 0, 0.134, 0.14, 0.134, 0.14, 0.003, 0x241811, 21);
  } else if (n === 'hole' || n === 'sinkhole') {
    const ix = Math.floor((id - 0x30e7) / 6) - 2.5,
      iz = ((id - 0x30e7) % 6) - 2.5;
    const distance = n === 'hole' ? 2.43 : Math.hypot(ix, iz);
    block(0, 0.007, 0, 1, 0.015, 1, tint(soil, 0.18 + 0.23 * distance), 21);
    if (distance > 2.32)
      for (let i = 0; i < 3; i++)
        oval(0.3 * Math.sin(id + i), 0.024, 0.32 * Math.cos(id + i), 0.161, 0.046, 0.19, rock, 21, 4);
  } else if (
    n === 'bees' ||
    n === 'swarm' ||
    n === 'magical sparkles' ||
    n === 'glow' ||
    n === 'explosion' ||
    n === 'explosion ball' ||
    n === 'fire snake' ||
    n === 'fire trap'
  ) {
    const insect = n === 'bees' || n === 'swarm',
      fire = /fire|explosion/.test(n);
    const c = fire ? 0xd77526 : insect ? 0xb0933f : 0x8bdfbf;
    for (let i = 0; i < (near ? 9 : 4); i++) {
      const a = id + i * 2.4;
      const d = fire ? 0.22 : 0.32;
      const h = fire ? 0.19 + Math.sin(a) * 0.12 : 0.059;
      taper(
        d * Math.sin(a),
        fire ? 0.004 : 0.05 + i * 0.058,
        d * Math.cos(a),
        h * 0.48,
        h * 0.46,
        0,
        0,
        h,
        c,
        insect ? 0 : 18,
        4,
        0.033,
      );
    }
  } else if (n === 'tree stump' || n === 'dishing stump' || n === 'burned wood') {
    taper(0, 0, 0, 0.362, 0.331, 0.262, 0.247, 0.416, n === 'burned wood' ? 0x372924 : soil, 20);
    taper(0, 0.415, 0, 0.219, 0.207, 0.216, 0.2, 0.012, 0xc59d6a, 3);
  } else return false;
  return true;
}

export function drawDistrict(g, source, near, drawKnownDrop) {
  if (source.serial) return false;
  if (hiddenDecoration(source)) return true;
  return drawDistrictItem(g, source, near, drawKnownDrop);
}

// Callers may pass the collection callback to resolve directional aliases.
// A direct district import never depends on the drop router.
export function drawDistrictItem(g, source, near, drawKnownDrop) {
  const o = source.name ? source : { ...source, name: unlabelled(source) };
  if (!o.name) return false;
  near = near && g.count < 150000;
  const { x, y, z, id, name: n } = o;
  // TileData cuts off both directions at "large gargoyle bed (".
  const east = n === 'large gargoyle bed (' && id >= 0x4019 && id <= 0x4021;
  const yaw = n.startsWith('canal ')
    ? (['east', 'north', 'south', 'west'].indexOf(n.split(' ').pop()) * Math.PI) / 2
    : east || /east|\(eas/.test(n)
      ? Math.PI / 2
      : 0;
  const r = rig(g, x, y, z, yaw);
  if (n.startsWith('canal ')) canal(r, id);
  else if (n === 'jellyfish' || n === 'seahorse' || n === 'coral' || n === 'tropical fish')
    marine(r, n, id, near);
  else if (
    n === 'cherry blossoms' ||
    n === 'plum blossoms' ||
    n === 'bare sapling' ||
    n === 'decorative topiary'
  )
    orchard(r, n, id, near);
  else if (n === 'goza mat' || n === 'fiery rune' || n === 'patch') {
    const c =
      o.color ??
      (n === 'fiery rune'
        ? 0x792625
        : n === 'patch'
          ? 0x7d653e
          : [0xb8834f, 0x86453a, 0x346378, 0x815e68][id % 4]);
    r.block(0, 0.002, 0, 0.996, 0.029, 0.996, c, 15);
    if (n !== 'patch') {
      for (const s of sides) {
        r.block(0, 0.031, s * 0.418, 0.876, 0.007, 0.035, copper, 16);
        r.block(s * 0.418, 0.031, 0, 0.035, 0.007, 0.876, copper, 16);
      }
      rig(g, x, y, z, Math.PI / 4).block(
        0,
        0.03,
        0,
        0.34,
        0.01,
        0.34,
        n === 'fiery rune' ? 0xea411d : white,
        n === 'fiery rune' ? 18 : 15,
      );
    }
  } else if (
    !natural(r, o, near) &&
    !drawDisplayFigure(g, o) &&
    !drawTownscape(r, o, near) &&
    !drawKnownDrop?.(g, o, near)
  ) {
    const canonical = aliases.get(n);
    if (canonical && canonical !== id && drawKnownDrop?.(g, { ...o, id: canonical }, near)) return true;
    return drawCuriosities(r, o, near);
  }
  return true;
}
