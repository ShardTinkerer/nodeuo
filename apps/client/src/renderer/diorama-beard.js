import { tint } from './diorama-craft.js';
import { cachedLocks, comb, curl, detail, ease, sheet } from './diorama-locks.js';

const { sin, cos, abs } = Math;

// The moustache follows the upper lip. The beard hangs from the jaw,
// except for the sideburns which remain fixed at the temples during speech.
function moustache(r, lod, tone, style) {
  const solo = style === 'moustache',
    pointed = style === 'vandyke';
  for (const s of [-1, 1]) {
    const whisker = (u, t, lift) => {
      const x = 0.5 + u * 32 + t * (6 + u * 6);
      const y = 1543 - 12 * u * u - (13 + u * (solo ? 8 : pointed ? 5 : 14)) * t;
      const z = 127 - 0.0098 * x * x + 9 * sin(t * 2.7) + lift + t * 5;
      return [s * x, y, z, u * 39, t * 26];
    };
    comb(r, lod, tone, whisker, {
      steps: detail(lod, 7, 5, 3),
      columns: detail(lod, 13, 7, 4),
      locks: detail(lod, 10, 5, 3),
      span: 1,
      height: 2.1,
      reach: 0.24,
      seed: s,
    });
    for (let i = 0; i < detail(lod, 6, 3, 1); i++) {
      const n = sin(i * 1.91 + s),
        b = solo ? 9 : pointed ? 14 : -6,
        h = n * 2;
      curl(
        r,
        lod,
        tint(tone, 1.04 + 0.13 * n),
        [
          [s * 2, 1540, 128, 1],
          [s * 14, 1536 + h, 137, 3],
          [s * 27, 1530 + h, 132, 3.8],
          [s * 39, 1520 + h, 124, 3],
          [s * (46 + b * 0.5), 1516 + b * 0.5 + h, 117, 1.6],
          [s * (48 + b), 1510 + b * 1.44 + h, 111 + 4 * n, 0.07],
        ],
        [0.47 * s, 0.87, 0],
        -0.44 * s,
        true,
      );
    }
  }
}

export function whiskers(r, m, style, tone, helmet) {
  const lod = m.avatarLod;
  if (m.lips || lod === 3) return grow(r, lod, style, tone, helmet, m.lips ?? 0);
  const key = ['beard', style, tone, lod, helmet].join('/');
  return cachedLocks(r, lod, key, (rig) => grow(rig, lod, style, tone, helmet, 0));
}

function grow(r, lod, style, tone, helmet, lips) {
  const pointed = style === 'vandyke',
    narrow = style === 'goatee' || pointed;
  const drop = lips * 11;
  // Classic short, long and goatee have no upper-lip piece.
  if (['moustache', 'trimmed', 'full', 'vandyke'].includes(style)) moustache(r, lod, tone, style);
  if (style === 'moustache') return;
  const long = style === 'long' || style === 'full';
  const length = long
    ? style === 'long'
      ? 113
      : 88
    : pointed
      ? 62
      : narrow
        ? 34
        : style === 'trimmed'
          ? 18
          : 28;
  const jaw = (u, t, lift) => {
    const f = u * 2 - 1,
      k = abs(f);
    const a = f * (narrow ? 0.482 : helmet ? 1.193 : 1.415);
    const w = abs(a) / 1.415;
    const wave = sin(21 * f - t * 3) + 0.49 * cos(34 * f + 3 * t);
    const start =
      1497 + 52 * w ** 1.41 + 42 * ease((w - 0.79) * 5) + 11 * ease(1 - abs(a) * 3.9) + wave * 1.6;
    const root = start - drop * (1 - w);
    const end =
      1476 +
      30 * w * w -
      length * (1 - (narrow ? 0.61 : 0.91) * k ** (narrow ? 1.54 : 2.41)) +
      (long ? 8 : 2.8) * wave -
      drop * (1 - w);
    const y = root + (end - root) * t;
    const hang = ease((1499 - y) / (length + 25));
    const bend = ease((t - 0.8) * 5);
    const fade = t < 0.18 ? ease(t / 0.18) : 1;
    const width = 78 + 12 * fade - 7 * ease((1531 - y) / 55);
    const radius = width + lift + wave * 1.77;
    const x = sin(a) * radius * (1 - (long ? 0.25 : narrow ? 0.22 : 0.13) * hang) - f * 3 * bend;
    const z =
      cos(a) * (112 + 10 * fade + lift) +
      5 +
      15 * sin(w * 3) +
      (long ? 28 : 6) * hang +
      wave * (long ? 3 : 1.28) -
      bend * (long ? 10 : 17);
    const corner = ease((k - (narrow ? 0.79 : 0.88)) / (narrow ? 0.21 : 0.12));
    // Fold the lateral edge inwards so it vanishes in the cheek even
    // on a narrow jaw. Leave the tips free below the chin.
    return [
      x * (1 - (narrow ? 0.28 : 0.15) * corner),
      y,
      z - corner * (narrow ? 33 : 15),
      u * (narrow ? 94 : 325),
      t * (length + 50),
    ];
  };
  comb(r, lod, tone, jaw, {
    steps: detail(lod, long ? 15 : 11, 7, 5),
    columns: detail(lod, 43, 23, 14),
    locks: detail(lod, narrow ? 15 : 31, narrow ? 8 : 13, narrow ? 4 : 8),
    span: 1.06,
    height: long ? 4.7 : 2.8,
    reach: long ? 0.139 : 0.123,
    seed: 3,
  });
  // Recessed under-chin volume connects the visible locks to the neck.
  sheet(r, tint(tone, 0.76), detail(lod, 7, 4, 3), detail(lod, 43, 23, 14), (u, t) => {
    const p = jaw(u, 1, 0);
    p[0] *= 1 - 0.28 * t;
    p[1] += (1495 - drop - p[1]) * t * t;
    p[2] += (36 - p[2]) * (1.5 * t - 0.5 * t * t);
    p[4] += 60 * t;
    return p;
  });
  if (lod >= 2) {
    const count = detail(lod, narrow ? 9 : 26, 9, 0);
    for (let i = 0; i < count; i++) {
      const u = (i + 0.52) / count,
        f = sin(15 * i + 0.4);
      const path = [0.16, 0.33, 0.51, 0.73, 0.92, 1 + 0.046 * f].map((t, j) => {
        const [x, y, z] = jaw(u + 0.012 * sin(t * 4 + i), t, 2.4 + f);
        return [x + f * t * 2, y, z + 1.4, [0.15, 1.6, 2.4, 1.85, 1.43, 0.04][j]];
      });
      curl(r, lod, tint(tone, 1.064 + 0.16 * f), path, [1, 0, (0.5 - u) * 2], -0.42, true);
    }
  }
}
