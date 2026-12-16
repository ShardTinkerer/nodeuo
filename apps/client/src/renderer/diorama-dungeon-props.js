import { FLAG_LIGHT_SRC } from '../shared/tiledata-flags.js';
import { rig, tint } from './diorama-craft.js';
import { turned } from './diorama-glass.js';

function sconce(g, t) {
  const west = (t.id >= 0xa05 && t.id <= 0xa09) || (t.id >= 0x9fb && t.id <= 0x9ff);
  const { block, link, taper } = rig(g, t.x, t.y, t.z, west ? Math.PI / 2 : 0);
  const iron = 0x343135;
  // Wall arts are on the tile OUTSIDE the wall. Their 15-unit height
  // is not a second storey of wall and must not obstruct the opening.
  block(0, -0.254, -0.327, 0.153, 0.44, 0.071, iron, 16);
  link([0, -0.17, -0.314], [0, 0.05, -0.083], 0.029, 0.056, iron, 16);
  link([0, -0.28, -0.109], [0, 0.399, 0], 0.042, 0.073, 0x71442b, 3);
  taper(0, 0.27, -0.019, 0.063, 0.071, 0.12, 0.12, 0.172, iron, 16, 6);
  if (!(t.flags & FLAG_LIGHT_SRC)) return;
  for (let j = 0; j < 4; j++) {
    const a = 1.57 * j;
    taper(
      0.045 * Math.cos(a),
      0.426,
      0.045 * Math.sin(a),
      0.075,
      0.075,
      0,
      0,
      0.135 + 0.063 * j,
      j === 3 ? 0xff8a30 : 0xffdd85,
      j === 0 ? 1 : 30,
      6,
      0.053 * Math.cos(a),
      0.026,
    );
  }
}

function web(g, t, n, near) {
  const hanging = t.name === 'spiderweb';
  const { link, tri } = rig(g, t.x, t.y, t.z, t.id % 2 ? Math.PI / 2 : 0);
  const r = hanging ? 0.59 : 0.278;
  const h = hanging ? 1.08 : 0.037;
  const f = (i, s) => {
    const a = (i * Math.PI) / 4;
    const k = r * s * (1 + 0.18 * Math.sin(n + 3 * a));
    return [
      k * Math.sin(a),
      h + (hanging ? k * Math.cos(a) : 0.07 * (1 - s)),
      hanging ? -0.15 - 0.14 * s : k * Math.cos(a),
    ];
  };
  const c = 0xafa994;
  if (!near) {
    // Narrow strands instead of tubular threads at the edge of a cell.
    for (let i = 0; i < 8; i++) {
      const a = f(i, 0.96),
        b = f(i + 1, 0.96);
      tri(f(i, 0), a, [a[0] + 0.021, a[1] + 0.015, a[2]], c, 36);
      tri(a, b, f(i + 1, 0.912), c, 36);
    }
    return;
  }
  for (let i = 0; i < 8; i++) {
    link(f(i, 0), f(i, 0.96), 0.005, 0.006, c, 36, 3);
    if (hanging) {
      const a = (i * Math.PI) / 4;
      const edge = [
        1.12 * Math.sin(a),
        i === 0 || i === 1 || i === 7 ? 3.34 : 0.0,
        -0.56 - 0.42 * Math.sin(a),
      ];
      link(f(i, 0.96), edge, 0.006, 0.003, c, 36, 3);
    }
    for (let j = 1; j <= 3; j++) {
      if (j === 3 && i === 3) continue;
      const start = f(i, j * 0.28),
        end = f(i + 1, j * 0.28);
      link(start, end, 0.004, 0.004, c, 36, 3);
      if (hanging && j === 2 && i % 3 === 1)
        link(start, [start[0], start[1] - 0.041, start[2]], 0.005, 0.014, 0xaccad9, 31, 5);
    }
  }
}

export function mushroom(g, o, n) {
  const { x, y, z } = o;
  const near = x * x + z * z < 88;
  const h = o.height >= 8 ? o.height / 7 : 0.382 + n * 0.12;
  const c = o.color ?? [0xad503d, 0xbc8854, 0xa56f44, 0xb84329][o.id & 3];
  if (!near) {
    g.cone(x, y, z, h * 0.163, h * 0.091, h * 0.656, 0xd8bd97, 5, 1, 0);
    g.cone(x, y + h * 0.602, z, h * 0.429, h * 0.147, h * 0.323, c, 6, 1, 0);
    return;
  }
  const stem = 0xd4bea0;
  turned(
    g,
    x,
    y,
    z,
    [
      [0, h * 0.163, stem],
      [0.23 * h, 0.125 * h, stem],
      [0.57 * h, 0.084 * h, 0xb39b7c],
      [0.633 * h, 0.405 * h, 0xb59f77],
      [0.694 * h, 0.434 * h, tint(c, 0.83)],
      [0.842 * h, 0.338 * h, c],
      [0.954 * h, 0.184 * h, tint(c, 1.11)],
      [h, 0.037 * h, tint(c, 1.17)],
    ],
    15,
    10,
    0.913,
    n * 6.28,
  );
  if (!o.serial && h < 0.63) {
    const u = 0.236 * Math.cos(6.28 * n),
      v = 0.236 * Math.sin(6.28 * n);
    for (const s of [-1, 1]) {
      const a = h * (0.5 + s * 0.093);
      g.cone(x + s * u, y, z + s * v, a * 0.152, a * 0.113, a * 0.681, stem, 5, 1, 0);
      g.cone(
        x + s * u,
        y + 0.65 * a,
        z + s * v,
        a * 0.408,
        a * 0.163,
        a * 0.306,
        tint(c, 0.9 + s * 0.148),
        7,
        1,
        0,
      );
    }
  }
}

