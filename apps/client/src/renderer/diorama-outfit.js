// Joint-local dress details shared by the field actor and portraits.
// Never infer jewelry from armour colour. Classic ring, talisman, wrist
// and ear slots occupy distinct points on the rig.
import { tint } from './diorama-craft.js';
import { metalFinish, tailored } from './diorama-couture.js';
import { forgedYoke, pendant, setStone } from './diorama-filigree.js';
import { shapedHeadwear } from './diorama-headgear.js';
import { headwearType } from './diorama-hair-styles.js';
import { tailoredCap, foldedLapel, garmentYoke } from './diorama-tailoring.js';
import { drawHeadOverride } from './diorama-hand-model.js';

const sides = [-1, 1];
const bronze = 0xc19a55,
  ivory = 0xded1af,
  leather = 0x5e3d26,
  iron = 0x788087;
const metal = /plate|chain|ringmail|metal|iron|bronze|steel/;
const platePieces = new Set([
  0x1410, 0x1417, 0x1414, 0x1418, 0x13eb, 0x13f2, 0x13e9, 0x13ea, 0x13ee, 0x13ef, 0x2b6a, 0x3161, 0x2b6c,
  0x3163,
]);
export function armMetal(item) {
  return (
    !!item &&
    (platePieces.has(item.id) ||
      metal.test(item.name?.toLowerCase() ?? '') ||
      /kote|haramaki|samurai armor/i.test(item.name))
  );
}
const hide = /leath|hide|stud/;
// This is an internal shader finish. Explicit catalogue finishes always win.
export const LEATHER = 37;
export function wearSurface(item, fallback = 15) {
  if (!item) return fallback;
  return item.surface ?? (hide.test(label(item)) ? LEATHER : armMetal(item) ? 16 : fallback);
}
const jewelColors = [0x4ea2a4, 0xa64039, 0x5388cb, 0x8065a2, 0x57ae70];
const label = (item) => item?.name?.toLowerCase() ?? '';
const jewel = (item) => jewelColors[(item?.id ?? 0) % jewelColors.length];
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export function fabric(item, fallback) {
  if (item?.color != null) return item.color;
  const n = label(item);
  if (n.includes('bone')) return ivory;
  if (n.includes('dragon')) return 0x8c4b39;
  if (n.includes('bronze')) return 0xa57748;
  if (n.includes('straw')) return 0xb7904c;
  if (n.includes('shroud')) return 0x55535a;
  if (hide.test(n)) return leather;
  if (metal.test(n) || platePieces.has(item?.id)) return iron;
  return fallback;
}

function gem({ tri }, x, y, z, w, c) {
  const above = [x, y + w * 1.29, z],
    below = [x, y - w * 1.31, z],
    center = [x, y, z + w * 0.68];
  for (const s of sides) {
    const p = [x + w * s, y, z];
    tri(above, p, center, tint(c, s > 0 ? 1.52 : 1.04), 31);
    tri(below, p, center, tint(c, s > 0 ? 0.98 : 0.66), 31);
  }
}

export function wristWear(r, m, side, wrist, palm, elbow, detailed, mode = 'grip') {
  const { link, tri } = r;
  if (!detailed || m.ghost) return;
  const item = m.gear?.[side > 0 ? 8 : 14];
  if (!item) return;
  const c = item.color ?? bronze;
  if (side < 0) {
    link(mix(wrist, elbow, 0.038), mix(wrist, elbow, 0.147), 0.059, 0.064, c, 16, 8);
    const [x, y, z] = mix(wrist, elbow, 0.091);
    if ((m.portrait || m.avatarLod === 2) && !m.bindSkin) {
      for (const t of [0.038, 0.138])
        link(mix(wrist, elbow, t), mix(wrist, elbow, t + 0.012), 0.065, 0.065, tint(c, 1.35), 16, 16);
      setStone(r, [x + side * 0.024, y, z + 0.055], 0.016, c, jewel(item), m.portrait);
      return;
    }
    gem({ tri }, x + side * 0.034, y, z + 0.053, 0.014, jewel(item));
  } else {
    const [x, y, z] = palm;
    const [a, b] =
      mode === 'cast'
        ? [
            [x + 0.007, y + 0.017, z + 0.041],
            [x + 0.008, y + 0.023, z + 0.055],
          ]
        : mode === 'rest'
          ? [
              [x, y - 0.04, z - 0.007],
              [x - 0.002, y - 0.054, z - 0.005],
            ]
          : [
              [x + 0.024, y - 0.014, z + 0.022],
              [x + 0.011, y - 0.014, z + 0.03],
            ];
    link(a, b, 0.016, 0.016, c, 16, m.portrait ? 14 : 7);
    const mid = mix(a, b, 0.5);
    if (m.portrait && !m.bindSkin) {
      setStone(
        r,
        [mid[0] + 0.006, mid[1] + (mode === 'cast' ? 0.013 : 0), mid[2] + (mode === 'cast' ? 0 : 0.014)],
        0.008,
        c,
        jewel(item),
        true,
      );
      return;
    }
    gem(
      { tri },
      mid[0] + 0.006,
      mid[1] + (mode === 'cast' ? 0.013 : 0),
      mid[2] + (mode === 'cast' ? 0 : 0.014),
      0.008,
      jewel(item),
    );
  }
}

