import { hairStyle } from './diorama-hair-styles.js';
import { tint } from './diorama-craft.js';
import { chain, forgedChest, setStone } from './diorama-filigree.js';
import { flowingCape } from './diorama-couture.js';
import { LEATHER, wearSurface } from './diorama-outfit.js';
export { fabric, neckWear, wristWear, shoulderWear, headWear } from './diorama-outfit.js';

const brass = 0xb48d4c,
  trim = 0xceb581,
  hide = 0x553723;
const shift = (p, x, y, z) => [p[0] + x, p[1] + y, p[2] + z];
const along = (a, b, t, z = 0) => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t + z,
];
const archeryIds = new Set([
  0x13b1, 0x13b2, 0xf4f, 0xf50, 0x13fc, 0x13fd, 0x26c2, 0x26cc, 0x26c3, 0x26cd, 0x2d1e, 0x2d2a, 0x2d1f,
  0x2d2b,
]);
export function archeryItem(item) {
  return !!item && (archeryIds.has(item.id ?? item.itemId) || /bow|yumi/.test(item.name ?? ''));
}
export function armament(eq) {
  const a = eq[1],
    b = eq[2];
  if (archeryItem(a) || archeryItem(b)) return 'archery';
  if ([a, b].some(isLantern)) return 'lantern';
  if ([a, b].some((t) => /staff|crook|wand|scepter/i.test(t?.name))) return 'staff';
  if ([a, b].some((t) => /book|tome/i.test(t?.name))) return 'book';
  return a || b ? 'armed' : 'unarmed';
}

export function isLantern(item) {
  return (
    [0xa22, 0xa23, 0xa24, 0xa25].includes(item?.id) || /lantern|torch|candle|^light source$/i.test(item?.name)
  );
}

export function litLantern(item) {
  return item?.lit ?? (item?.id >= 0xa22 && item?.id <= 0xa24);
}

export function lantern(r, p, item, portrait = false) {
  const [x, y, z] = p;
  const frame = item?.color ?? 0x855536;
  const lit = litLantern(item);
  if (/torch|candle|^light source$/i.test(item?.name)) {
    const candle = /candle/i.test(item.name);
    const source = /^light source$/i.test(item.name);
    const tip = y + (candle ? 0.147 : 0.221);
    if (!source) {
      r.link([x, y - 0.111, z], [x, tip, z], 0.023, 0.031, item.color ?? (candle ? 0xd9bf84 : hide), 15, 7);
      if (candle) r.taper(x, y - 0.063, z, 0.039, 0.039, 0.087, 0.087, 0.038, frame, 16, 8);
      else
        for (let j = 0; j < 3; j++)
          r.taper(
            x,
            tip - 0.09 + 0.031 * j,
            z,
            0.047,
            0.047,
            0.048,
            0.048,
            0.029,
            j === 1 ? brass : hide,
            16,
            8,
          );
    }
    if (lit) {
      const size = candle ? 0.029 : 0.057;
      r.taper(
        x,
        tip - 0.011,
        z,
        size,
        size,
        0,
        0,
        size * 2.7,
        source ? (item.color ?? 0xf29945) : 0xf29945,
        18,
        6,
        size * 0.39,
      );
      r.taper(x, tip - 0.013, z, size * 0.79, size * 0.79, 0, 0, size * 1.6, 0xffdc92, 18, 6, -size * 0.63);
    }
    return;
  }
  const glass = lit ? 0xffcb72 : 0x8c9697;
  if (portrait) {
    const pane = lit ? 18 : 31;
    for (const s of [-1, 1]) {
      for (let i = 0; i < 8; i++) {
        const t = (i * Math.PI) / 16;
        const hook = (a) => [x + s * 0.069 * Math.sin(a), y - 0.092 * (1 - Math.cos(a)), z];
        r.link(hook(t), hook(t + Math.PI / 16), 0.006, 0.006, frame, 16, 6);
      }
    }
    r.profile(
      x,
      y,
      z,
      [
        [-0.356, 0.052, 0.052],
        [-0.346, 0.093, 0.093],
        [-0.331, 0.105, 0.105],
        [-0.319, 0.105, 0.105],
        [-0.301, 0.084, 0.084],
      ],
      frame,
      16,
      18,
      3,
    );
    r.profile(
      x,
      y,
      z,
      [
        [-0.318, 0.078, 0.078],
        [-0.267, 0.089, 0.089],
        [-0.191, 0.089, 0.089],
        [-0.146, 0.079, 0.079],
      ],
      glass,
      pane,
      16,
    );
    r.profile(
      x,
      y,
      z,
      [
        [-0.154, 0.1, 0.1],
        [-0.141, 0.107, 0.107],
        [-0.138, 0.102, 0.102],
        [-0.133, 0.084, 0.084],
        [-0.111, 0.055, 0.055],
        [-0.079, 0.054, 0.054],
        [-0.072, 0.022, 0.022],
      ],
      frame,
      16,
      18,
      3,
    );
    for (let i = 0; i < 8; i++) {
      const t = (i * Math.PI) / 4;
      const hoop = (u, v) => [x + 0.093 * Math.cos(u), y + v, z + 0.093 * Math.sin(u)];
      r.link(hoop(t, -0.142), hoop(t, -0.317), 0.005, 0.005, brass, 16, 6);
      r.link(hoop(t, -0.169), hoop(t + 0.3927, -0.217), 0.003, 0.003, frame, 16, 4);
      r.link(hoop(t + 0.3927, -0.217), hoop(t + 0.7854, -0.169), 0.003, 0.003, frame, 16, 4);
      r.oval(...hoop(t, -0.144), 0.008, 0.008, 0.008, trim, 16, 6);
    }
    return;
  }
  for (const s of [-1, 1]) {
    r.link([x, y, z], [x + s * 0.07, y - 0.09, z], 0.009, 0.008, frame, 16, 5);
    for (const d of [-1, 1]) {
      const a = x + s * 0.064,
        b = z + d * 0.064;
      r.link([a, y - 0.136, b], [a, y - 0.315, b], 0.008, 0.009, frame, 16, 4);
    }
  }
  r.taper(x, y - 0.144, z, 0.108, 0.108, 0.041, 0.041, 0.064, frame, 16, 8);
  r.taper(x, y - 0.317, z, 0.081, 0.081, 0.091, 0.091, 0.169, glass, lit ? 18 : 16, 8);
  r.taper(x, y - 0.339, z, 0.099, 0.099, 0.105, 0.105, 0.034, frame, 16, 8);
}

