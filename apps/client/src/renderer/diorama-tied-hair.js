import { tint } from './diorama-craft.js';
import { detail, curl } from './diorama-locks.js';
const { sin, cos, PI } = Math;

function bun(r, lod, tone, x, y, z, size) {
  r.oval(x, y, z, size, size * 0.89, size * 0.93, tint(tone, 0.81), 41, detail(lod, 18, 11, 7));
  const strands = detail(lod, 13, 7, 4);
  for (let i = 0; i < strands; i++) {
    const path = [];
    const phase = (i * 2 * PI) / strands;
    for (let j = 0; j <= 9; j++) {
      const a = phase + j * 0.29,
        v = (j * PI) / 9;
      const radius = size * (1 + 0.11 * sin(phase * 3)) * sin(v);
      path.push([
        [x + radius * sin(a), y + size * cos(v) * 0.92, z + radius * cos(a)],
        size * (lod === 1 ? 0.71 : lod === 2 ? 0.43 : 0.27) * sin(v),
        size * 0.16 * sin(v),
      ]);
    }
    r.sweep(
      path,
      [cos(phase), 0, -sin(phase)],
      tint(tone, 1 + 0.156 * sin(phase * 7)),
      41,
      detail(lod, 6, 5, 4),
    );
  }
}

function tail(r, lod, tone, pose, side, braided, guide) {
  const sway = pose.lockSway ?? 0,
    count = braided ? 3 : detail(lod, 13, 7, 4);
  const x = side * 0.084,
    y = side ? 1.627 : 1.667,
    z = side ? -0.057 : -0.128;
  // Gather the nape into the tie, including at the narrowest head shape.
  r.oval(
    x * 0.81,
    y + 0.01,
    z + 0.025,
    side ? 0.045 : 0.06,
    0.048,
    0.052,
    tint(tone, 0.88),
    41,
    detail(lod, 13, 9, 6),
  );
  for (let i = 0; i < count; i++) {
    const phase = (i * 2 * PI) / count;
    const steps = detail(lod, 26, 15, 9);
    const path = [];
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      const a = phase + t * (braided ? 15 : 3.74);
      const k = 1 - t ** 4;
      const radius = side ? 0.015 : 0.023;
      const length = (side ? 0.322 : 0.39) + 0.018 * sin(phase * 4.7);
      const center = [
        x +
          t * t * (sway + 0.052 * (pose.step ?? 0)) +
          side * 0.075 * t +
          radius * (0.83 + 0.18 * k) * sin(a),
        y - length * t,
        z -
          (side ? 0.086 : 0.123) * t -
          0.045 * sin(t * PI) +
          radius * (braided ? cos(2 * a) * 0.53 : cos(a)),
      ];
      const width = radius * (braided ? 1.01 : 0.88 + 0.28 * cos(phase)) * k;
      if (guide && center[1] < 1.6) {
        for (let axis = 0; axis < 3; axis++) center[axis] *= 1000;
        guide(center, -1, width * 1000);
        for (let axis = 0; axis < 3; axis++) center[axis] *= 0.001;
      }
      path.push([center, width, width * 0.78]);
    }
    r.sweep(path, [1, 0, 0], tint(tone, 0.982 + 0.14 * sin(i * 7)), 41, detail(lod, 8, 6, 4));
  }
  const w = side ? 0.034 : 0.046;
  r.link(
    [x, y - 0.017, z - 0.011],
    [x, y - 0.037, z - 0.024],
    w,
    w * 0.91,
    0xbd964c,
    16,
    detail(lod, 15, 10, 7),
  );
}

export function dressHair(r, lod, style, tone, pose, part, guide) {
  if (style === 'buns') {
    for (const s of [-1, 1]) bun(r, lod, tone, s * 0.081, 1.676, -0.068, 0.048);
  } else if (['topknot', 'bun', 'knot'].includes(style)) {
    const high = style === 'topknot',
      low = style === 'bun';
    const y = high ? 1.758 : low ? 1.617 : 1.693,
      z = high ? -0.04 : low ? -0.133 : -0.117;
    bun(r, lod, tone, 0, y, z, high ? 0.049 : 0.058);
    r.link([-0.073, y - 0.025, z], [0.078, y + 0.027, z - 0.019], 0.003, 0.004, 0xc39046, 16, 7);
  } else if (style === 'pigtails') {
    for (const s of [-1, 1]) tail(r, lod, tone, pose, s, true, guide);
  } else if (style === 'pony' || style === 'braid') {
    tail(r, lod, tone, pose, 0, style === 'braid', guide);
  } else if (style === 'feather') {
    for (const s of [-1, 1]) {
      const n = detail(lod, 14, 8, 4);
      for (let j = 0; j < n; j++) {
        const f = j / n,
          a = sin(3.43 * j);
        curl(
          r,
          lod,
          tint(tone, 1 + 0.126 * a),
          [
            [s * 18, 1715 - 27 * f, 79, 1],
            [s * 59, 1711 - 37 * f, 102 - 25 * f, 9],
            [s * (85 + 8 * f), 1683 - 43 * f, 77 - 22 * f, 13],
            [s * (102 + 6 * f), 1669 - 52 * f, 22 - 25 * f, 10],
            [s * (102 + 5 * f), 1677 - 51 * f, -39 - 24 * f, 6],
            [s * (108 + 4 * a), 1698 - 54 * f, -76 + 12 * a, 0.05],
          ],
          [0.4 * s, 1, 0],
          0.37 * s,
        );
      }
    }
  } else if (style === 'flower') {
    for (let i = 0; i < 6; i++)
      r.oval(
        part * (0.088 + 0.013 * sin((i * PI) / 3)),
        1.664 + 0.012 * cos((i * PI) / 3),
        0.084,
        0.008,
        0.009,
        0.007,
        0xeccab0,
        15,
        7,
      );
    r.oval(0.09 * part, 1.664, 0.091, 0.007, 0.007, 0.006, 0xe9a932, 16, 7);
  } else if (style === 'mohawk' || style === 'spiked') {
    const narrow = style === 'mohawk',
      count = detail(lod, 53, 28, 16);
    for (let i = 0; i < count; i++) {
      const a = (narrow ? 0.41 : 0.62) + ((i + 0.5) * (narrow ? 2.59 : 2.16)) / count;
      const h = (narrow ? 184 : 161) + sin(i * 4.3) * 13;
      const x = sin(i * 1.93) * (narrow ? 9 : 67);
      const path = [98, 126, narrow ? 159 : 142, h].map((radius, j) => [
        x * (1 + j * 0.21) + part * j * 3,
        1611 + sin(a) * (radius - x * x * 0.005),
        cos(a) * radius - j * (narrow ? 11 : 17),
        [8, 17, 11, 0.05][j],
      ]);
      curl(r, lod, tint(tone, 1 + 0.19 * sin(i * 7.7)), path, [0.83, 0.43 * cos(a), -0.43 * sin(a)], 0.61);
    }
  }
}