export function shoulderWear(r, m, side, arm, base, edge, hideColor, cloth, isMetal, near, elbow) {
  const sleeve = m.gear?.[22] ?? m.gear?.[19];
  const n = label(sleeve ?? m.gear?.[13]);
  const solid = sleeve ? armMetal(sleeve) : isMetal;
  const c = cloth === 4 ? base : fabric(sleeve, tint(base, solid ? 1.175 : 1.095));
  const outer = sleeve ?? m.gear?.[13] ?? m.gear?.[5];
  let mat =
    cloth === 4
      ? 4
      : m.bindSkin
        ? (outer?.surface ?? (solid ? 16 : 15))
        : wearSurface(outer, solid ? 16 : 15);
  const ornate = tailored(m) && near && cloth !== 4;
  if (ornate) mat = metalFinish(outer, mat);
  const scale = solid ? 1.03 : hide.test(n) ? 0.911 : 0.856;
  const plain = !sleeve && !m.gear?.[5] && !m.gear?.[13] && !m.gear?.[22];
  const trim = solid ? edge : hide.test(n) ? hideColor : tint(c, 0.67);
  const x = arm + side * (solid ? 0.007 : 0);
  const drift = elbow ? (elbow[2] - 0.016) * 0.154 : 0;
  if (!near || plain || m.mounted || cloth === 4) {
    // The simplified cap and the plated shoulder share the same crown.
    r.profile(
      x,
      0,
      0,
      [
        [1.262, 0.109 * scale, 0.121 * scale, drift],
        [1.366, 0.103 * scale, 0.106 * scale, 0.001],
        [1.412, 0, 0, 0, -0.027 * side],
      ],
      c,
      mat,
      6,
    );
    if (!plain && near)
      r.taper(
        x,
        1.255,
        drift,
        0.112 * scale,
        0.123 * scale,
        0.11 * scale,
        0.122 * scale,
        0.017,
        trim,
        mat,
        6,
        0,
        0,
        0,
      );
    return;
  }
  // The convex shell sits on the shoulder. Only the lower lames move
  // with the upper arm, keeping the seam tucked under the cape clasp.
  const soft = !solid && m.detailTier >= 2 && !m.bindSkin && !hide.test(n);
  if ((solid || mat === 39) && elbow && ornate) {
    forgedYoke(r, m, side, arm, elbow, c, mat);
    return;
  }
  if (!solid && elbow && m.detailTier >= 2 && !m.bindSkin && mat !== 39) {
    garmentYoke(r, side, arm, elbow, c, mat, m.portrait);
    return;
  }
  r.profile(
    x,
    0,
    0,
    [
      [1.252, 0.111 * scale, 0.117 * scale, drift],
      [1.3, (soft ? 0.112 : 0.127) * scale, (soft ? 0.121 : 0.138) * scale, drift * 0.58],
      [soft ? 1.341 : 1.362, 0.114 * scale, 0.121 * scale, drift * 0.23, soft ? -0.009 * side : 0],
      [soft ? 1.377 : 1.399, 0.079 * scale, 0.084 * scale, 0, (soft ? -0.029 : -0.016) * side],
      [soft ? 1.394 : 1.414, 0.041 * scale, 0.047 * scale, 0, (soft ? -0.048 : -0.022) * side],
      [soft ? 1.405 : 1.421, 0, 0, 0, (soft ? -0.081 : -0.026) * side],
    ],
    c,
    mat,
    m.portrait ? 22 : soft ? 12 : 8,
  );
  r.taper(
    x,
    1.265,
    drift * 0.81,
    0.121 * scale,
    0.131 * scale,
    0.126 * scale,
    0.136 * scale,
    0.014,
    trim,
    solid ? 16 : mat,
    8,
    0,
    -0.13 * drift,
    0,
  );
  if (solid && elbow) {
    const start = [arm, 1.339, 0];
    const along = (t) => mix(start, elbow, t);
    r.sweep(
      [
        [along(0.52), 0.099],
        [along(0.37), 0.108],
        [along(0.19), 0.099],
      ],
      [1, 0, 0],
      tint(c, 0.82),
      mat,
      m.portrait ? 16 : 7,
    );
    r.link(along(0.535), along(0.486), 0.101, 0.104, trim, 16, 7);
    for (const s of sides) gem(r, x + 0.066 * s, 1.302, drift * 0.58 + 0.107, 0.009, bronze);
  }
  if (/stud|ringmail|chain/.test(n)) {
    for (let i = -1; i <= 1; i++)
      gem(r, x + i * 0.052, 1.326, drift * 0.48 + 0.126 * scale - 0.012 * Math.abs(i), 0.011, bronze);
  } else if (solid || /bone|dragon|stone|armor|kote|haramaki|paldrons/.test(n)) {
    for (const s of sides) {
      const point = [x + s * 0.054, 1.33, 0.115 * scale + drift * 0.44];
      const tip = [x, 1.368, 0.11 * scale + drift * 0.22];
      const base = [x, 1.287, 0.132 * scale + drift * 0.66];
      const ridge = [x, 1.33, 0.148 * scale + drift * 0.45];
      r.tri(tip, point, ridge, trim, 16);
      r.tri(point, base, ridge, tint(trim, 0.84), 16);
      r.tri(
        mix(tip, ridge, 0.29),
        mix(point, ridge, 0.36),
        mix(ridge, [x, 1.337, 0.153 * scale + drift * 0.4], 0.65),
        tint(c, 0.6),
        16,
      );
    }
  } else if (sleeve) {
    // Strips of piping on cloth and light-hide sleeves. Their outside
    // seam moves with the arm and remains visible under the cloak hem.
    const fold = tint(c, 1.34);
    r.tri(
      [arm + side * 0.095, 1.289, 0.051],
      [arm + side * 0.014, 1.299, 0.121],
      [arm + side * 0.067, 1.357, 0.099],
      fold,
      15,
    );
    r.tri(
      [arm + side * 0.095, 1.289, 0.051],
      [arm + side * 0.078, 1.361, 0.016],
      [arm + side * 0.067, 1.357, 0.099],
      tint(c, 0.73),
      15,
    );
  }
}