// Keep the pack separate from wearable layers. Changing the contents of
// the same bag should not invalidate the actor geometry.
export function satchel(r, m, pose) {
  const leather = m.pack.color ?? 0x68402b;
  const band = tint(leather, 0.63);
  const z = m.gear?.[20] ? -0.32 : -0.216;
  const y = 1.098 + 0.035 * Math.abs(pose.step) + pose.lift * 0.16 - 0.037 * pose.recoil;
  if (!m.mounted && r.profile) {
    r.profile(
      0,
      y,
      z,
      [
        [-0.157, 0.129, 0.071],
        [-0.118, 0.171, 0.098],
        [0.091, 0.184, 0.105],
        [0.141, 0.169, 0.094],
        [0.177, 0.126, 0.066],
      ],
      leather,
      LEATHER,
      8,
      3,
    );
    for (const s of [-1, 1]) {
      r.quad(
        [0, y + 0.161, z - 0.08],
        [s * 0.151, y + 0.138, z - 0.067],
        [s * 0.154, y + 0.026, z - 0.093],
        [0, y - 0.012, z - 0.12],
        tint(leather, 1.21),
        LEATHER,
      );
      r.link([s * 0.15, y + 0.027, z - 0.094], [0, y - 0.012, z - 0.121], 0.007, 0.006, band, 15, 4);
    }
  } else {
    r.taper(0, y - 0.157, z, 0.161, 0.087, 0.185, 0.093, 0.318, leather, LEATHER, 8);
    r.block(0, y + 0.075, z - 0.087, 0.314, 0.131, 0.033, tint(leather, 1.17), LEATHER);
  }
  for (const s of [-1, 1]) {
    const x = s * 0.097;
    const patch = (dy, w, h, depth, c, mat) =>
      r.quad(
        [x - w, y + dy - h, z - depth],
        [x - w, y + dy + h, z - depth],
        [x + w, y + dy + h, z - depth],
        [x + w, y + dy - h, z - depth],
        c,
        mat,
      );
    patch(0, 0.016, 0.136, 0.11, band, LEATHER);
    patch(-0.023, 0.023, 0.022, 0.114, brass, 16);
    patch(-0.023, 0.013, 0.01, 0.118, band, LEATHER);
    r.link([x, y + 0.12, z], [s * 0.137, 1.402, -0.042], 0.023, 0.025, band, LEATHER, 4);
  }
  if (!m.mounted) {
    r.link([-0.206, y + 0.18, z], [0.206, y + 0.18, z], 0.067, 0.067, 0x898064, 15, 8);
    for (const x of [-0.111, 0.111])
      r.link([x - 0.012, y + 0.18, z], [x + 0.012, y + 0.18, z], 0.071, 0.071, band, 15, 8);
  }
}

