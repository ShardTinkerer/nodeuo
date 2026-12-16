// The cloth is generated in the same local frame as the breathing chest.
// Every trim sample follows its own seam, including on a moving hem.
import { tint } from './diorama-craft.js';

const embroidery = 40,
  leather = 37,
  thread = 0xd6b980,
  bronze = 0xac854c;
const tau = Math.PI * 2;
const sides = [-1, 1];
const { sin, cos, abs } = Math;
const across = (n, point) => Array.from({ length: n + 1 }, (_, i) => point(i / n));
const circle = (n, point) => Array.from({ length: n }, (_, i) => point((tau * i) / n));
const blend = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const offset = ([x, y, z], dx, dy, dz) => [x + dx, y + dy, z + dz];
export const tailored = (m) =>
  !!m && !m.bindSkin && !m.compact && !m.ghost && (m.portrait || m.avatarLod > 0);
export function metalFinish(item, fallback) {
  if (item?.surface != null) return item.surface;
  const name = item?.name?.replaceAll('_', ' ') ?? '';
  if (/chainmail|chain coif|ringmail|chain armor|chain armour|kusari/i.test(name)) return 38;
  if (/dragon (?:scale|armour|breastplate|chest|sleeve|arm|glove|hand|leg|neck|helm)|scale mail/i.test(name))
    return 39;
  // Keep the classic finish when a shard supplies only the artwork ID.
  // Nonempty custom labels or an explicit material take precedence.
  if (!name && item?.id) {
    const id = item.id;
    if ((id >= 0x13bb && id <= 0x13c4) || (id >= 0x13e5 && id <= 0x13f2)) return 38;
    if ((id >= 0x2641 && id <= 0x2648) || id === 0x2657 || id === 0x2658) return 39;
  }
  return fallback;
}

function border(r, pt, rows, color, mat = embroidery) {
  r.surface(
    rows.map((t) => [pt(t, 0), pt(t, 1)]),
    color,
    mat,
  );
}
function basted(r, at, n, color) {
  for (let i = 0; i < n; i++) {
    const a = (i + 0.095) / n,
      b = (i + 0.68) / n;
    r.quad(at(a, 0), at(a, 1), at(b, 1), at(b, 0), color, embroidery);
  }
}

// The skirt's bottom and waist are explicitly constrained. The middle of
// the panel can twist, but the collar, belt and feet keep their anchors.
export function drapedSkirt(r, m, c, mat, edge, hem, depth, flutter, swing) {
  if (!tailored(m) || !r.surface) return false;
  const name = (m.gear?.[22] ?? m.gear?.[23])?.name ?? '';
  const festive = /gild|arcane|dress|wedding|noble|royal|gm/i.test(name);
  const kilt = /kilt|short skirt/i.test(name);
  const bottom = Math.max(hem, kilt ? 0.517 : 0.084);
  const now = m.portraitTime ?? 0,
    steps = m.portrait ? 56 : 28;
  const foldCount = kilt ? 13 : 9;
  const trim = festive ? edge : tint(c, 1.58);
  const band = festive ? embroidery : mat;
  const at = (u, t, raise = 0) => {
    const free = 1 - t,
      arc = u + 0.084 * free * sin(4 * t + u) + 0.17 * flutter * t;
    const flute = sin(arc * foldCount + 0.19 * sin(3 * arc) + 0.21 * cos(4 * t));
    const wave = sin(3 * arc + 0.83 * now + 2.1 * t);
    const ridge =
      (flute * 0.017 + 0.004 * cos(arc * 16 - 0.87 * wave) + 0.003 * wave) * free + 0.004 * sin(arc * 7);
    const shade = ridge + raise;
    const width =
      0.18 + (0.162 + (festive ? 0.023 : 0)) * free + (kilt ? -0.052 : 0) * free + 0.008 * cos(6 * t);
    const thick = 0.148 + (depth - 0.151) * free * free + 0.009 * sin(3.71 * t);
    const y =
      bottom + (0.905 - bottom) * t + free * free * (0.011 * flute + 0.007 * wave + 0.038 * swing * cos(arc));
    return [sin(arc) * (width + shade) + flutter * free * free, y, cos(arc) * (thick + shade) - 0.028 * free];
  };
  const rings = m.portrait
    ? [0, 0.013, 0.028, 0.052, 0.086, 0.14, 0.23, 0.33, 0.41, 0.49, 0.59, 0.7, 0.785, 0.84, 0.9, 0.95, 1]
    : [0, 0.038, 0.103, 0.25, 0.49, 0.72, 0.92, 1];
  r.surface(
    rings.map((t) => circle(steps, (u) => at(u, t))),
    c,
    mat,
    true,
  );
  for (const [a, b] of m.portrait
    ? [
        [0, 0.013],
        [0.028, 0.036],
      ]
    : [[0, 0.026]])
    r.surface(
      [a, b].map((t) => circle(steps, (u) => at(u, t, 0.0022))),
      trim,
      band,
      true,
    );
  if (m.portrait) {
    r.surface(
      [0, 0.021].map((t) => circle(steps, (u) => at(u, t, -0.004))),
      tint(c, 0.6),
      mat,
      true,
    );
    for (let i = 0; i < steps; i++) {
      const u = (tau * i) / steps;
      const a = at(u, 0.055, 0.003),
        b = at(u, 0.075, 0.003),
        d = at(u, 0.038, 0.003);
      for (const side of sides)
        r.tri(
          a,
          at(u + side * 0.039, 0.053, 0.003),
          side > 0 ? b : d,
          side > 0 ? trim : tint(trim, 0.78),
          band,
        );
    }
  }
  if (m.gear?.[22])
    for (const side of sides) {
      const seam = (t, w) => at(side * (0.21 - 0.142 * t + w * 0.029), t, 0.006);
      border(r, seam, rings, trim, band);
      if (m.portrait) basted(r, (t, w) => seam(t, 1.67 + 0.27 * w), 42, festive ? thread : tint(c, 0.56));
    }
  return true;
}

