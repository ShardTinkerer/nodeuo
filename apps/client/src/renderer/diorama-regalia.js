// Silhouette presets for inventory art. A single local mesh is reused on the
// ground and in both character cameras. Labels are from optional TileData.
import { tint } from './diorama-craft.js';

const gold = 0xb88c46,
  light = 0xf5dfaa,
  dark = 0x49332b;
export function relicStyle(k, n) {
  switch (k) {
    case 'shield':
      if (/buckler|small/.test(n)) return 'small';
      if (/large/.test(n)) return 'large';
      if (/wood/.test(n)) return 'wood';
      if (/chaos|vice|pirate/.test(n)) return 'chaos';
      if (/order|virtue|hildebrandt/.test(n)) return 'order';
      break;
    case 'kite':
      return n.match(/fire|water|earth|air/)?.[0];
    case 'relic':
      if (/tessen/.test(n)) return 'fan';
      if (/boomerang|cyclone|crescent/.test(n)) return 'crescent';
      if (/glass|crystal|magic/.test(n)) return 'crystal';
      if (/katana|scimitar|talwar|cutlass|no-dachi|kama/.test(n)) return 'curved';
      if (/knife|dagger|short|wakizashi/.test(n)) return 'short';
      if (/blood|daemon|soul|dread|bone/.test(n)) return 'flame';
      break;
    case 'hammer':
      if (/mace|maul/.test(n)) return 'orb';
      if (/club/.test(n)) return 'knotted';
      break;
    case 'axe':
      if (/double|dual/.test(n)) return 'twin';
      if (/scythe|bardich/.test(n)) return 'moon';
      break;
    case 'pike':
      if (/fork|dual/.test(n)) return 'trident';
      break;
  }
}
const enamel = {
  fire: 0xcb5127,
  water: 0x287ca4,
  earth: 0x608446,
  air: 0xa7d9de,
  chaos: 0x8e2436,
  order: 0xc2d7ea,
};
function crest({ tri, quad }, k, cut, size) {
  // Dark leather inset with a brass border, deliberately visible from behind.
  for (const s of [-1, 1]) {
    const x = s * size * 0.151;
    const inset = k === 'shield' ? 0.009 : 0.004;
    const band = (y, w, h, col, mat) =>
      quad([x - w, y, -h], [x + w, y, -h], [x + w, y, h], [x - w, y, h], col, mat);
    band(inset, 0.021, 0.124 * size, gold, 16);
    band(inset - 0.001, 0.015, 0.11 * size, dark, 3);
  }
  const paint = enamel[cut] ?? light;
  const n = k === 'kite' ? 4 : cut === 'chaos' ? 7 : cut === 'order' ? 8 : 4;
  const at = (i, t, h) => [
    Math.sin((i * Math.PI * 2) / n) * 0.209 * t * size,
    h,
    Math.cos((i * Math.PI * 2) / n) * 0.214 * t * size,
  ];
  const base = k === 'kite' ? 0.098 : 0.115;
  for (let i = 0; i < n; i++) {
    const tip = at(i, k === 'kite' && i === 0 ? 1.19 : 0.978, base - 0.024);
    const a = at(i - 0.31, 0.356, base),
      b = at(i + 0.31, 0.356, base);
    const spine = at(i + 0.03, 0.144, base + 0.006);
    tri(tip, a, spine, paint, 16);
    tri(tip, spine, b, tint(paint, 0.71), 16);
  }
}
export function regalia(r, k, cut, c, size, dyed = false) {
  if (k === 'shield' || k === 'kite') {
    crest(r, k, cut, size);
    return true;
  }
  if (!cut) return false;
  const { tri, link, oval, quad } = r;
  if (cut === 'fan' || cut === 'crescent') {
    const n = cut === 'fan' ? 12 : 8;
    const at = (i, d) => {
      const t = (i / n - 0.5) * (n === 12 ? 1.86 : 3.37);
      return [
        Math.sin(t) * d,
        0.083 + Math.cos(i * Math.PI) * 0.011,
        Math.cos(t) * d - (n === 12 ? 0.197 : 0.238),
      ];
    };
    for (let i = 0; i < n; i++) {
      const left = at(i, 0.4),
        right = at(i + 1, 0.4);
      quad(
        at(i, n === 12 ? 0.038 : 0.28),
        left,
        right,
        at(i + 1, n === 12 ? 0.038 : 0.28),
        i % 2 ? c : tint(c, 0.73),
        16,
      );
      link(left, right, 0.012, 0.012, gold, 16, 3);
    }
    return true;
  }
  link([0, 0.058, -0.35], [0, 0.058, 0.238], 0.03, 0.026, dark, 3, 6);
  link([0, 0.058, -0.36], [0, 0.058, -0.319], 0.042, 0.039, gold, 16, 6);
  if (k === 'hammer') {
    const orb = cut === 'orb';
    oval(
      0,
      0.146,
      0.204,
      orb ? 0.132 : 0.096,
      0.126,
      orb ? 0.126 : 0.163,
      orb || dyed ? c : 0x774020,
      orb ? 16 : 3,
      8,
    );
    link([0, 0.146, 0.165], [0, 0.146, 0.21], 0.14, 0.14, gold, 16, 8);
    return true;
  }
  if (cut === 'trident') {
    for (const s of [-1, 0, 1]) {
      const u = [s * 0.121, 0.064, 0.238];
      link([0, 0.064, 0.121], u, 0.024, 0.021, gold, 16, 5);
      link(u, [s * 0.139, 0.064, s ? 0.374 : 0.438], 0.037, 0.002, c, 16, 5);
    }
    return true;
  }
  if (k === 'axe') {
    for (const s of cut === 'twin' ? [-1, 1] : [-1]) {
      const at = (i, t) => [s * (0.035 + t * Math.sin(i * 0.27)), 0.068, 0.022 + t * Math.cos(i * 0.27)];
      for (let i = 0; i < (cut === 'moon' ? 8 : 5); i++) {
        const a = at(i, 0.33),
          b = at(i + 1, 0.33);
        const inner = (j) => at(j, cut === 'moon' ? 0.164 + j * 0.019 : 0.184);
        quad(a, b, inner(i + 1), inner(i), i % 2 ? c : tint(c, 1.08), 16);
        link(a, b, 0.012, 0.012, light, 16, 3);
      }
    }
    return true;
  }
  const ink = dyed ? c : cut === 'flame' ? 0x9a3e34 : cut === 'crystal' ? 0x54aeb7 : c;
  const at = (i, s) => {
    const t = i / 8;
    const x = cut === 'curved' ? -0.149 * t * t : cut === 'flame' ? Math.sin(i * 1.77) * 0.029 : 0;
    const w = (cut === 'short' ? 0.063 : 0.082) * (1 - t ** 4);
    return [x + s * w, s ? 0.079 : 0.112, -0.115 + t * (cut === 'short' ? 0.338 : 0.538)];
  };
  for (const s of [-1, 1]) {
    for (let j = 0; j < 8; j++) {
      const a = at(j, s),
        b = at(j + 1, s);
      quad(a, b, at(j + 1, 0), at(j, 0), tint(ink, s === 1 ? 1.26 : 0.87), cut === 'crystal' ? 31 : 16);
      quad(a, b, [b[0], 0.035, b[2]], [a[0], 0.035, a[2]], tint(ink, 0.55), 16);
      tri([0, 0.034, -0.115], [b[0], 0.035, b[2]], [a[0], 0.035, a[2]], ink, 16);
    }
    link(
      [0, 0.089, -0.119],
      [s * 0.153, 0.089, cut === 'flame' ? -0.014 : -0.163],
      0.028,
      0.013,
      gold,
      16,
      5,
    );
  }
  oval(0, 0.116, -0.116, 0.034, 0.029, 0.052, cut === 'flame' ? 0xca5428 : 0x399682, 31, 5);
  return true;
}