function spectacles({ quad, link }, color) {
  link([-0.011, 1.604, 0.138], [0.011, 1.604, 0.138], 0.003, 0.003, color, 16, 3);
  for (const s of sides) {
    const at = (i, t) => [
      s * (0.039 + Math.cos(i) * 0.031 * t),
      1.598 + Math.sin(i) * 0.023 * t,
      0.131 - 0.012 * Math.cos(i),
    ];
    for (let j = 0; j < 10; j++) {
      const a = (j * Math.PI) / 5,
        b = ((j + 1) * Math.PI) / 5;
      quad(at(a, 1), at(a, 0.84), at(b, 0.84), at(b, 1), color, 16);
    }
    link([s * 0.069, 1.599, 0.119], [s * 0.108, 1.589, 0], 0.004, 0.003, color, 16, 4);
  }
}

export function neckWear(r, m, base, edge, cloth, detailed) {
  const eq = m.gear ?? {},
    neck = eq[10],
    ears = eq[18];
  const collar = /gorget|collar|mempo|neck_/.test(label(neck));
  const c = collar ? fabric(neck, edge) : tint(base, 0.68);
  const mat = collar ? wearSurface(neck, cloth) : (neck?.surface ?? cloth);
  const upper = eq[22] ?? eq[13] ?? eq[17] ?? eq[5];
  if (detailed && tailored(m) && (collar || upper) && cloth !== 4) {
    const rigid = collar || mat === 16;
    const leather = mat === LEATHER;
    const material = collar ? mat : metalFinish(upper, mat);
    const top = rigid ? 1.451 : 1.425;
    const n = m.portrait ? 28 : 16;
    r.profile(
      0,
      0,
      0,
      [
        [1.341, 0.158, 0.134],
        [1.362, 0.154, 0.133],
        [1.387, 0.128, 0.116],
        [1.4, 0.109, 0.102],
        [top - 0.008, 0.095, 0.09],
        [top, 0.093, 0.092],
      ],
      c,
      material,
      n,
    );
    r.profile(
      0,
      0,
      0,
      [
        [1.355, 0.159, 0.137],
        [1.368, 0.152, 0.135],
      ],
      leather ? tint(c, 1.44) : tint(base, 1.14),
      rigid ? 16 : material,
      n,
    );
    r.profile(
      0,
      0,
      0,
      [
        [top - 0.006, 0.097, 0.094],
        [top, 0.095, 0.094],
        [top + 0.003, 0.088, 0.09],
      ],
      rigid ? edge : tint(c, 1.57),
      rigid ? 16 : material,
      n,
    );
    if (leather) {
      for (const s of sides) {
        // A flat inset follows the collar between the upper and lower
        // bindings. A straight tube pokes through the lower trim.
        const inset = [
          [1.368, 0.034, 0.131],
          [1.387, 0.031, 0.116],
          [1.4, 0.029, 0.102],
          [top - 0.008, 0.026, 0.09],
        ];
        r.surface(
          inset.map(([h, x, z]) => [
            [s * (x - 0.003), h, z + 0.001],
            [s * (x + 0.003), h, z - 0.001],
          ]),
          tint(c, 0.66),
          LEATHER,
        );
        r.oval(s * 0.013, 1.388, 0.117, 0.006, 0.007, 0.006, edge, 16, 6);
      }
    }
  } else if (collar || !m.avatarLod || upper)
    r.taper(0, 1.363, 0, 0.172, 0.137, 0.098, 0.094, 0.084, c, mat, 8);
  if (m.ghost || cloth === 4) return;
  if (collar && !tailored(m))
    r.taper(0, 1.438, 0, 0.11, 0.098, 0.093, 0.091, 0.034, tint(c, 1.21), mat, 8, 0, 0, 0);
  if (!detailed) return;
  waistWear(r, eq, edge, base, m);
  if (ears) {
    if (label(ears).includes('glasses')) spectacles(r, ears.color ?? edge);
    else
      for (const s of sides) {
        r.link([s * 0.101, 1.572, 0.017], [s * 0.108, 1.526, 0.023], 0.007, 0.005, ears.color ?? edge, 16, 4);
        if (m.portrait && !m.bindSkin)
          setStone(r, [s * 0.108, 1.515, 0.027], 0.014, ears.color ?? edge, jewel(ears), true);
        else gem(r, s * 0.108, 1.515, 0.027, 0.014, jewel(ears));
      }
  }
  if (neck && !collar && tailored(m)) pendant(r, m, neck.color ?? edge, jewel(neck));
  else if (neck && !collar) {
    for (const s of sides) {
      const p = [s * 0.089, 1.353, 0.132];
      r.link([s * 0.084, 1.417, 0.073], p, 0.007, 0.008, neck.color ?? edge, neck.surface ?? 16, 4);
      r.link(p, [0, 1.255, 0.207], 0.008, 0.006, neck.color ?? edge, neck.surface ?? 16, 4);
    }
    gem(r, 0, 1.241, 0.212, 0.035, neck.color ?? edge);
    gem(r, 0, 1.241, 0.224, 0.023, jewel(neck));
  }
  if (eq[9]) {
    const p = [0.107, 1.14, 0.151];
    r.link([0.081, 1.184, 0.175], p, 0.006, 0.006, edge, 16, 4);
    gem(r, ...p, 0.039, eq[9].color ?? edge);
    gem(r, 0.107, 1.14, 0.167, 0.021, jewel(eq[9]));
  }
}
function waistWear(r, eq, edge, base, m) {
  const { taper, quad, tri } = r;
  const belt = eq[12],
    outer = label(eq[17]),
    robe = label(eq[22]);
  // Select visible plackets by layer, even when the item carries no hue.
  // Covered underclothes must not bleed through a robe or breastplate.
  if (!eq[22]) {
    const coat = eq[17] && !/sash|apron/.test(outer);
    if (coat || (!eq[13] && eq[5])) {
      const top = coat ? eq[17] : eq[5];
      const name = label(top);
      const formal = /fancy|formal|tux|wedding/.test(name);
      const strap = /harness|amazon/.test(name);
      const c = fabric(top, base);
      const trim = formal ? ivory : coat ? edge : tint(c, 1.42);
      const fitted = m.detailTier >= 2 && !m.bindSkin;
      if (coat) {
        const long = /surcoat|tunic|baori/.test(name);
        const y = long ? 0.57 : 0.742;
        if (fitted && !m.mounted && !m.sitting) {
          const travel = Math.min(0.229, Math.abs(m.stride ?? 0) * 0.43 + Math.abs(m.lift ?? 0) * 0.74);
          const flare = (long ? 0.214 : 0.185) + travel * 0.71;
          const forward = 0.012 + travel * 0.36;
          const side = (m.drape ?? 0) * 0.124;
          r.profile(
            0,
            0,
            0,
            [
              [y, 0.259, flare, forward, side],
              [y + 0.058, 0.248, flare - 0.007, forward, side * 0.813],
              [0.846, 0.226, 0.173, 0.007, 0],
              [0.91, 0.198, 0.149],
            ],
            c,
            top.surface ?? 15,
            14,
          );
          r.profile(
            0,
            0,
            0,
            [
              [y, 0.261, flare + 0.004, forward, side],
              [y + 0.023, 0.258, flare + 0.003, forward, side * 0.93],
            ],
            trim,
            15,
            14,
          );
        } else {
          taper(0, y, -0.009, 0.255, 0.189, 0.215, 0.165, 0.91 - y, c, top.surface ?? 15, 10, 0, 0, 0);
          taper(0, y, -0.009, 0.257, 0.193, 0.256, 0.192, 0.03, trim, 15, 10, 0, 0, 0);
        }
      }
      const rolled = fitted && !strap && m.detailTier === 3;
      if (rolled) foldedLapel(r, c, trim, edge, formal);
      for (const s of sides) {
        const a = [s * 0.061, 1.439, fitted ? 0.105 : 0.093],
          b = [s * 0.153, 1.369, fitted ? 0.129 : 0.107];
        const d = [s * 0.028, 1.273, fitted ? 0.179 : 0.171];
        if (!rolled) {
          tri(a, b, d, trim, 15);
          tri(a, d, [0, 1.374, fitted ? 0.152 : 0.137], tint(trim, 0.736), 15);
        }
        if (strap) r.link(b, [s * 0.132, 0.963, 0.119], 0.023, 0.021, leather, 15, 5);
        if (formal)
          for (let i = 0; i < 5; i++) {
            const y = 1.316 - i * 0.028;
            tri([0, y, 0.172], [s * (0.059 - 0.007 * i), y, 0.164], [0, y - 0.048, 0.185], ivory, 15);
          }
      }
      if (!strap && !rolled)
        for (let i = 0; i < 4; i++) gem(r, 0, 1.24 - i * 0.061, 0.169 - i * 0.008, 0.009, edge);
    } else if (eq[13] && !/stud|plate|chain|ringmail|metal|bone|dragon|leather/.test(label(eq[13]))) {
      const n = label(eq[13]);
      const trim = /stone/.test(n) ? 0xa1a3a6 : /ninja/.test(n) ? leather : edge;
      for (const s of sides) {
        const a = [s * 0.15, 1.353, 0.117],
          b = [s * 0.17, 1.173, 0.107],
          d = [0, 1.238, 0.194];
        tri(a, b, d, tint(base, 1.21), 15);
        tri(d, b, [s * 0.059, 1.032, 0.142], tint(base, 0.78), 15);
        r.link(a, d, 0.011, 0.007, trim, 16, 4);
        tri(d, [s * 0.059, 1.032, 0.142], [0, 1.057, 0.148], tint(base, 1.082), 15);
      }
      gem(r, 0, 1.238, 0.195, 0.027, trim);
    }
  }
  if (belt) {
    const c = fabric(belt, leather),
      apron = label(belt).includes('apron');
    const mat = wearSurface(belt, /belt/.test(label(belt)) ? LEATHER : 15);
    taper(0, 0.876, 0, 0.216, 0.17, 0.203, 0.167, 0.087, c, mat, 11, 0, 0, 0);
    if (apron) {
      quad(
        [-0.163, 0.884, 0.162],
        [0.163, 0.884, 0.162],
        [0.206, 0.497, 0.206],
        [-0.206, 0.497, 0.206],
        c,
        15,
      );
      quad(
        [-0.107, 0.761, 0.194],
        [0.107, 0.761, 0.194],
        [0.104, 0.652, 0.211],
        [-0.104, 0.652, 0.211],
        tint(c, 0.84),
        15,
      );
    }
    gem(r, 0, 0.917, 0.184, 0.04, edge);
    gem(r, 0, 0.917, 0.202, 0.022, jewel(belt));
    for (const s of sides)
      for (let i = 1; i <= 3; i++) gem(r, s * 0.046 * i, 0.917, 0.169 - i * i * 0.0044, 0.009, edge);
  }
  if (outer.includes('sash')) {
    const c = eq[17].color ?? 0xa24739;
    // Follow the chest rather than cutting diagonally through the armour.
    const row = [
      [-0.157, 1.396, 0.107],
      [-0.074, 1.298, 0.184],
      [0, 1.213, 0.219],
      [0.083, 1.081, 0.177],
      [0.151, 0.949, 0.135],
    ];
    for (let i = 1; i < row.length; i++) {
      const a = row[i - 1],
        b = row[i];
      const q = ([x, y, z], w) => [x + w, y + 0.641 * w, z + 0.002];
      quad(q(a, -0.047), q(a, 0.047), q(b, 0.047), q(b, -0.047), c, eq[17].surface ?? 15);
      quad(q(a, 0.035), q(a, 0.041), q(b, 0.041), q(b, 0.035), edge, 16);
    }
    gem(r, -0.11, 1.343, 0.159, 0.033, edge);
  }
  if (robe) {
    const gilt = /gild|arcane|gm/.test(robe);
    const trim = gilt ? edge : tint(base, 1.37);
    for (const s of sides) {
      const a = [s * 0.131, 1.411, 0.081],
        b = [s * 0.092, 1.319, 0.153],
        d = [0, 1.206, 0.168];
      tri(a, b, d, tint(base, 0.68), eq[22].surface ?? 15);
      tri([s * 0.064, 1.418, 0.108], a, b, trim, 15);
      quad(b, [s * 0.067, 1.337, 0.159], [0, 1.248, 0.176], d, trim, 15);
      if (/kimono|dress/.test(robe))
        quad(d, [0, 1.232, 0.179], [s * 0.139, 1.057, 0.103], [s * 0.132, 1.031, 0.113], trim, 15);
    }
    if (gilt) for (let j = 0; j < 4; j++) gem(r, 0, 1.188 - 0.045 * j, 0.16 - 0.009 * j, 0.013, trim);
  }
}