function remains(g, t, n, near) {
  const { link, oval, block } = rig(g, t.x, t.y + 0.035, t.z, 6.28 * n);
  const c = tint(0xcfbd9b, 0.77 + 0.15 * n);
  const skull = /skull|skeleton/.test(t.name);
  if (skull) {
    oval(0, 0.14, -0.27, 0.126, 0.136, 0.164, c, 0, 6);
    block(0, 0.012, -0.149, 0.171, 0.112, 0.128, c, 0);
    if (near) for (const u of [-0.055, 0.055]) oval(u, 0.149, -0.13, 0.038, 0.036, 0.028, 0x372d29, 0, 4);
    if (t.name === 'skull') return;
  }
  if (/skeleton|rib cage/.test(t.name)) {
    link([0, 0.058, -0.121], [0, 0.056, 0.455], 0.044, 0.03, c, 0);
    for (const s of [-1, 1]) {
      for (let j = 0; j < 5; j++)
        link(
          [0, 0.07, -0.038 + j * 0.068],
          [s * (0.196 - 0.014 * j), 0.076 + 0.037 * Math.sin(j), -0.014 + j * 0.06],
          0.025,
          0.014,
          c,
          0,
          4,
        );
      if (!skull) continue;
      link([s * 0.023, 0.048, 0.347], [s * 0.159, 0.046, 0.73], 0.039, 0.031, c, 0);
      link([s * 0.16, 0.046, 0.728], [s * 0.21, 0.046, 1.08], 0.031, 0.021, c, 0);
      link([s * 0.168, 0.057, -0.038], [s * 0.361, 0.047, 0.294], 0.029, 0.018, c, 0, 4);
    }
    return;
  }
  const count = /pile/.test(t.name) ? 6 : 2;
  for (let j = 0; j < count; j++) {
    const a = 5.81 * n + j * 1.21;
    const x = 0.194 * Math.cos(a),
      z = 0.208 * Math.sin(a);
    const p = [-x, 0.031 + j * 0.021, -z],
      q = [x, 0.037 + j * 0.016, z];
    link(p, q, 0.021, 0.027, c, 0, 4);
    if (near) oval(...q, 0.052, 0.044, 0.055, c, 0, 4);
  }
}

export function dungeonProp(g, t, n) {
  const { x, y, z, name = '' } = t;
  const near = x * x + z * z < 196;
  if (/wall torch|torch holder|wall sconce/.test(name)) sconce(g, t);
  else if (/spiderweb|small web|cobweb/.test(name)) {
    web(g, t, n, near);
  } else if (/stalagmite|flowstone/.test(name)) {
    const { taper } = rig(g, x, y, z, n * 6.28);
    const col = 0x867560;
    const h = (t.height || 10) / 7;
    for (let i = 0; i < 5; i++) {
      const u = i ? 0.32 * Math.sin(2 * i) : 0,
        v = i ? 0.34 * Math.cos(2 * i) : 0;
      const r = i ? 0.177 : 0.341,
        height = i ? h * (0.36 + 0.19 * Math.cos(i + n)) : h;
      taper(
        u,
        -0.19,
        v,
        r * 1.31,
        r * 1.24,
        r * 0.54,
        r * 0.52,
        0.19 + height * 0.48,
        col,
        21,
        6,
        0.037,
        0.021,
      );
      taper(
        u + 0.037,
        height * 0.48,
        v + 0.021,
        r * 0.54,
        r * 0.52,
        0.015,
        0.013,
        height * 0.56,
        tint(col, 1.08),
        21,
        6,
        0.07,
        0.009,
      );
    }
  } else if (/skeleton|bone|rib cage|skull|spine/.test(name) && !/armor|helm|shield|throne|mask/.test(name))
    remains(g, t, n, near);
  else if (/floor cracks|^blood( smear)?$/.test(name)) {
    const { tri } = rig(g, x, y, z, n * 6.28);
    const crack = name === 'floor cracks';
    for (let j = 0; j < 5; j++) {
      const a = j * 1.256;
      const r = crack ? 0.5 : 0.23 + 0.15 * Math.cos(5 * j + n);
      tri(
        [0, 0.013, 0],
        [r * Math.cos(a), 0.013, r * Math.sin(a)],
        [r * Math.cos(a + 1.256) * (crack ? 0.19 : 1), 0.013, r * Math.sin(a + 1.256)],
        crack ? 0x3c3934 : 0x682923,
      );
    }
  } else return false;
  return true;
}
