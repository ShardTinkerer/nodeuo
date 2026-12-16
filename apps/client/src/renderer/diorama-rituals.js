import { rig, tint } from './diorama-craft.js';

const iron = 0x484248,
  stone = 0x807969,
  slate = 0x423e43,
  pale = 0xc6b898,
  brass = 0xb4854a,
  umber = 0x472d22;
const tau = Math.PI * 2,
  sides = [-1, 1];
const rites =
  /^(?:pentagram|teleporter|altar|arcanecircle(?: south| east)?|arcane circle|sigil|glowing rune|rune|alchemical symbol|spirituality|honesty|justice|valor|sacrifice|honor|honour|humility|compassion|ankh|shrine|relic|idol|obelisk|totem|stone face|grave|gravestone|headstone|tombstone|tomb|sarcophagus(?: lid)?|coffin|casket|crystal|tall crystal|crystal ball|nox crystal|broken crystals|crystal shards|crystalline blackroc|void orb|icicle(?: .*)?|web|egg case(?: web)?|cocoon|chains?|shackles?|gas trap|spike trap|floor spikes|stone trigger|fire(?: pit)?|field of (?:fire|poison|paralysis|energy)|(?:energy|poison|paralyze|fire) field|energy|death vortex|whirlpool|grave dust|bloody water|stain)$/;
const tele = [0, 2, 5, 1, 4, 7, 3, 6, 8],
  star = [1, 2, 5, 0, 4, 8, 3, 6, 7],
  altar = [0, 1, 2, 7, 8, 3, 6, 5, 4];