export function hatType(item) {
  // Ground items use these families for their placement height.
  const shape = headwearType(item);
  if (shape === 'veil' || shape === 'hood') return 'closed';
  if (shape === 'pelt') return 'mask';
  return shape;
}

// An open cowl follows the head joint. Its cheeks stop short of the beard,
// while the lining closes the gap behind full-face masks at oblique angles.
function cowl(r, hat, shape, color, detail) {
  const veil = shape === 'veil';
  const mat = wearSurface(hat);
  const n = detail ? 20 : 8;
  const c = shape === 'mask' ? tint(color, 0.57) : color;
  const rows = [
    [1.451, 0.14, 0.138, -0.024, 0.84],
    [1.501, 0.133, 0.151, -0.016, 0.83],
    [1.592, 0.133, 0.177, -0.013, 0.75],
    [1.636, 0.135, 0.18, -0.012, 0.6],
    [1.653, 0.135, 0.18, -0.012, 0.37],
    [1.667, 0.133, 0.18, -0.011, 0],
    [1.716, 0.12, 0.164, -0.022, 0],
    [1.763, 0.086, 0.121, -0.034, 0],
    [1.786, 0.044, 0.058, -0.043, 0],
  ];
  const point = ([y, w, d, z, gap], t) => {
    const a = gap + t * 2 * (Math.PI - gap);
    return [w * Math.sin(a), y, z + d * Math.cos(a)];
  };
  const cloth = rows.map((row) => Array.from({ length: n + 1 }, (_, i) => point(row, i / n)));
  r.surface(cloth, c, mat);
  const rim = cloth.at(-1),
    peak = [0, 1.79, -0.047];
  for (let i = 0; i < n; i++) r.tri(rim[i], rim[i + 1], peak, c, mat);
  if (detail && shape !== 'mask') {
    for (const i of [0, n])
      r.sweep(
        cloth.slice(0, 6).map((row) => [row[i], 0.006]),
        [0, 0, 1],
        tint(c, 1.24),
        mat,
        5,
      );
  }
  if (veil) {
    const band = (y, depth) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const u = (i / n - 0.5) * 2;
        return [u * 0.105, y - 0.022 * u * u, depth - 0.081 * u * u];
      });
    r.surface([band(1.465, 0.136), band(1.5, 0.151), band(1.54, 0.158), band(1.573, 0.176)], c, mat);
    r.surface([band(1.56, 0.174), band(1.573, 0.179)], tint(c, 1.23), mat);
  } else if (shape === 'pelt') {
    const deer = hat.id === 0x1547 || hat.id === 0x1548 || /deer/.test(label(hat));
    const fox = hat.id === 0xa42b || hat.id === 0xa42c || /kitsune/.test(label(hat));
    const feather = hat.id === 0x26a1 || hat.id === 0x26a2 || /feather/.test(label(hat));
    for (const s of sides) {
      if (deer) {
        const fork = [s * 0.163, 1.872, -0.042];
        r.link([s * 0.077, 1.742, 0], fork, 0.021, 0.014, ivory, 0);
        r.link(fork, [s * 0.132, 2.013, -0.072], 0.014, 0, ivory, 0);
        r.link(fork, [s * 0.216, 1.971, 0.003], 0.012, 0, ivory, 0);
      } else if (feather) {
        for (let i = 0; i < 4; i++)
          r.link([s * 0.081, 1.71, 0], [s * (0.051 + i * 0.039), 1.913 - i * 0.05, -0.078], 0.027, 0, c, mat);
      } else if (fox) {
        r.link([s * 0.071, 1.733, 0], [s * 0.119, 1.887, -0.042], 0.052, 0, c, mat);
      } else r.oval(s * 0.094, 1.752, 0, 0.037, 0.043, 0.028, c, mat, detail ? 8 : 5);
    }
    if (!feather) {
      r.oval(0, 1.688, 0.151, 0.055, 0.032, 0.056, tint(c, 1.17), mat, detail ? 9 : 5);
      r.oval(0, 1.69, 0.204, 0.021, 0.013, 0.011, 0x271c19, 0, detail ? 7 : 4);
    }
  }
}