export function fittedTorso(r, m, base, cloth, waist, shoulder, metal, refine) {
  if (!tailored(m) || (!refine && !m.portrait) || !r.surface) return false;
  const eq = m.gear ?? {};
  const outer = eq[17] && !/sash|apron/i.test(eq[17].name) ? eq[17] : null;
  const item = eq[22] ?? outer ?? eq[13] ?? eq[5];
  if (!item || cloth === 4) return false;
  const c = item.color ?? base;
  const mat = metalFinish(item, outer && !eq[22] ? 15 : cloth);
  const rigid = mat === 16 || mat === 38 || mat === 39 || (metal && !outer);
  const fitted = rigid || mat === leather;
  const steps = m.portrait ? 36 : 20;
  const skirt = eq[22] || eq[23];
  const waistline = 0.892;
  const rows = [
    [skirt ? 0.872 : 0.762, skirt ? 0.171 : 0.218, skirt ? 0.132 : 0.16, 0],
    [skirt ? 0.879 : 0.815, skirt ? 0.173 : 0.213, skirt ? 0.136 : 0.161, 0.002],
    [skirt ? 0.886 : 0.874, skirt ? waist + 0.03 : 0.207, skirt ? 0.149 : 0.166, 0.001],
    [waistline, skirt ? waist + 0.027 : 0.212, skirt ? 0.15 : 0.169, 0.003],
    [0.945, waist + 0.013, 0.142, 0.002],
    [0.969, waist + 0.012, 0.143, 0.001],
    [1.01, waist, 0.133, 0.003],
    [1.052, waist + 0.002, 0.134, 0.003],
    [1.102, waist + 0.011, 0.136, 0.003],
    [1.154, shoulder - 0.024, 0.147, 0.002],
    [1.189, shoulder - 0.008, 0.151, 0.004],
    [1.238, shoulder + 0.002, 0.16, 0.004],
    [1.276, shoulder + 0.008, 0.154, 0.004],
    [1.312, shoulder + 0.009, 0.148, 0.002],
    [1.353, shoulder - 0.004, 0.127, 0.002],
    [1.382, shoulder * 0.748, 0.106, 0],
    [1.405, 0.093, 0.083, 0],
    [1.413, 0.084, 0.079, 0],
  ];
  if (fitted) {
    // Use the unwrapped circumference for mail. A front projection
    // would stretch a few links across both sides of the chest.
    r.profile(0, 0, 0, rows, c, mat, steps, 1);
    return true;
  }
  const feminine = [184, 186, 401, 606, 667].includes(m.body);
  const at = (i, u, lift = 0) => {
    const j = Math.floor(i),
      row = rows[j],
      b = rows[j + 1] ?? row;
    const [y, rx, rz, offsetZ] = i === j ? row : blend(row, b, i - j);
    const pinch = Math.max(0, 1 - abs(y - 1.034) * 6);
    const breast = Math.max(0, 1 - abs(y - 1.245) * 9);
    const height = Math.max(0, 1 - abs(y - 1.14) * 4.1);
    const crease = sin(u * 8 + cos(y * 10) * 1.3);
    const wrinkle = pinch * (0.006 * sin(y * 88 + sin(u * 3) * 2.1) + 0.003 * cos(y * 139 + u));
    const shade = wrinkle + height * (0.0038 * crease + 0.0016 * cos(14 * u - 19 * y)) + lift;
    const pleat = cos(u) > 0 && feminine ? breast * 0.012 * (1 - cos(6 * u) * 0.27) : 0;
    return [
      (rx + shade) * sin(u),
      y + pinch * 0.005 * sin(u * 4 + i * 0.41),
      (rz + shade + pleat) * cos(u) + offsetZ,
    ];
  };
  r.surface(
    rows.map((_, i) => circle(steps, (u) => at(i, u))),
    c,
    mat,
    true,
  );
  // Darts sit just inside the armholes. Pinning the stitches to the same
  // sampling curve keeps their spacing independent of chest breadth.
  const stations = rows.map((_, i) => i).slice(3, -1);
  for (const s of sides) {
    border(
      r,
      (t, w) => at(t, s * (1.125 + 0.034 * w - 0.024 * cos(t * 0.6)), 0.004),
      stations,
      tint(c, 0.68),
      mat,
    );
    if (m.portrait)
      basted(
        r,
        (t, w) => at(3 + 13 * t, s * (1.071 + 0.018 * w - 0.024 * cos(t * 7.8 + 1.8)), 0.004),
        31,
        tint(c, 1.54),
      );
  }
  return true;
}