const colors = [0xb46943, 0x699ec2, 0xa47cbe, 0x76ad8e, 0xb19850, 0x67a8ab, 0x947d6f];
const virtues = {
  spirituality: 0xe8dfce,
  honesty: 0x507dad,
  justice: 0x60884c,
  valor: 0xb14034,
  sacrifice: 0xda8744,
  honor: 0xa071ad,
  honour: 0xa071ad,
  humility: 0x706879,
  compassion: 0xddad4e,
};
const pt = (a, r) => [Math.sin(a) * r, Math.cos(a) * r];
const patternCache = new Map();
// Compile each nine-piece design once. Clip every band against its own
// tile in the mosaic, so the glyph survives block boundaries and every
// dynamically placed piece retains the correct serial for picking.
function clip(points, axis, bound, sign) {
  const out = [];
  let p = points.at(-1);
  for (const q of points) {
    const from = sign * (p[axis] - bound) >= 0,
      to = sign * (q[axis] - bound) >= 0;
    if (from !== to) {
      const t = (bound - p[axis]) / (q[axis] - p[axis]);
      out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    }
    if (to) out.push(q);
    p = q;
  }
  return out;
}
function pattern(kind, index, low) {
  const key = kind + '#' + index + '#' + low;
  let data = patternCache.get(key);
  if (data) return data;
  data = [];
  patternCache.set(key, data);
  const u = (index % 3) - 1,
    v = Math.floor(index / 3) - 1;
  function band(a, b, w, accent = 0) {
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      f = w / Math.hypot(dx, dz);
    const p = (a, s) => [a[0] - u + dz * f * s, a[1] - v - dx * f * s];
    let poly = [p(a, 1), p(a, -1), p(b, -1), p(b, 1)];
    for (const s of sides) for (const axis of [0, 1]) poly = clip(poly, axis, -s * 0.5, s);
    const height = 0.038 + accent * 0.003;
    const local = poly.map(([x, z]) => [x, height, z]);
    for (let i = 2; i < local.length; i++) data.push([local[0], local[i - 1], local[i], accent]);
  }
  const segments = low ? 16 : 36;
  for (const radius of low ? [1.284] : [0.394, 1.121, 1.346]) {
    for (let i = 0; i < segments; i++)
      band(
        pt((i * tau) / segments, radius),
        pt(((i + 1) * tau) / segments, radius),
        radius < 1 ? 0.017 : 0.023,
        radius > 1.3 ? 1 : 0,
      );
  }
  const n = kind === 'star' ? 5 : kind === 'gate' ? 6 : 8;
  for (let i = 0; i < n; i++) {
    const a = Math.PI + (i * tau) / n;
    band(pt(a, 1.118), pt(a + (tau * (n === 5 ? 2 : n === 6 ? 2 : 3)) / n, 1.118), 0.025, 2);
  }
  if (!low)
    for (let i = 0; i < 24; i++) {
      const a = (i * tau) / 24;
      band(pt(a, 1.169), pt(a + 0.052, 1.293), 0.017, 1);
      if (i % 2 === 0) band(pt(a, 1.168), pt(a - 0.043, 1.252), 0.012, 1);
    }
  return data;
}
function fire(r, x, y, z, h, c, near) {
  const { taper } = r;
  const n = near ? 5 : 1;
  for (let i = 0; i < n; i++) {
    const u = Math.sin(i * 2.424),
      v = Math.cos(i * 2.424);
    const rad = i ? h * 0.069 : h * 0.107;
    taper(
      x + u * rad,
      y,
      z + (i ? v * rad : 0),
      rad,
      rad,
      0,
      0,
      h * (1 - 0.132 * i),
      i % 2 ? 0xffac45 : c,
      30,
      5,
      u * 0.041,
      v * 0.071,
    );
  }
}
function mosaic(r, o, near) {
  const { id, name } = o;
  let pos = -1,
    kind = 'star',
    c = 0xd35d34;
  if (id >= 0xfe6 && id <= 0xfee) pos = star.indexOf(id - 0xfe6);
  else if (id >= 0x17cf && id <= 0x180d) {
    kind = 'gate';
    pos = tele.indexOf((id - 0x17cf) % 9);
    c = colors[Math.floor((id - 0x17cf) / 9)];
  } else if (id >= 0x120e && id <= 0x1216) {
    kind = 'altar';
    pos = altar.indexOf(id - 0x120e);
    c = 0xb24937;
  } else if (id >= 0x307b && id <= 0x3083) {
    pos = 0x3083 - id;
    kind = 'arcane';
    c = 0x6bb2a0;
  }
  c = o.color ?? c;
  if (pos < 0) {
    if (name === 'altar') {
      r.block(0, 0.01, 0, 0.81, 0.596, 0.516, stone, 4);
      r.block(0, 0.606, 0, 0.917, 0.123, 0.601, slate, 4);
      r.block(0, 0.702, 0, 0.25, 0.033, 0.608, c, 15);
      if (near) for (const s of sides) fire(r, s * 0.316, 0.729, 0, 0.239, 0xf17630, near);
    } else rune(r, c, near, id, true);
    return;
  }
  const raised = kind === 'altar';
  r.block(0, 0.003, 0, 0.994, 0.031, 0.994, raised ? tint(slate, 0.847) : 0x434047, 4);
  const accent = raised ? brass : 0xddc989;
  for (const [a, b, d, f] of pattern(kind, pos, !near))
    r.tri(a, b, d, f === 1 ? accent : c, f === 1 ? 16 : 18);
  if (raised && [0, 2, 6, 8].includes(pos)) {
    const x = ((pos % 3) - 1) * 0.268,
      z = (Math.floor(pos / 3) - 1) * 0.268;
    r.taper(x, 0.032, z, 0.127, 0.123, 0.076, 0.073, 0.331, slate, 4, 6);
    r.taper(x, 0.359, z, 0.11, 0.11, 0.146, 0.146, 0.092, brass, 16, 6);
    fire(r, x, 0.448, z, 0.31, 0xec6b27, near);
  } else if (near && kind === 'gate') {
    for (let i = 0; i < 3; i++) {
      const [x, z] = pt(i * 2.39 + pos, 0.334);
      const y = 0.136 + 0.061 * ((pos * 3 + i * 7) % 7);
      r.taper(x, y, z, 0.014, 0.014, 0, 0, 0.067, c, 18, 4);
    }
  }
}
function rune(r, c, near, id, glow) {
  const { link, taper, tri } = r;
  const radius = glow ? 0.408 : 0.293;
  taper(0, 0.004, 0, radius, radius, radius, radius, 0.022, 0x393435, 4, near ? 10 : 6);
  const count = near ? 12 : 6;
  const point = (i, w = 1) => [
    Math.sin((tau * i) / count) * radius * w,
    0.042,
    Math.cos((tau * i) / count) * radius * w,
  ];
  if (near)
    for (let i = 0; i < count; i++)
      tri(point(i, 0.941), point(i + 1, 0.941), point(i + 0.5, 0.714), i % 2 ? brass : c, 16);
  const material = glow ? 18 : 16;
  link(point(0, 0.741), point(count / 2, 0.735), 0.023, 0.022, c, material, 4);
  for (const s of sides)
    link(point(s * (1 + (id % 3)), 0.646), [0, 0.043, -0.063 * s], 0.021, 0.02, c, material, 4);
}
function sanctuary(r, o, near) {
  const { link, taper, oval, block } = r;
  const c = o.color ?? 0x9d947f;
  block(0, 0.003, 0, 0.819, 0.119, 0.67, slate, 4);
  block(0, 0.122, 0, 0.668, 0.143, 0.522, c, 4);
  if (o.name === 'ankh') {
    taper(0, 0.264, 0, 0.118, 0.089, 0.073, 0.065, 0.767, c, 4, 7);
    block(0, 0.943, 0, 0.782, 0.141, 0.161, c, 4);
    const n = near ? 16 : 8;
    const p = (i) => [0.223 * Math.sin((i * tau) / n), 1.344 + 0.3 * Math.cos((i * tau) / n), 0];
    for (let i = 0; i < n; i++) link(p(i), p(i + 1), 0.061, 0.062, c, 4, near ? 6 : 4);
    if (near) {
      for (const s of sides) block(0.354 * s, 0.916, 0, 0.047, 0.198, 0.188, brass, 16);
      oval(0, 1.011, 0.092, 0.073, 0.083, 0.061, 0x77baa5, 18, 6);
      link([0, 0.31, 0.087], [0, 0.902, 0.074], 0.014, 0.011, brass, 16, 4);
    }
  } else {
    taper(0, 0.26, 0, 0.269, 0.263, 0.173, 0.166, 0.73, c, 4, 6);
    taper(0, 0.988, 0, 0.189, 0.186, 0, 0, 0.364, brass, 16, 6);
    oval(0, 0.738, 0.223, 0.057, 0.091, 0.053, 0x8bc4ae, 18, 5);
  }
}
function grave(r, o, near) {
  const { taper, block, tri } = r;
  const earth = o.name === 'grave';
  if (earth) {
    taper(0, 0, 0, 0.386, 0.524, 0.337, 0.466, 0.079, 0x614d39, 14, 7);
    if (o.id === 0xedf || o.id === 0xee0) return;
  }
  const z = earth ? -0.211 : 0;
  const c = o.color ?? stone;
  block(0, 0.062, z, 0.742, 0.106, 0.347, tint(c, 0.676), 4);
  block(0, 0.163, z, 0.546, 0.612, 0.208, c, 4);
  taper(0, 0.762, z, 0.314, 0.119, 0.108, 0.103, 0.188, c, 4, 7);
  if (!near) return;
  block(0, 0.608, z + 0.108, 0.181, 0.039, 0.018, slate, 4);
  block(0, 0.535, z + 0.109, 0.039, 0.171, 0.016, slate, 4);
  for (let i = 0; i < 3; i++)
    block(0, 0.456 - i * 0.049, z + 0.106, 0.33 - 0.048 * i, 0.01, 0.009, tint(slate, 0.75), 4);
  for (let j = 0; j < 4; j++)
    tri(
      [0.232, 0.784, z + 0.112],
      [0.103, 0.776, z + 0.112],
      [0.173 - j * 0.044, 0.547 + 0.049 * j, z + 0.11],
      0x52603c,
      10,
    );
}
// Stone tombs and their lids use different halves. Preserve the direction
// of each panel, exposing the recess when a neighbouring lid moves.
function tomb(r, o, near) {
  const { block, link } = r,
    id = o.id;
  const lid = o.name.endsWith('lid'),
    wood = /coffin|casket/.test(o.name),
    mat = wood ? 3 : 4;
  const c = o.color ?? (wood ? 0x724332 : stone),
    edge = tint(c, 0.609);
  const h = Math.max(0.184, (o.height || 2) / 7);
  const section = wood ? (id - 0x1c41) % 3 : (id - 0x1c60) % 3;
  const closed = wood || lid;
  block(0, 0, 0, 0.982, h * 0.38, 1.001, edge, mat);
  for (const s of sides) block(s * 0.431, h * 0.369, 0, 0.124, h * 0.561, 1, c, mat);
  if (!closed) block(0, h * 0.379, 0, 0.734, 0.017, 0.953, 0x2d2726, 0);
  else block(0, h * 0.857, 0, 0.927, h * 0.216, 1, tint(c, 1.158), mat);
  if (!near) return;
  for (const s of sides) {
    block(s * 0.47, h * 0.228, 0, 0.048, 0.077, 0.271, wood ? brass : edge, 16);
    block(s * 0.421, h * 0.947, 0, 0.058, 0.033, 1, wood ? umber : pale, mat);
  }
  if (closed) {
    block(0, h * 1.082, 0, 0.826, 0.029, 0.052, wood ? iron : brass, 16);
    if (section === 1) link([0, h * 1.172, -0.315], [0, h * 1.172, 0.306], 0.042, 0.042, brass, 16, 4);
  }
}
// The three resonant hues are nearly white at the centre of their UO
// ramps. Use the colour of the longer path through each mineral here.
const minerals = new Map([
  [0x48d, 0x15c9b8],
  [0x48e, 0x785adf],
  [0x489, 0xff9348],
]);

