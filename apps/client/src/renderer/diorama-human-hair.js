import { tint } from './diorama-craft.js';
import { cachedLocks, comb, curl, detail, ease, sheet, unit } from './diorama-locks.js';
import { dressHair } from './diorama-tied-hair.js';
export { whiskers } from './diorama-beard.js';

const { sin, cos, PI } = Math;

// Two fields grow out of a slightly off-centre part. Interpolate on an
// ellipsoid so that even the underside of the swept fringe meets the brow.
function crown(r, lod, tone, style, part, tied, elf, caps) {
  const bald = style === 'receding',
    crop = style === 'short',
    curly = style === 'afro';
  const fringe = style === 'pageboy';
  const wave = curly ? 20 : tied ? 2 : crop ? 6 : 9;
  const divide = part * (tied ? 2 : fringe ? 6 : crop ? 29 : 17);
  for (const side of [-1, 1]) {
    const scalp = (u, t, lift) => {
      const arc = u * PI;
      const a = arc + divide * 0.009 * side * cos(arc) + 0.14 * sin(arc * 2) * sin(t * PI);
      const fullness = ease(4 * Math.sin(arc));
      const front = cos(a),
        temple = sin(a);
      const hairline =
        1621 +
        46 * front -
        38 * ease(-front * 2.7) +
        6 * Math.sin(arc * 4 + 0.56 * side) * fullness +
        1.9 * sin(arc * 13 + 1.6 * side) * fullness -
        35 * Math.exp(-(((a - 1.23) * 6.8) ** 2)) +
        (elf ? 18 * ease(1 - 5 * Math.abs(a - 1.56)) : 0) +
        (bald ? 40 * ease(front * 1.7) : fringe ? -25 * ease(front * 2) : 0);
      const ey = (hairline - 1614) / 134;
      const length = Math.sqrt(Math.max(0, 1 - ey * ey));
      const rootZ = cos(arc) * (arc < 1.57 ? (bald ? 0.643 : 0.82) : 0.64);
      const rootX = (divide + 3 * sin(arc * 4) * sin(arc)) / 108;
      const rootY = Math.sqrt(1 - rootZ * rootZ - rootX * rootX);
      const swing = sin(t * PI);
      const x = rootX * (1 - t) + side * temple * length * t + side * swing * 0.035 * fullness;
      const y = rootY * (1 - t) + ey * t;
      const z = rootZ * (1 - t) + front * length * t + (tied ? -0.06 : 0.14) * swing * sin(arc);
      const len = Math.hypot(x, y, z);
      const ridge = sin(arc * 12 + t * 4 + side) + 0.46 * sin(arc * 24 - t * 3);
      const roll = curly ? 18 + 5 * cos(30 * arc) * sin(24 * t) : 0;
      const bunch = wave * (0.31 + 0.15 * ridge + 0.62 * swing) + roll;
      const parting = 3 * (1 - ease(t * 7));
      const tuck = 10 * ease((t - 0.85) * 6);
      const size = lift * fullness + bunch * fullness - tuck - parting;
      return [
        ((106 + size) * x) / len,
        1614 + ((134 + size) * y) / len,
        -5 + ((front > 0 ? 142 + size : 134 + size) * z) / len,
        u * 362,
        240 * t,
      ];
    };
    caps[side] = scalp;
    comb(r, lod, tone, scalp, {
      steps: detail(lod, 12, 7, 5),
      columns: detail(lod, 36, 19, 10),
      locks: detail(lod, 25, 11, 6),
      span: 0.91,
      height: curly ? 12 : tied ? 2.3 : 4.7,
      reach: tied ? 0.012 : 0.071,
      seed: side,
    });
  }
}