export function fittedApron(r, m, apron, hide, cloth, refine) {
  if (!tailored(m) || (!refine && !m.portrait) || !r.surface) return false;
  const c = apron.color ?? hide;
  const mat = apron.surface ?? (/leath/i.test(apron.name) ? leather : cloth === 16 ? leather : 15);
  const stride = abs(m.stride ?? 0);
  const at = (u, t, d = 0) => {
    const hang = Math.max(0, 1 - 2 * t);
    const y = 0.526 + 0.814 * t + 0.024 * hang * (u * u + stride * 2.7);
    const distance = 0.204 + hang * (0.034 + stride * 0.61);
    const fold = sin(u * 11 + 3 * t) * (0.004 + 0.008 * hang);
    return [u * (0.192 - 0.086 * t + 0.013 * hang), y, d + distance + fold - u * u * (0.037 + t * 0.011)];
  };
  const rows = m.portrait ? 14 : 7,
    steps = m.portrait ? 20 : 10;
  r.surface(
    across(rows, (t) => across(steps, (v) => at(v * 2 - 1, t))),
    c,
    mat,
  );
  const visible = tint(c, 1.34);
  for (const s of sides) {
    border(
      r,
      (t, w) => at(s * (0.927 + 0.067 * w), t, 0.0025),
      across(rows, (t) => t),
      visible,
      mat,
    );
    if (m.portrait) basted(r, (t, w) => at(s * (0.937 + 0.021 * w), t, 0.005), 39, thread);
    r.link(at(s * 0.855, 0.993), [s * 0.131, 1.397, 0.081], 0.01, 0.012, c, leather, 6);
  }
  r.surface(
    [0.201, 0.233, 0.333, 0.37].map((t) => across(steps, (u) => at(u * 1.14 - 0.57, t, 0.008))),
    tint(c, 0.82),
    mat,
  );
  border(
    r,
    (t, w) => at(t * 1.14 - 0.57, 0.354 + 0.016 * w, 0.011),
    across(steps, (t) => t),
    visible,
    mat,
  );
  return true;
}