export function headWear(r, m, hat, base, edge, hideColor, cloth, detailed, stone) {
  if (!stone && drawHeadOverride(r, hat)) return true;
  const k = stone ? 'helmet' : headwearType(hat);
  if (k === 'none') return;
  const c = stone ? hideColor : fabric(hat, /helmet|winged|horned|closed/.test(k) ? iron : base);
  if (k === 'hood' || k === 'veil' || k === 'pelt' || k === 'mask') {
    cowl(r, hat, k, c, detailed && !!m);
    if (k !== 'mask') return;
  }
  if (!stone && detailed && shapedHeadwear(r, m, k, hat, c, edge)) return;
  const n = detailed ? 10 : 6;
  const { taper, tri, quad, link } = r;
  if (k === 'cap' && m?.detailTier >= 2 && detailed && !m.bindSkin) {
    const mat = hat.id === 0x1db9 || hat.id === 0x1dba ? LEATHER : wearSurface(hat);
    return tailoredCap(
      r,
      mat,
      mat === LEATHER ? (hat.color ?? hideColor) : c,
      edge,
      mat === LEATHER,
      m.portrait,
    );
  }
  if (k === 'glasses') return spectacles(r, hat.color ?? edge);
  if (k === 'circlet') {
    const metal = hat.color ?? edge;
    taper(0, 1.635, -0.009, 0.115, 0.15, 0.114, 0.149, 0.024, metal, 16, n, 0, 0, 0);
    for (let i = -2; i <= 2; i++) {
      const h = i * 0.041;
      const p = 0.14 - Math.abs(i) * 0.016;
      tri([h - 0.022, 1.644, p], [h + 0.022, 1.644, p], [h, 1.695 - Math.abs(i) * 0.012, p], metal, 16);
      gem(r, h, 1.649, p + 0.003, 0.013, i ? ivory : jewel(hat));
    }
    return;
  }
  if (k === 'mask') {
    const long = hat.id === 0x141b || hat.id === 0x141c || /orc/.test(label(hat));
    for (const s of sides) {
      const a = [s * 0.102, 1.63, 0.066],
        b = [s * 0.087, 1.544, 0.09];
      quad(a, [0, 1.675, 0.147], [0, 1.624, 0.153], [s * 0.053, 1.608, 0.131], c, 15);
      tri(a, [s * 0.153, 1.786, -0.056], [s * 0.037, 1.664, 0.123], c, 15);
      quad(b, [s * 0.106, 1.593, 0.067], [0, 1.561, 0.167], [0, 1.481, 0.16], c, 15);
      tri(b, [0, 1.562, long ? 0.235 : 0.183], [0, 1.493, 0.153], tint(c, 1.31), 15);
      link(b, [s * 0.036, 1.441, 0.16], 0.014, 0.001, ivory, 0, 6);
      if (long) link(a, [s * 0.165, 1.853, -0.121], 0.024, 0.006, leather, 3);
    }
    return;
  }
  if (/closed|helmet|winged|horned/.test(k)) {
    const mat = stone ? 4 : wearSurface(hat, 16);
    taper(0, 1.616, 0, 0.124, 0.149, 0.118, 0.136, 0.087, c, mat, n, 0, 0, 0);
    taper(0, 1.703, 0, 0.118, 0.136, 0.073, 0.088, 0.068, c, mat, n, 0, -0.011, 0);
    taper(0, 1.771, -0.011, 0.073, 0.088, 0, 0, 0.028, c, mat, n);
    taper(0, 1.615, 0, 0.133, 0.152, 0.131, 0.153, 0.018, edge, mat, n, 0, 0, 0);
    for (const s of sides) {
      tri([s * 0.093, 1.629, 0.108], [s * 0.116, 1.624, -0.091], [s * 0.11, 1.465, 0.065], c, mat);
      if (k === 'closed') {
        quad([s * 0.117, 1.59, 0.099], [0, 1.58, 0.166], [0, 1.451, 0.147], [s * 0.089, 1.469, 0.083], c, 16);
        for (let i = 0; i < 3; i++) {
          const y = 1.555 - i * 0.023;
          tri([s * 0.026, y, 0.153], [s * 0.078, y, 0.124], [s * 0.03, y - 0.009, 0.156], 0x221f1a);
        }
      } else if (k === 'winged')
        for (let i = 0; i < 3; i++)
          link(
            [s * 0.114, 1.646, 0],
            [s * (0.218 + 0.023 * i), 1.887 - 0.076 * i, -0.119],
            0.032,
            0,
            edge,
            16,
            5,
          );
      else if (k === 'horned') {
        link([s * 0.109, 1.662, 0], [s * 0.214, 1.701, -0.014], 0.041, 0.027, ivory, 0);
        link([s * 0.214, 1.701, -0.014], [s * 0.232, 1.829, -0.038], 0.027, 0, ivory, 0);
      }
    }
    tri([-0.011, 1.625, 0.152], [0.011, 1.625, 0.152], [0, 1.542, 0.171], edge, mat);
    return;
  }
  const cap = k === 'cap' || k === 'jester',
    wizard = k === 'wizard';
  const w = cap ? 0.126 : k === 'straw' ? 0.281 : 0.235;
  if (!cap) taper(0, 1.646, 0, w, w * 0.939, 0.136, 0.147, 0.047, c, 15, n, 0, 0, 2);
  taper(
    0,
    cap ? 1.64 : 1.693,
    0,
    0.131,
    0.148,
    wizard ? 0.072 : 0.099,
    wizard ? 0.063 : 0.111,
    cap ? 0.107 : wizard ? 0.214 : 0.091,
    c,
    15,
    n,
    wizard ? -0.055 : 0,
    -0.008,
    wizard ? 0 : 1,
  );
  if (wizard) {
    taper(-0.055, 1.907, -0.008, 0.072, 0.063, 0.036, 0.038, 0.134, c, 15, n, -0.062, -0.018, 0);
    taper(-0.117, 2.041, -0.026, 0.036, 0.038, 0, 0, 0.044, c, 15, n, -0.095, -0.043);
  }
  if (k === 'jester')
    for (const s of sides) {
      link([0, 1.713, 0], [s * 0.137, 1.776, -0.026], 0.076, 0.036, s === 1 ? c : edge, 15);
      link([s * 0.137, 1.776, -0.026], [s * 0.189, 1.674, -0.048], 0.036, 0.009, c, 15);
      gem(r, s * 0.189, 1.667, -0.048, 0.024, edge);
    }
  if (k === 'tricorne')
    for (const s of sides) tri([0, 1.706, 0.237], [s * 0.245, 1.83, -0.133], [s * 0.108, 1.66, -0.12], c, 15);
  if (k === 'feathered') link([-0.087, 1.683, 0.095], [-0.191, 1.939, -0.097], 0.042, 0, ivory, 15, 7);
  taper(0, cap ? 1.636 : 1.689, 0, 0.143, 0.161, 0.139, 0.158, 0.029, hideColor, 3, n, 0, 0, 0);
  gem(r, 0, cap ? 1.653 : 1.706, 0.154, 0.023, edge);
}