// Each hem moves by a progressively larger amount, while the top row
// remains pinned to the two shoulder clasps. Movement also lifts the hem
// so it trails the legs instead of cutting through the boots or saddle.
export function mantle(r, m, pose, c, stone) {
  const { tri, quad, link } = r;
  const back = m.gear?.[20];
  if (!stone && /quiver|backpack/.test(back?.name)) {
    if (/backpack/.test(back.name)) {
      if (!m.pack) satchel(r, { ...m, pack: back }, pose);
      return;
    }
    const wood = back.color ?? hide;
    const x = (m.pack ? -0.191 : -0.106) + pose.step * 0.137 + pose.lift * 0.13;
    link([0.123, 0.849, -0.194], [x, 1.398, -0.189], 0.077, 0.092, wood, 15, 8);
    link([x + 0.014, 1.365, -0.189], [x, 1.401, -0.189], 0.096, 0.097, brass, 16, 8);
    for (let i = -1; i <= 1; i++)
      link(
        [x + i * 0.047, 1.35, -0.189],
        [x - 0.065 + i * 0.061, 1.506 + i * 0.042, -0.191],
        0.013,
        0.021,
        trim,
        15,
        4,
      );
    return;
  }
  const mat = stone ? 4 : (back?.surface ?? 15);
  if (!stone && back && flowingCape(r, m, pose, c, mat)) {
    const stones = back?.id === 0x1515 ? 0x4a9b91 : 0x813634;
    for (const s of [-1, 1]) {
      const buckle = [s * 0.142, 1.352, 0.142];
      setStone(r, buckle, 0.028, brass, stones, m.portrait);
      if (!m.gear?.[10])
        chain(
          r,
          (t) => [s * 0.142 * t, 1.292 + t * t * 0.06, 0.199 - 0.057 * t * t],
          brass,
          m.portrait ? 13 : 5,
          m.portrait,
        );
    }
    return;
  }
  const stitched = back && !m.bindSkin && !m.mounted && !m.compact && m.x * m.x + m.z * m.z < 16;
  const lining = tint(c, 1.38);
  const speed = m.drag ?? Math.min(1, Math.abs(pose.step) * 3.215);
  const crest = m.drape ?? pose.step * 0.33 + pose.wave * 0.037 + pose.lift * 0.414 + pose.breath * 0.008;
  const fine = m.detailTier === 3 && !m.compact;
  const bands = fine ? 7 : 4,
    pleats = fine ? 12 : 8;
  let previous;
  for (let j = 0; j <= bands; j++) {
    const t = j / bands;
    const row = [];
    for (let i = 0; i <= pleats; i++) {
      const u = (i / pleats) * 2 - 1;
      const edge = Math.abs(u),
        fold = i % 2 ? 0.041 : -0.014;
      const ripple = (m.drape ?? 0) * Math.sin(4.87 * t + 1.41 * u) * t * t + (m.pleat ?? 0) * t * t * t;
      const lift = speed * t * t * 0.146 + (m.mounted ? 0.172 * t : 0) + ripple * 0.129;
      row.push([
        u * (0.214 + t * 0.154) + crest * t * t,
        1.396 -
          t * (m.sitting ? 0.831 : 1.145) +
          t * edge * 0.108 +
          lift +
          t * t * 0.037 * Math.sin(u * 6 + pose.wave),
        -0.113 -
          0.231 * t -
          0.128 * (1 - edge) * (1 - t) -
          fold * t -
          0.275 * t * t * speed -
          (m.mounted ? t * 0.572 : 0) +
          t * t * 0.027 * Math.cos(pose.wave + u * 5) +
          ripple * 0.33,
      ]);
      if (!previous || !i) continue;
      quad(previous[i - 1], previous[i], row[i], row[i - 1], tint(c, i % 2 ? 0.804 : 1.04), mat);
      if (stitched && (i === 1 || i === pleats)) {
        // Sew the border onto the animated pleat rather than the rest pose.
        const outer = i === 1 ? 0 : pleats;
        const inner = i === 1 ? 1 : pleats - 1;
        const edge = (points, t) => along(points[outer], points[inner], t, -0.0025);
        quad(edge(previous, 0.07), edge(previous, 0.18), edge(row, 0.18), edge(row, 0.07), lining, mat);
      }
      if (j === bands) {
        const a = row[i - 1],
          b = row[i];
        quad(a, b, shift(b, 0, -0.021, -0.006), shift(a, 0, -0.021, -0.006), stone ? c : brass, mat);
        if (stitched) {
          const inset = along(a, b, 0.5, -0.004);
          const crown = along(inset, previous[i - 1], 0.19, -0.002);
          tri(along(a, b, 0.21, -0.003), inset, crown, brass, 15);
          tri(along(a, b, 0.79, -0.003), inset, crown, lining, 15);
        }
      }
    }
    previous = row;
  }
  for (const s of [-1, 1]) {
    const p = [s * 0.147, 1.346, 0.119];
    tri([s * 0.206, 1.371, -0.16], [s * 0.084, 1.424, -0.032], p, c, mat);
    link([s * 0.218, 1.392, -0.096], p, 0.041, 0.039, c, mat, 6);
    if (!stone) link(p, shift(p, 0, 0.009, 0.031), 0.041, 0.02, brass, 16, 6);
  }
}