// Keep the shoulder clasps still. Unequal pleat spacing prevents a stiff
// accordion silhouette when seen from the side or directly from behind.
export function flowingCape(r, m, pose, c, mat) {
  if (!tailored(m) || !r.surface) return false;
  const steps = m.portrait ? 48 : 24;
  const rows = m.portrait ? 24 : 11;
  const speed = m.drag ?? Math.min(1, abs(pose.step) * 3.215);
  const wave = m.drape ?? pose.step * 0.33 + pose.wave * 0.037 + pose.lift * 0.414;
  const lag = m.pleat ?? 0;
  const plate = /plate|metal|dragon/i.test(m.gear?.[19]?.name);
  const extent = m.sitting || m.seating != null ? 0.78 : m.mounted ? 0.973 : 1.161;
  const time = m.portraitTime ?? 0;
  const at = (u, t, raise = 0) => {
    const edge = abs(u),
      free = t * t;
    // Both inputs are filtered by the stride spring. The slower response
    // reaches the hem last and turns the outside pleats into the slipstream.
    const sweep = wave + lag * free;
    const roll = t * (sweep * u + lag * sin(5 * t - u * 2.2));
    const drift = 0.016 * sin(time * 1.41 + 4 * t + u * 1.6) + sweep;
    const vertical = 0.29 * sin(t * 4 + u * 3) + 0.49 * sin(2 * u - sweep * t) + 2.1 * roll;
    const gathers =
      sin(u * 18 + vertical) + 0.47 * sin(9 * u + vertical * 1.43) + 0.146 * cos(u * 34 + 0.86 * t);
    const fold = (0.012 + 0.022 * t) * gathers;
    const y =
      1.394 -
      (1 - t) * (0.03 * edge * edge + 0.022 * (1 - edge) * (1 - edge)) -
      t * extent +
      edge * t * 0.117 +
      free * (0.021 * gathers + 0.139 * speed + 0.017 * sin(u * 6 + time * 0.7) + 0.28 * roll);
    const x = u * (0.211 + 0.169 * t + 0.022 * sin(4 * t)) + free * (drift + 0.008 * sin(u * 2.7));
    const z =
      -0.208 -
      0.17 * t +
      0.093 * edge * edge -
      fold -
      0.29 * speed * free +
      (0.51 * roll + 0.29 * lag) * free -
      0.558 * (m.mounted ? t : 0) +
      0.036 * drift * free -
      raise;
    return [x, y, z];
  };
  r.surface(
    across(rows, (t) => across(steps, (v) => at(v * 2 - 1, t))),
    c,
    mat,
  );
  const trim = tint(c, 1.42);
  // The fabric rolls over the nape into the shoulder returns. Attach
  // every upper edge to the same point to keep the back closed on turns.
  const collar = (u, v) => {
    const root = at(u, 0);
    const inner = [0.184 * u, 1.431 - 0.043 * u * u, -0.088 + 0.036 * u * u];
    const q = blend(root, inner, v);
    q[1] += 0.019 * sin(Math.PI * v);
    return q;
  };
  const fold = (t) => across(steps, (v) => collar(v * 2 - 1, t));
  r.surface([0, 0.31, 0.58, 0.86, 1].map(fold), c, mat);
  r.surface(
    [0.831, 0.889].map((t) => fold(t).map((p) => offset(p, 0, 0.002, 0))),
    trim,
    embroidery,
  );
  const along = across(rows, (t) => t);
  for (const s of sides) {
    const seam = (t, w) => at(s * (1 - 0.058 * w), t, 0.0027);
    border(r, seam, along, trim, mat);
    border(r, (t, w) => seam(t, 0.56 + 0.187 * w), along, bronze);
    if (m.portrait) basted(r, (t, w) => at(s * (0.971 + 0.009 * w), t, 0.004), 49, thread);
    // Broad shoulder wrap with a folded return on the lined edge.
    const yoke = (v, u) => {
      const q = at(s * (1 - v * 0.67), 0);
      const p = blend(q, [s * (0.189 - 0.097 * v), 1.335 + v * 0.046, 0.131], u);
      p[1] += sin(u * Math.PI) * (0.057 + 0.02 * v + (plate ? 0.009 : 0)) - 0.011 * u * (1 - v);
      p[0] += s * sin(u * Math.PI) * 0.016;
      return p;
    };
    r.surface(
      across(10, (u) => across(6, (v) => yoke(v, u))),
      c,
      mat,
    );
    // Roll the outer edge under the yoke to meet the shoulder padding.
    r.surface(
      across(10, (u) => {
        const p = yoke(0, u);
        const roll = sin(u * Math.PI);
        return [p, offset(p, -s * 0.014 * roll, -0.024 * roll, 0)];
      }),
      tint(c, 0.72),
      mat,
    );
    border(
      r,
      (t, w) => offset(yoke(0.925 + w * 0.046, t), 0, 0.003, 0),
      across(10, (v) => v),
      bronze,
    );
    if (m.portrait) basted(r, (t, w) => offset(yoke(0.042 + w * 0.021, t), 0, 0.003, 0), 22, thread);
  }
  for (const [a, b, color] of [
    [0.989, 1, bronze],
    [0.966, 0.971, trim],
  ]) {
    r.surface(
      [a, b].map((t) => across(steps, (u) => at(2 * u - 1, t, 0.004))),
      color,
      embroidery,
    );
  }
  if (m.portrait) {
    const stitch = (u, t, d = 0.005) => at(u, t, d);
    for (let i = 0; i < 24; i++) {
      const u = (i + 0.5) / 12 - 1;
      for (const side of sides) {
        const centre = stitch(u, 0.946);
        r.tri(
          centre,
          stitch(u + side * 0.029, 0.956),
          stitch(u, 0.929),
          side > 0 ? thread : bronze,
          embroidery,
        );
        r.tri(
          centre,
          stitch(u + side * 0.029, 0.956),
          stitch(u, 0.963),
          side > 0 ? bronze : thread,
          embroidery,
        );
      }
    }
  }
  return true;
}