function forelocks(r, lod, tone, style, part, feminine) {
  const short = style === 'short' || style === 'mullet',
    bangs = style === 'pageboy';
  if (bangs) {
    comb(
      r,
      lod,
      tone,
      (u, t, h) => {
        const s = 2 * u - 1;
        const x = s * (54 + 26 * t) + 6 * sin(t * 4 + s);
        const y = 1721 - (81 + 4 * sin(11 * s) + 6 * cos(4 * s)) * t;
        const z = 53 + 82 * sin(t * 1.68) - 28 * s * s + 3 * sin(s * 12 + 4 * t) - 9 * t ** 6;
        return [x, y, z + h, u * 160, 140 * t];
      },
      {
        steps: detail(lod, 10, 6, 4),
        columns: detail(lod, 21, 11, 7),
        locks: detail(lod, 14, 8, 4),
        span: 1,
        height: 3,
        reach: 0.08,
      },
    );
    return;
  }
  for (const s of [-1, 1]) {
    const count = s === part ? 0 : detail(lod, 6, 3, 2);
    for (let i = 0; i < count; i++) {
      const u = i / count,
        f = Math.sin(5.3 * i + s);
      const h = 7 * f + 8 * u;
      const start = part * (short ? 28 : 17);
      const d = short ? 10 : feminine ? 28 : 19;
      const w = (lod === 1 ? 13 : 8) * (1 + 0.34 * f);
      curl(
        r,
        lod,
        tint(tone, 0.92 + 0.136 * cos(i * 2.09 + s)),
        [
          [start, 1695, 83, 2],
          [start + s * (20 + 26 * u), 1708 + h, 94 - 22 * u, w],
          [s * (31 + 21 * u), 1697 + h, 121 - 25 * u, w * 1.25],
          [s * (61 + 12 * u), 1669 + h - d * 0.43, 111 - 17 * u, w],
          [s * (78 + 10 * u), 1651 - d + h, 90 - 22 * u + 3 * f, w * 0.63],
          [s * (84 + 10 * u + f * 3), 1630 - d * 1.46 + h, 66 - 27 * u + 8 * f, 0.04],
        ],
        [0.35 * s, 0.85, -0.35],
        -0.34 * s,
      );
    }
    if (lod >= 2 && s === part && !short) {
      for (let j = 0; j < (lod === 3 ? 6 : 3); j++) {
        const d = sin(j * 3.68) * 3.4;
        curl(
          r,
          lod,
          tint(tone, 0.92 + 0.058 * j),
          [
            [s * 19, 1690, 97, 0.3],
            [s * 31, 1695 + d, 115, 2.2],
            [s * 50, 1679 + d, 117 + d, 3.8],
            [s * 69, 1659 + d, 101 + d, 2.6],
            [s * 81, 1637 + 2 * d, 84 + d, 1.66],
            [s * 85, 1609 + 2 * d, 72 + d, 0.05],
          ],
          [s * 0.67, 0.72, -0.16],
          -0.37 * s,
          true,
        );
      }
    }
    if (lod >= 2 && s !== part) {
      for (let i = 0; i < (lod === 3 ? 4 : 1); i++) {
        const f = 3 * i;
        curl(
          r,
          lod,
          tint(tone, 1.023 + 0.117 * cos(i * 1.77)),
          [
            [part * 18, 1684, 95, 1],
            [s * 7, 1688 + f, 127 - f, 4],
            [s * (31 + f), 1669 + f, 132 - f * 0.62, 3.8],
            [s * (50 + f), 1652 + f, 124 - f, 2.1],
            [s * (57 + f), 1635 + f * 1.6, 112 - f, 0.08],
          ],
          [s * 0.67, 0.72, -0.16],
          -0.37 * s,
          true,
        );
      }
    }
  }
}

// In the head's frame the shoulder moves on a turn. Fade out rotation at
// the ends of the locks and lay them over the curved collar in body space.
// The nape is free. Only points at shoulder height move toward the cloth.
function shoulderGuide(m, { yaw = 0, nod = 0 }) {
  const c = cos(yaw),
    s = sin(yaw);
  const cape = m.gear?.[20];
  const bib = /apron/i.test(m.gear?.[17]?.name) ? 213 : cape ? 192 : 165;
  const shift = nod * 1000;
  const down = Math.abs(shift) * 0.39;
  return (p, drape = -1, radius = 0, field = false) => {
    const y = p[1] - down;
    if (y >= 1552) return p;
    const load = ease((1552 - y) / 149);
    const settle = 0.87 * load;
    let x = p[0] + (1 - settle) * ((c - 1) * p[0] + s * p[2]);
    let z = p[2] + (1 - settle) * ((c - 1) * p[2] - s * p[0] + shift);
    const side = unit(Math.abs(x) / 212);
    const drop = ease((1420 - y) / 148);
    const chest = 134 + (bib - 134) * drop;
    const back = cape ? 237 - 69 * side * side + drop * (m.mounted ? 111 : 17) : 175 - 42 * side * side;
    // Keep an unbroken fall over the upper arm. Altering the length of
    // a moving strand there produces serrated edges at field detail.
    const fold = drape > 0 ? chest : -(back + radius);
    const weight = cape || radius ? 0.89 : 0.46;
    z += load * (fold - z) * drape * drape * weight;
    // Let a swinging lock slide around the flared rim of the gorget.
    // Use a conservative ellipse so the tips clear it even during a nod.
    const flare = unit((1420 - y) / 56);
    const rim = 107 + flare * 61;
    // Keep the chord between neighbouring field samples outside the rim,
    // even where the sheet turns from the front to the back of the arm.
    if (field) x += (Math.sign(p[0]) * 188 - x) * load * (1 - drape * drape) * 0.88;
    const depth = 102 + flare * 44;
    const radius2 = (x * x) / (rim * rim) + (z * z) / (depth * depth);
    if (y < 1465 && radius2 < 1 && radius2 > 0) {
      const push = 1 / Math.sqrt(radius2);
      x *= push;
      z *= push;
    }
    p[0] = c * x - s * (z - shift);
    p[2] = s * x + c * (z - shift);
    return p;
  };
}