// The carry strap lies over the collar, placket and pouch. The high
// points at the chest keep it continuous as the torso twists and breathes.
export function baldric(r, shoulder, hide, edge, refine) {
  const { quad, tri } = r;
  const seam = tint(hide, 1.53);
  const over = -shoulder * 0.762;
  const path = [
    [over, 1.397, 0],
    [over, 1.372, 0.092],
    [-0.129, 1.337, 0.145, 0.126],
    [-0.068, 1.264, 0.184, 0.167],
    [-0.025, 1.204, 0.191, 0.169],
    [0.018, 1.143, 0.182, 0.159],
    [0.064, 1.077, 0.159, 0.144],
    [0.106, 1.016, 0.137, 0.127],
    [0.158, 0.938, 0.128, 0.111],
  ];
  for (const s of [-1, 1]) {
    let prev;
    for (let i = 0; i < path.length; i++) {
      // The unadorned back is shallower than the front placket.
      const [x, y, front, rear = front] = path[i];
      const p = (u) => [x + u, y + u * (i < 2 ? 0 : 0.65), s < 0 ? -rear : front];
      const row = [p(-0.02), p(0.02)];
      if (prev) {
        quad(prev[0], prev[1], row[1], row[0], hide, LEATHER);
        if (refine && s === 1 && i > 1) {
          const a = along(prev[0], prev[1], 0.07, 0.0015);
          const b = along(row[0], row[1], 0.07, 0.0015);
          quad(a, b, shift(b, 0.002, 0, 0), shift(a, 0.002, 0, 0), seam, LEATHER);
        }
      }
      prev = row;
    }
  }
  const buckle = (u, v) => [0.018 + u * 0.824 + v * 0.567, 1.143 + u * 0.567 - v * 0.824, 0.189 - v * 0.212];
  const at = (d) => [buckle(-d, -d), buckle(d, -d), buckle(d, d), buckle(-d, d)];
  const inner = at(0.017),
    outer = at(0.028);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    quad(outer[i], outer[j], inner[j], inner[i], i % 2 ? edge : tint(edge, 1.23), 16);
  }
  tri(inner[0], inner[1], buckle(0, 0.008), edge, 16);
  for (let i = 1; i <= 3; i++) {
    const h = -0.041 - i * 0.024;
    tri(buckle(-0.005, h), buckle(0, h + 0.006), buckle(0.005, h), edge, 16);
  }
}