function tallCrystal(g, o, near) {
  const { x, y, z } = o;
  const hue = (o.hue ?? 0) & 0x3fff;
  const colour = minerals.get(hue) ?? o.color ?? 0x539ac8;
  const height = Math.min(2.16, (o.height || 12) / 7);
  const twist = (hue % 17) * 0.537;
  const drift = 0.054 * Math.cos(twist);
  // An irregular growth ring and a broken termination give adjacent
  // faces different sky reflections. Store axial height in material.y.
  function prism(offsetX, offsetZ, width, h, leanX, leanZ, angle, sides) {
    function at(t, u, v) {
      return [
        x + offsetX + t * leanX + u * width,
        y - 0.028 + t * (h + 0.028),
        z + offsetZ + t * leanZ + v * width,
        0,
        0,
        null,
        0,
        t,
      ];
    }
    const tip = at(1, 0.17, -0.21);
    const points = [];
    for (let i = 0; i < sides; i++) {
      const a = (i * tau) / sides + angle,
        u = Math.sin(a),
        v = Math.cos(a);
      const r = 0.93 + 0.078 * Math.sin(i * 18.31 + twist);
      const high = 0.74 + 0.086 * Math.sin(i * 2.39 + angle);
      points.push([
        at(0, 0.52 * u, 0.56 * v),
        at(0.234 + 0.113 * Math.cos(i * 1.67 + angle), r * u, r * v),
        at(high, 0.89 * r * u + 0.114 * v, 0.89 * r * v - 0.114 * u),
        at(
          0.881 + 0.039 * Math.cos(i * 1.25),
          0.61 * r * u + 0.258 * v + 0.091,
          0.61 * r * v - 0.258 * u - 0.022,
        ),
      ]);
    }
    for (let i = 0; i < sides; i++) {
      const [a, b, c, d] = points[i],
        [e, f, k, l] = points[(i + 1) % sides];
      const glint = 0.85 + 0.19 * Math.cos(angle + 13.8 * i);
      const facet = (p, q, r, s) => g.face(p, q, r, colour, s * glint, 48);
      facet(a, e, f, 0.56);
      facet(f, b, a, 0.74);
      facet(b, f, k, 0.81);
      facet(k, c, b, 1.05);
      facet(c, k, d, 1.24);
      facet(d, k, l, 0.91);
      facet(d, l, tip, 1.36);
    }
  }
  prism(0, 0, 0.235, height, drift, 0.036, twist, near ? 8 : 6);
  if (!near) return;
  prism(-0.171, 0.094, 0.141, height * 0.586, -0.219, 0.071, 0.32 + twist, 6);
  prism(0.18, 0.074, 0.157, height * 0.714, 0.165, 0.118, 0.854 + twist, 6);
  prism(-0.051, 0.2, 0.128, height * 0.369, 0.131, 0.193, 0.582 + twist, 5);
  prism(0.08, -0.166, 0.136, height * 0.474, 0.131, -0.214, twist - 0.613, 5);
  prism(-0.18, -0.055, 0.084, height * 0.271, -0.172, -0.164, twist + 0.192, 5);
}