// The nape stays attached during a head turn. The two front sections
// pass over the collarbone while the rear curtain trails behind the cloak.
function lengths(r, lod, tone, style, pose, cap, elf, tied, caps, guide) {
  const long = style === 'long' || style === 'flower',
    medium = style === 'medium' || style === 'feather',
    bob = style === 'pageboy',
    mullet = style === 'mullet',
    curly = style === 'afro';
  const length = long ? 252 : style === 'feather' ? 80 : medium ? 142 : bob ? 75 : mullet ? 182 : 0;
  const sway = unit(((pose.lockSway ?? 0) + 0.063) / 0.126) * 126 - 63;
  const drag = (pose.drag ?? 0) * 65;
  const flow = length / 252;
  const field = lod === 2 && long;
  for (const s of [-1, 1]) {
    const curtain = (u, t, lift = 0) => {
      const behindEar = elf && length > 0;
      const start = behindEar ? 1.86 : tied ? 1.52 : 1.04;
      const a = start + u * (3.17 - start);
      const wave = sin(13 * u + 4 * t + s) + 0.5 * sin(26 * u - t * 5);
      const spread = mullet ? ease((u - 0.1) * 3) : 1;
      const ear = !behindEar && (elf || tied || (!long && !bob && !medium && !curly));
      const cover = ear ? ease((u - 0.34) * 6) + ease((0.08 - u) * 18) : 1;
      const fall = length * spread * cover;
      const end =
        1559 -
        31 * u -
        fall +
        (long ? 17 * wave : 7 * wave) +
        (1 - cover) * (elf ? 65 : 50) +
        (curly ? 4 : 0) +
        (tied ? 18 : 0);
      const root = cap ? 1625 : 1681;
      const fringe = field ? (14 * sin(47 * u + s) + 7 * cos(73 * u - 1.6 * s)) * t ** 4 : 0;
      const y = root + (end - root) * t + fringe;
      const rootBlend = ease((root - y) / (cap ? 50 : 69));
      const free = ease((1570 - y) / 240);
      const side = 1 - ease((u - 0.094) * 3.2);
      const back = ease((u - 0.22) * 3.3);
      const reach = behindEar ? -68 : side * 115 - back * 78;
      const curl = curly ? 22 + 7 * cos(28 * u) * sin(t * 20) : 0;
      const ridge = field ? 3 * sin(47 * u + t * 4) + wave * (3 + free * 4) : wave * (3 + free * 5);
      const ripple = lift + ridge + curl + rootBlend * (long ? 7 : 2);
      const radius = 1 - 0.23 * (1 - rootBlend) - (tied ? 0.21 * t : 0) - (!length ? 0.095 : 0);
      const tips = (bob ? -0.16 : long ? 0.12 : -0.176) * ease((t - 0.8) * 5);
      const earLift = field ? 6 * rootBlend * (1 - free) : 0;
      const x = (100 * radius + ripple + free * 35 + tips * 76 + earLift) * sin(a);
      const z = (133 * radius + ripple + tips * 80) * cos(a) - 8;
      const p = [
        s * x + free * sway * flow,
        y,
        z + free * (reach - drag) - 10 * sin(t * PI),
        u * 242,
        t * (root - end),
      ];
      // Brush the first few rows up onto the same scalp instead of
      // letting the crown end in a horizontal ledge above the ear.
      if (!cap && t < 0.5 && cover > 0.1) {
        const f = 1 - ease(t / 0.5);
        const q = caps[s](unit(a / PI), 0.26 + 0.86 * t, lift + 4 * ease(t * 6) - 2);
        for (let i = 0; i < 3; i++) p[i] += f * cover * (q[i] - p[i]);
      }
      return long || medium || mullet ? guide(p, behindEar ? -1 : side - back, 0, field) : p;
    };
    // At hero resolution use the ribbon budget for a single corrugated
    // sheet. Intersecting ribbons flashed dark triangles beside the eye.
    if (field) sheet(r, tint(tone, 0.95), 11, 26, curtain);
    else
      comb(r, lod, tone, curtain, {
        steps: detail(lod, long ? 14 : 10, long ? 8 : 6, 5),
        columns: detail(lod, 28, 16, 9),
        locks: detail(lod, long ? 21 : 15, long ? 10 : 8, 5),
        span: 1.14,
        height: curly ? 8 : long ? 5 : 3.3,
        reach: tied ? 0.03 : long ? 0.151 : 0.11,
        seed: s * 6,
      });
    if (!tied && !cap && !bob && !curly) {
      for (let i = 0; i < detail(lod, 6, 3, 1); i++) {
        const f = sin(i * 1.83 + s);
        const w = i === 0 ? 8 : 3.3;
        curl(
          r,
          lod,
          tint(tone, 0.99 + 0.17 * f),
          [
            [s * 65, style === 'receding' ? 1705 : 1671, style === 'receding' ? 44 : 81, 1],
            [s * (79 + 5 * f), 1644, 78 - 6 * f, w],
            [s * (86 + 4 * f), 1613, 62 - 6 * f, w * 0.88],
            [s * (88 + 3 * f), 1592, 49 - 6 * f, w * 0.58],
            [s * (87 + 5 * f), 1575 + 14 * f, 41 - 6 * f, 0.04],
          ],
          [0.47 * s, 0.2, -0.91],
          0.32 * s,
          true,
        );
      }
    }
    if (!tied && (long || medium)) {
      // Split at the clavicle. Gradually roll the flat of the lock forward
      // around the shoulder, then taper both edges into loose ends.
      const sweep = (u, t, lift) => {
        const q = 2 * u - 1;
        const bend = ease((t - 0.3) * 2.12);
        const free = ease((t - 0.1) * 1.31);
        const wave = sin(9 * t + q * 0.69 + s * 0.48);
        const width = (medium ? 9 : 18 + 5 * bend) * (1 - 0.68 * ease((t - 0.73) * 3.56));
        const roll = 0.97 - 0.74 * bend + 0.22 * wave;
        const x = 74 + 22 * ease(t * 6) + 14 * bend + 7 * wave + q * width * cos(roll) + lift * sin(roll);
        const y =
          (cap ? 1628 : 1660) -
          t * ((cap ? 303 : 335) + 12 * sin(q * 5 + s) - 12 * q * q - (medium ? 144 : 0));
        const z =
          62 +
          (medium ? 32 : 89) * bend +
          13 * sin(6.7 * t) -
          q * width * sin(roll) +
          (lift - 4 * q * q) * cos(roll);
        const p = [s * x + free * sway * flow, y, z - free * drag * flow, u * 34, t * 350];
        return medium ? p : guide(p, 1);
      };
      comb(r, lod, tone, sweep, {
        steps: detail(lod, 19, 13, 7),
        columns: detail(lod, 11, 6, 3),
        locks: detail(lod, 9, 5, 2),
        span: 1,
        height: 3.2,
        reach: 0.158,
        seed: s * 4,
      });
    }
  }
}

export function hairstyle(r, m, style, color, pose, feminine, covered = false, fit = {}) {
  const lod = m.avatarLod,
    part = m.serial & 1 ? 1 : -1;
  const tied = ['pony', 'pigtails', 'braid', 'topknot', 'buns', 'bun', 'knot'].includes(style);
  const elf = m.body === 605 || m.body === 606;
  const crest = style === 'mohawk';
  const guide = shoulderGuide(m, fit);
  let caps;
  if (!covered) {
    if (!crest) {
      const key = [style, color, part, lod, elf, feminine].join('/');
      caps = cachedLocks(r, lod, key, (rig) => {
        const roots = {};
        crown(rig, lod, color, style, part, tied, elf, roots);
        if (!tied && !['receding', 'spiked', 'afro'].includes(style))
          forelocks(rig, lod, color, style, part, feminine);
        return roots;
      });
    }
    dressHair(r, lod, style, color, pose, part, guide);
  }
  if (!crest && (!tied || covered)) lengths(r, lod, color, style, pose, covered, elf, tied, caps, guide);
}