// A faceted front panel over the chest, with overlapping lames around
// the waist. Extend adjoining facets slightly to mask seams during turns.
export function cuirass(r, base, metal, m) {
  if (forgedChest(r, m, base, metal)) return;
  // No placket or lacing on the default undershirt.
  if (!m.gear?.[13] && !m.gear?.[5] && !m.gear?.[17]) return;
  const { quad, tri, taper, link } = r;
  const name = m.gear?.[13]?.name ?? '';
  const ornate = !m.bindSkin && !m.mounted && !m.compact && m.x * m.x + m.z * m.z < 16;
  const plate = m.gear?.[13]?.surface ?? 16;
  const wear = m.gear?.[13]?.wear;
  if (wear)
    for (let j = 0; j < wear * 2; j++) {
      const x = (j % 2 ? 1 : -1) * (0.04 + j * 0.011),
        y = 1.257 + 0.013 * j,
        z = metal ? 0.197 - 0.006 * j : 0.159 - 0.003 * j;
      tri(
        [x, y, z],
        [x + 0.015, y + 0.006, z],
        [x - 0.053, y - 0.063, z + 0.015],
        tint(base, 0.508),
        metal ? 16 : 15,
      );
    }
  if (!m.mounted && /chain|ringmail/.test(name)) {
    const ring = name.includes('ring');
    const glint = tint(base, 1.39);
    for (let row = 0; row < 6; row++)
      for (let i = -3; i <= 3; i++) {
        const x = (i + (row % 2) * 0.43) * 0.039;
        const y = 1.316 - row * 0.046;
        const z = 0.163 - 1.42 * x * x - Math.max(0, 1.184 - y) * 0.269;
        tri([x - 0.018, y, z], [x, y - 0.022, z + 0.004], [x + 0.018, y, z], ring ? trim : glint, plate);
        tri([x - 0.018, y, z], [x, y - 0.012, z + 0.009], [x + 0.018, y, z], tint(base, 0.536), plate);
      }
    for (const s of [-1, 1]) link([0, 1.331, 0.16], [s * 0.166, 1.369, 0.073], 0.012, 0.011, brass, 16, 4);
    return;
  }
  if (metal) {
    for (const s of [-1, 1]) {
      const a = [0, 1.374, 0.129],
        b = [s * 0.172, 1.34, 0.116],
        c = [s * 0.19, 1.212, 0.096],
        d = [0, 1.218, 0.211],
        e = [0, 1.092, 0.172],
        f = [s * 0.137, 1.121, 0.126];
      quad(a, b, c, d, tint(base, 1.148), plate);
      quad(d, c, f, e, tint(base, 0.928), plate);
      tri(a, [s * 0.033, 1.267, 0.201], d, brass, 16);
      link(a, b, 0.011, 0.008, brass, 16, 4);
      link(d, f, 0.009, 0.008, brass, 16, 4);
      if (ornate) {
        // Small rolled beads follow the outer edge of the breastplate.
        for (const t of [0.2, 0.48, 0.76]) {
          const p = along(along(b, c, t), along(a, d, t), 0.081, 0.006);
          const top = shift(p, 0, 0.008, 0),
            bottom = shift(p, 0, -0.008, 0);
          for (const d of [-1, 1])
            tri(top, bottom, shift(p, d * 0.009, 0, 0.004), d === s ? brass : trim, 16);
        }
        const band = (t, u) => along(along(d, e, t), along(c, f, t), u, 0.005);
        quad(
          band(0.127, 0.14),
          band(0.157, 0.14),
          band(0.51, 0.88),
          band(0.47, 0.88),
          tint(base, 1.51),
          plate,
        );
      }
    }
    for (let j = 0; j < 3; j++) {
      const flex = Math.abs(m.stride ?? 0) + (m.action === 'hit' || m.action === 'block' ? 0.23 : 0);
      const w = 0.199 - j * 0.006;
      taper(
        0,
        0.962 + j * (0.054 - 0.013 * flex),
        0,
        w,
        0.167,
        w - 0.006,
        0.161,
        0.06,
        tint(base, 0.859 + j * 0.071),
        plate,
        8,
        0,
        0,
        0,
      );
    }
    if (!m.mounted)
      for (const s of [-1, 1]) {
        const p = [s * 0.066, 0.891, 0.162],
          q = [s * 0.181, 0.891, 0.094];
        quad(p, q, [s * 0.223, 0.687, 0.164], [s * 0.092, 0.719, 0.174], base, 16);
        link(p, q, 0.012, 0.014, trim, 16, 4);
      }
  } else {
    if (!m.mounted && /stud|dragon|bone|leather/.test(name)) {
      const corners = /stud|bone/.test(name);
      const finish = m.bindSkin ? 15 : wearSurface(m.gear[13]);
      const chest = tint(base, 1.146),
        border = tint(base, 0.61);
      for (const s of [-1, 1]) {
        const a = [s * 0.046, 1.342, 0.139],
          b = [s * 0.181, 1.332, 0.101],
          d = [s * 0.041, 1.121, 0.154],
          e = [s * 0.143, 1.129, 0.104];
        const p = [s * 0.048, 1.226, 0.17],
          q = [s * 0.189, 1.217, 0.099];
        quad(a, b, q, p, chest, finish);
        quad(p, q, e, d, base, finish);
        link(a, d, 0.009, 0.008, border, finish, 4);
        link(d, e, 0.013, 0.011, border, finish, 4);
        if (ornate && finish === LEATHER) {
          const thread = tint(base, 1.68);
          for (const [from, to] of [
            [a, p],
            [p, d],
          ])
            for (let i = 0; i < 5; i++) {
              const point = along(from, to, 0.095 + i * 0.196, 0.005);
              const start = shift(point, s * 0.008, 0.005, 0);
              const end = shift(point, s * 0.022, -0.003, -0.004);
              quad(start, end, shift(end, 0, -0.003, 0), shift(start, 0, -0.003, 0), thread, 15);
            }
        }
        if (corners)
          for (let j = 0; j < 4; j++) {
            const x = s * (0.088 + 0.023 * j),
              z = 0.157 - j * 0.012,
              y = 1.242 - j * 0.011;
            tri([x - 0.009, y, z], [x + 0.009, y, z], [x, y - 0.024, z + 0.015], brass, 16);
          }
      }
    }
    // The outer cloth layer supplies its own placket and buttons.
    if (m.detailTier != null && !m.bindSkin && !/stud|dragon|bone|leather/.test(name)) return;
    for (let i = 0; i < 5; i++) {
      const y = 1.316 - i * 0.048;
      link([-0.031, y, 0.147], [0.031, y - 0.031, 0.147], 0.006, 0.005, trim, 0, 3);
      link([0.031, y, 0.152], [-0.031, y - 0.031, 0.152], 0.006, 0.005, hide, 0, 3);
    }
  }
}
export function coiffure(r, hair, color, pose, style = hairStyle(hair)) {
  const { link, oval, tri } = r;
  const tie = ['pony', 'braid', 'pigtails'].includes(style);
  const knot = ['bun', 'buns', 'topknot', 'knot'].includes(style);
  const crest = style === 'mohawk';
  if (crest) {
    for (let j = 0; j < 9; j++) {
      const a = 0.41 + j * 0.287;
      const p = [0, 1.614 + Math.sin(a) * 0.1, 0.107 * Math.cos(a)];
      link(
        p,
        [0, 1.62 + Math.sin(a) * 0.203, 0.179 * Math.cos(a) - 0.031],
        0.031,
        0,
        tint(color, 0.844 + 0.147 * (j % 3)),
        0,
        5,
      );
    }
    return true;
  }
  if (!tie && !knot) return false;
  if (r.profile) {
    r.profile(
      0,
      0,
      0,
      [
        [1.579, 0.102, 0.069, -0.064],
        [1.637, 0.104, 0.129, -0.012],
        [1.69, 0.097, 0.129, -0.011],
        [1.728, 0.073, 0.102, -0.017],
        [1.75, 0, 0, -0.013],
      ],
      color,
      0,
      10,
      2,
    );
  } else oval(0, 1.675, -0.029, 0.11, 0.08, 0.134, color, 0, 7);
  for (const s of [-1, 1]) {
    tri([0, 1.713, 0.093], [s * 0.111, 1.643, 0.017], [s * 0.093, 1.53, 0.014], color);
    tri([s * 0.105, 1.657, 0.043], [s * 0.093, 1.542, -0.033], [0, 1.635, -0.162], tint(color, 0.814));
  }
  const p = [0, 1.697, -0.142];
  if (knot) {
    oval(0, 1.752, -0.111, 0.072, 0.077, 0.064, color, 0, 6);
    link([-0.097, 1.698, -0.119], [0.089, 1.774, -0.12], 0.009, 0.006, brass, 16, 4);
    return true;
  }
  const q = [0, 1.597, -0.179];
  link(p, q, 0.049, 0.043, tint(color, 1.145), 0, 6);
  link([0, 1.659, -0.161], [0, 1.639, -0.169], 0.051, 0.051, brass, 16, 5);
  for (let i = -1; i <= 1; i++) {
    const a = [0.027 * i + 0.047 * pose.step + (pose.lockSway ?? 0) * 0.45, 1.435, -0.211];
    link(q, a, 0.026, 0.021, tint(color, 1 + i * 0.154), 0, 5);
    link(
      a,
      [
        0.039 * i + pose.step * 0.211 + (pose.lockSway ?? 0),
        1.267,
        -0.23 - Math.abs(pose.step) * 0.31 - (pose.drag ?? 0) * 0.09,
      ],
      0.021,
      0.001,
      color,
      0,
      5,
    );
  }
  return true;
}
// Shared silhouette on the world actor and first-person gesture.
// A luminous crescent marks the release frame, purely a visual cue.
export function moonArc(r, grip, scale, tension, c, hand = null, portrait = false) {
  const { link, tri } = r;
  const n = portrait ? 18 : 6;
  const at = (x, y, z) => shift(grip, x * scale, y * scale, z * scale);
  const glint = 0xf2da9b,
    wood = c ?? 0x693e23;
  for (const s of [-1, 1]) {
    let q = grip;
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const v = at(s * 0.076 * t, s * t * (0.583 - 0.039 * tension), 0.11 * Math.sin(t * 3.89) - 0.109 * t);
      const band = i === 1 || i === (portrait ? 15 : 5);
      link(
        q,
        v,
        portrait ? 0.022 - (0.013 * (i - 1)) / n : 0.022,
        0.021 - 0.0126 * t,
        band ? brass : wood,
        band ? 16 : 3,
        portrait ? 10 : 5,
      );
      if (i === (portrait ? 6 : 2) || i === (portrait ? 15 : 5))
        tri(q, v, shift(v, s * 0.036 * scale, -s * 0.048 * scale, 0.04 * scale), trim, 16);
      if (portrait) {
        const strand = (p, h) => shift(p, -s * 0.005, 0, 0.022 - 0.013 * h);
        link(strand(q, (i - 1) / n), strand(v, t), 0.002, 0.002, trim, 16, 5);
      }
      q = v;
    }
    const knot = hand ?? at(0.029, -0.021, -0.205 - 0.256 * tension);
    link(q, knot, 0.004, 0.004, glint, 0, 3);
  }
  if (tension > 0.35) link(hand ?? at(0.015, 0, -0.246), at(0.026, 0.01, 0.29), 0.006, 0.007, glint, 18, 4);
}
export function roundel(r, p, c) {
  const { tri, link } = r;
  const center = shift(p, -0.04, 0.04, 0.098);
  const at = (i, t) =>
    shift(
      center,
      Math.sin((i * Math.PI) / 6) * 0.256 * t,
      Math.cos((i * Math.PI) / 6) * 0.282 * t,
      0.041 * (1 - t),
    );
  for (let i = 0; i < 12; i++) {
    const a = at(i, 1),
      b = at(i + 1, 1);
    tri(at(0, 0), a, b, i % 2 ? c : tint(c, 0.87), 16);
    link(a, b, 0.012, 0.012, brass, 16, 3);
    if (i % 3 === 0) tri(at(i, 0.214), at(i + 0.389, 0.934), at(i + 0.682, 0.203), brass, 16);
  }
  link(at(0, 0), shift(at(0, 0), 0, 0, 0.041), 0.069, 0.046, trim, 16, 7);
}
export function bookType(name = '') {
  return name.match(/paladin|necro|bard|bushido|ninjitsu|mystic|weav|mastery|chivalry/)?.[0] ?? 'arcane';
}
export function staffType(name = '') {
  return name.match(/wand|scepter|crook|fishing|gnarl|glass|serpent/)?.[0] ?? 'oak';
}
// Use the same carving on the ground, at the caster's palm, and in
// first-person view. Only the local rig changes between these passes.
export function arcaneStaff(r, item, at, scale = 1, portrait = false) {
  const kind = staffType(item.name?.toLowerCase());
  const short = kind === 'wand' || kind === 'scepter';
  const wood =
    item.color ??
    (kind === 'glass' ? 0x568395 : kind === 'serpent' ? 0x537769 : /black/.test(item.name) ? 0x453636 : hide);
  const h = short ? 0.229 : 0.319;
  const base = short ? -0.143 : -0.416;
  const mat = kind === 'glass' ? 31 : 3;
  const link = (a, b, u, v, c, m = mat, n = 6) => r.link(at(...a), at(...b), u * scale, v * scale, c, m, n);
  const bent = kind === 'gnarl' || kind === 'serpent';
  if (portrait) {
    const band = (u, v) => shift(at(0, v), 0.023 * scale * Math.sin(u), 0, 0.023 * scale * Math.cos(u));
    for (let j = 0; j < 52; j++) {
      const p = (i) => band(i * 0.684, -0.049 + i * 0.00214);
      r.link(
        p(j),
        p(j + 1),
        0.0036 * scale,
        0.0036 * scale,
        j % 8 < 2 ? brass : hide,
        j % 8 < 2 ? 16 : 37,
        5,
      );
    }
  }
  link([0, base], [0, h * 0.52], 0.017, 0.023, wood, mat, 8);
  link([0, base], [0, base + 0.034], 0.022, 0.021, brass, 16);
  link([0, base - 0.007], [0, base], 0.001, 0.022, trim, 16);
  if (kind === 'fishing') {
    link([0, h * 0.51], [0.043, 0.442], 0.021, 0.006, wood);
    link([0.043, 0.442], [0.073, -0.037], 0.003, 0.003, ivoryColor, 15, 3);
    r.oval(...at(0.073, -0.037), 0.015 * scale, 0.016 * scale, 0.015 * scale, 0xbd4933, 15, 5);
    return;
  }
  const q = [bent ? -0.044 : 0, h * 0.78];
  link([0, h * 0.51], q, 0.023, 0.027, wood);
  link(q, [0, h], 0.027, 0.034, wood);
  for (const z of [-0.059, 0.061]) link([0, z], [0, z + 0.021], 0.026, 0.026, brass, 16);
  link([0, h - 0.011], [0, h + 0.014], 0.034, 0.037, brass, 16, 8);
  if (kind === 'crook') {
    let p = [0, h];
    for (let i = 1; i <= 8; i++) {
      const a = i * 0.447;
      const next = [0.076 - 0.076 * Math.cos(a), h + 0.09 * Math.sin(a)];
      link(p, next, 0.027 - i * 0.001, 0.026 - i * 0.001, wood);
      p = next;
    }
    link(p, [p[0] - 0.008, p[1] - 0.012], 0.02, 0.01, brass, 16);
    return;
  }
  const peak = h + 0.066;
  const orb =
    item.color ?? (kind === 'scepter' ? 0xc64844 : kind === 'wand' ? 0x8464ac : bent ? 0x84b453 : 0x61b6ba);
  r.oval(...at(0, peak), 0.042 * scale, 0.042 * scale, 0.042 * scale, orb, 31, portrait ? 18 : 8);
  if (portrait) {
    const centre = at(0, peak);
    for (const s of [-1, 1]) {
      const halo = (u) =>
        shift(centre, s * Math.cos(u) * 0.054, Math.sin(u) * 0.054, s * Math.sin(u) * 0.018);
      for (let j = -5; j < 6; j++) {
        r.link(halo(j * 0.284), halo((j + 1) * 0.284), 0.0028, 0.0028, brass, 16, 5);
        if (j % 3 === 0) r.oval(...halo(j * 0.284), 0.005, 0.005, 0.005, trim, 16, 6);
      }
    }
  }
  for (const s of [-1, 1]) {
    const side = [s * (short ? 0.052 : 0.065), peak - 0.018];
    link([0, h], side, 0.023, 0.014, bent ? wood : brass, 16);
    link(side, [s * 0.044, peak + (kind === 'wand' ? 0.014 : 0.061)], 0.014, 0.001, trim, 16);
    r.tri(at(...side), at(s * 0.031, peak - 0.011), at(0, h), brass, 16);
  }
}
const bindings = {
  paladin: 0x385778,
  necro: 0x453340,
  bard: 0x964431,
  bushido: 0xa02c28,
  ninjitsu: 0x373c4b,
  mystic: 0x448892,
  weav: 0x345941,
  mastery: 0x784880,
  chivalry: 0x784a2a,
};
export function tome(r, p, color, item, flat = false, portrait = false) {
  const { block, link, tri } = r;
  const kind = bookType(item?.name?.toLowerCase());
  const c = color ?? item?.color ?? bindings[kind] ?? 0x73352d;
  const binding = !flat && item?.id != null ? LEATHER : 15;
  const [x, y, z] = p;
  block(x, y, z, 0.158, 0.205, 0.059, ivoryColor, 15);
  if (portrait) {
    for (let j = -4; j <= 4; j++) {
      block(x + 0.079, y + 0.006, z + 0.006 * j, 0.001, 0.192, 0.001, tint(ivoryColor, 0.74), 15);
      block(x, y + 0.205, z + 0.006 * j, 0.151, 0.001, 0.001, tint(ivoryColor, 0.81), 15);
    }
    for (const s of [-1, 1]) {
      block(x + s * 0.068, y + 0.015, z + 0.042, 0.002, 0.186, 0.002, brass, 16);
      block(x, y + 0.108 + s * 0.093, z + 0.042, 0.138, 0.002, 0.002, brass, 16);
    }
    setStone(r, [x, y + 0.108, z + 0.059], 0.017, brass, kind === 'necro' ? 0xb84939 : 0x468d95, true);
  }
  block(x - 0.078, y, z, 0.026, 0.217, 0.078, tint(c, 0.74), binding);
  for (const h of [0.038, 0.168]) block(x - 0.079, y + h, z, 0.029, 0.01, 0.085, brass, 16);
  const arcane = kind === 'arcane' || kind === 'paladin' || kind === 'chivalry';
  for (const s of [-1, 1]) {
    block(x, y, z + s * 0.034, 0.169, 0.217, 0.015, c, binding);
    if (flat && s < 0) continue;
    const at = (u, v, d = 0) => [x + u, y + v, z + s * (0.043 + d)];
    for (const dx of [-1, 1])
      for (const dy of [-1, 1]) {
        const h = 0.1085 + dy * 0.108;
        tri(at(dx * 0.084, h), at(dx * 0.05, h), at(dx * 0.084, h - dy * 0.034), brass, 16);
      }
    if (arcane) {
      link(at(0, 0.043), at(0, 0.174), 0.009, 0.009, brass, 16, 4);
      link(at(-0.049, 0.119), at(0.049, 0.119), 0.008, 0.008, brass, 16, 4);
    } else {
      const n = kind === 'necro' ? 5 : kind === 'ninjitsu' ? 4 : 7;
      for (let j = 0; j < n; j++) {
        const q = (j * 2 * Math.PI) / n;
        tri(
          at(0, 0.108),
          at(0.049 * Math.sin(q), 0.108 + 0.069 * Math.cos(q)),
          at(0.024 * Math.sin(q + 1.1), 0.108 + 0.027 * Math.cos(q + 1.1)),
          brass,
          16,
        );
      }
    }
    for (const dx of [-1, 1]) {
      const h = arcane ? 0.117 : 0.108;
      const a = at(0, h + 0.024, 0.012),
        b = at(dx * 0.018, h, 0.012),
        d = at(0, h, 0.022);
      tri(a, b, d, dx > 0 ? 0x9addea : 0x468d95, 31);
      tri(at(0, h - 0.024, 0.012), b, d, dx > 0 ? 0x3f887b : 0x1d5751, 31);
    }
  }
  block(x + 0.019, y - 0.038, z, 0.018, 0.043, 0.004, tint(c, 1.31), 15);
}
const ivoryColor = 0xd7c391;