function formations(r, o, near) {
  const { taper, oval } = r,
    n = o.name;
  const ice = n.startsWith('icicle'),
    broken = /broken|shard|blackroc|nox/.test(n);
  const c =
    o.color ??
    (ice ? 0x9fbac4 : n === 'void orb' ? 0x655187 : n === 'nox crystal' ? 0x79a856 : colors[o.id % 7]);
  if (n === 'crystal ball' || n === 'void orb') {
    taper(0, 0.01, 0, 0.151, 0.151, 0.113, 0.113, 0.103, brass, 16, 6);
    oval(0, 0.236, 0, 0.147, 0.147, 0.147, c, 31, near ? 8 : 5);
    if (near) oval(0.051, 0.303, 0.12, 0.034, 0.033, 0.021, pale, 1, 4);
    return;
  }
  const height = ice
    ? n.includes('small')
      ? 0.39
      : n.includes('med')
        ? 0.694
        : 1.209
    : broken
      ? 0.207
      : Math.min(2.484, (o.height || 10) / 7);
  const count = near ? (ice ? 5 : broken ? 6 : 3) : 1;
  for (let i = 0; i < count; i++) {
    const h = height * (i ? 0.485 + 0.219 * Math.cos(i * 13.437 + o.id) : 1);
    const x = ice ? (i - 2) * 0.201 : i ? 0.291 * Math.cos(i * 2.39) : 0,
      z = ice ? -0.346 : i ? 0.287 * Math.sin(i * 2.39) : 0;
    const w = ice ? 0.103 : broken ? 0.08 : i ? 0.127 : 0.214;
    const col = tint(c, 0.798 + 0.103 * (i % 3));
    if (ice) taper(x, -h, z, 0, 0, w, w, h, col, 31, 5, 0.032, 0, 1);
    else {
      taper(x, 0.005, z, w * 0.83, w * 0.86, w, w, h * 0.666, col, 31, 6, x * 0.337, z * 0.366);
      taper(
        x * 1.337,
        h * 0.666,
        z * 1.366,
        w,
        w,
        0,
        0,
        h * 0.335,
        tint(c, 1.116),
        31,
        6,
        x * 0.165,
        z * 0.178,
      );
    }
  }
}
function silk(r, o, near) {
  const { tri, oval, link } = r;
  const shade = 0xb0a994;
  if (o.name === 'web' || o.name === 'egg case web') {
    const point = (i, d) => [Math.cos((i * tau) / 8) * d, 0.021 + d * 0.043, Math.sin((i * tau) / 8) * d];
    for (let i = 0; i < (near ? 8 : 4); i++) {
      tri([-0.016, 0.028, 0], [0.016, 0.031, 0.013], point(i, 0.542), shade, 15);
      if (near)
        for (const d of [0.201, 0.406]) {
          tri(point(i, d), point(i + 1, d), point(i + 1, d + 0.025), shade, 15);
          tri(point(i, d), point(i, d + 0.024), point(i + 1, d + 0.025), shade, 15);
        }
    }
    if (o.name === 'web') return;
  }
  const h = o.name === 'cocoon' ? 0.924 : 0.341;
  oval(0, h * 0.526, 0, 0.228, h * 0.512, 0.236, 0x948e83, 15, near ? 7 : 5);
  if (near)
    for (let i = 0; i < 8; i++) {
      const y = h * (0.16 + 0.094 * i);
      const p = Math.sin((y / h) * 3.14) * 0.216;
      link([-p, y, 0.107], [p, y + 0.079, 0.146], 0.032, 0.024, shade, 15, 4);
    }
}
function effects(r, o, near) {
  const { tri, taper, oval } = r;
  const n = o.name;
  if (/fire/.test(n)) {
    const pit = n === 'fire pit';
    if (pit) taper(0, 0, 0, 0.431, 0.431, 0.38, 0.38, 0.149, slate, 4, 8);
    const field = n.includes('field');
    const count = field && near ? 3 : 1;
    for (let i = 0; i < count; i++)
      fire(
        r,
        count === 1 ? 0 : (i - 1) * 0.321,
        pit ? 0.139 : 0,
        0,
        field ? 1.292 : 0.677,
        o.color ?? 0xf66b2b,
        near,
      );
    return;
  }
  const c = o.color ?? (n.includes('poison') ? 0x71a958 : n.includes('paral') ? 0xc68a44 : 0x7774b1);
  const vortex = /vortex|whirl/.test(n);
  const count = near ? 11 : 5;
  for (let i = 0; i < count; i++) {
    const a = i * 2.394;
    const p = [Math.sin(a) * 0.333, 0.032, Math.cos(a) * 0.289];
    const q = [
      Math.sin(a + 0.717) * 0.414,
      vortex ? 0.169 : 0.646 + 0.598 * Math.sin(i * 7.134) ** 2,
      Math.cos(a + 0.717) * 0.368,
    ];
    tri(p, [p[0] - 0.071, p[1], p[2] + 0.03], q, c, 18);
    if (near) oval(...q, 0.019, 0.042, 0.016, tint(c, 1.2), 18, 4);
  }
}
function undercroft(r, o, near) {
  const { block, tri, taper, link } = r,
    n = o.name;
  if (/chain|shackle/.test(n)) {
    const h = Math.min(2.489, (o.height || 12) / 7);
    link([0, 0, 0], [0, h, 0], 0.021, 0.021, iron, 16, 4);
    if (near)
      for (let j = 0; j < 9; j++) {
        const y = (h * j) / 9;
        for (const s of sides) link([0, y, 0], [s * 0.05, y + h / 18, 0], 0.012, 0.013, stone, 16, 3);
        for (const s of sides) link([s * 0.05, y + h / 18, 0], [0, y + h / 9, 0], 0.012, 0.013, stone, 16, 3);
      }
  } else if (/trap|spike|trigger/.test(n)) {
    block(0, 0.002, 0, 0.903, 0.043, 0.903, iron, 16);
    if (n === 'stone trigger') block(0, 0.042, 0, 0.686, 0.043, 0.682, stone, 4);
    else
      for (let j = 0; j < (near ? 9 : 4); j++) {
        const x = ((j % 3) - 1) * 0.271,
          z = (Math.floor(j / 3) - 1) * 0.268;
        taper(x, 0.044, z, 0.067, 0.067, 0, 0, n === 'gas trap' ? 0.018 : 0.104, near ? stone : iron, 16, 4);
      }
  } else if (n === 'stone face') {
    block(0, 0.073, -0.364, 0.663, 0.605, 0.183, stone, 4);
    for (const s of sides) {
      tri([s * 0.043, 0.364, -0.211], [s * 0.23, 0.469, -0.195], [s * 0.098, 0.307, -0.206], slate, 4);
      link([s * 0.097, 0.231, -0.22], [s * 0.035, 0.421, -0.297], 0.061, 0.132, stone, 4);
    }
  } else {
    const c = n === 'bloody water' ? 0x762727 : n === 'grave dust' ? pale : umber;
    taper(0, 0.009, 0, 0.33, 0.287, 0.241, 0.179, 0.017, c, 0, 6);
  }
}
export function drawRitual(g, o, near) {
  const { x, y, z, id, name = '' } = o;
  if (id === 0x2fe6) {
    tallCrystal(g, o, near);
    return true;
  }
  if (!rites.test(name)) return false;
  const west =
    id === 2 ||
    id === 3 ||
    id === 0xee0 ||
    id === 0xee2 ||
    id === 0xee8 ||
    name.endsWith('east') ||
    (id >= 0x1c22 && id <= 0x1c4e) ||
    (id >= 0x1c60 && id <= 0x1c87);
  const r = rig(g, x, y, z, west ? Math.PI / 2 : 0);
  if (/pentagram|teleporter|altar|arcanecircle|arcane circle/.test(name)) mosaic(r, o, near);
  else if (/ankh|shrine|relic|idol|obelisk|totem/.test(name)) sanctuary(r, o, near);
  else if (/^(?:grave|gravestone|headstone|tombstone|tomb)$/.test(name)) grave(r, o, near);
  else if (/coffin|sarcophagus|casket/.test(name)) tomb(r, o, near);
  else if (/crystal|icicle|orb/.test(name)) formations(r, o, near);
  else if (/web|egg case|cocoon/.test(name)) silk(r, o, near);
  else if (/energy|fire|field|vortex|whirlpool/.test(name)) effects(r, o, near);
  else if (virtues[name] || /rune|sigil|alchemical/.test(name))
    rune(r, o.color ?? virtues[name] ?? 0x63bda9, near, id, name !== 'rune');
  else undercroft(r, o, near);
  return true;
}
