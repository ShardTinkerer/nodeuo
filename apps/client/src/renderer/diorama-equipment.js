// Ground and display-case art only. Layer is the classic TileData layer,
// never the container/equipment slot currently occupied by the live item.
import { FLAG_WEARABLE } from '../shared/tiledata-flags.js';
import { drawKnownDrop } from './diorama-collection.js';
import { isCollectionMarker } from './diorama-collection-ids.js';
import { rig, tint } from './diorama-craft.js';
import { hatType, headWear, fabric } from './diorama-outfit.js';
import { anatomy } from './diorama-anatomy.js';
import { regalia, relicStyle } from './diorama-regalia.js';
import { archeryItem, moonArc, roundel, tome, bookType, staffType, arcaneStaff } from './diorama-wardrobe.js';

const iron = 0x747882,
  hide = 0x72442c,
  umber = 0x42281b,
  brass = 0xb4843d,
  trim = 0xd6ac60,
  linen = 0xc9bb91,
  ink = 0x201c1a,
  jewel = 0x329e94;
const sides = [-1, 1];
const textiles = [0x724344, 0x354956, 0x6e5647, 0x345348, 0xa18b69, 0x613745];
const byLayer = [
  null,
  'relic',
  'relic',
  'boots',
  'trousers',
  'shirt',
  'hat',
  'gloves',
  'ring',
  'charm',
  'necklace',
  'wig',
  'belt',
  'torso',
  'bracelet',
  null,
  'wig',
  'shirt',
  'earrings',
  'sleeves',
  'cape',
  null,
  'robe',
  'skirt',
];
// Storefront variants are scenery in the Classic data. They often share
// an animation layer with a wearable, yet have no wearable flag.
const displayNames = new Map([
  ['decorative weapons', 'trophy'],
  ['decorative armor', 'mannequin'],
  ['decorative armour', 'mannequin'],
  ['rack', 'rack'],
  ['sword display', 'stand'],
  ['wig stand', 'wigStand'],
  ['horse shoes', 'horseshoes'],
  ['hildebrandt shield', 'shield'],
  ['armor_platetunic_sou', 'torso'],
  ['belt pouch', 'pouch'],
]);
const shopClothes =
  /^(?:(?:studded|plate|platemail|leather|ringmail|chainmail|bone|dragon|fur|fancy|plain|cloth|silk|elven|long|short|leather studded) )?(?:armor|armour|tunic|leggings|sleeves|boots|gloves|shirt|cloak|robe|dress|shoes|helm|helmet|pants|apron|kilt|skirt|hat|gorget)$/;
const special = new Set(['trophy', 'mannequin', 'rack', 'stand', 'wigStand', 'horseshoes', 'pouch']);

// The Trammel rack is eight separate statics. Parts 0x124e–55 run east,
// then 0x1256–5d run south. The rails stop only at the two end panels.
function rack(g, o, near) {
  const runsSouth = o.id >= 0x1256;
  const index = (o.id - 0x124e) & 7;
  const end = index < 2 ? 1 : index >= 6 ? -1 : 0;
  const side = [1, -1, -1, 1, 1, -1, -1, 1][index];
  const { block, link } = rig(g, o.x, o.y, o.z, runsSouth ? -Math.PI / 2 : 0);
  const edge = runsSouth ? -side : side;
  const wood = o.color ?? 0x83532f;
  block(0, 0.142, 0, 0.998, 0.206, 0.986, wood, 3);
  block(0, 0.31, 0.419 * edge, 0.996, 0.128, 0.143, umber, 3);
  if (end) block(0.388 * end, 0.003, 0.325 * edge, 0.151, 0.426, 0.182, umber, 3);
  if (!near) return;
  for (const x of [-0.333, 0, 0.333]) block(x, 0.348, 0, 0.319, 0.028, 0.781, tint(wood, 1 + x * 0.236), 3);
  if (end) {
    link([end * 0.292, 0.413, -0.501], [end * 0.292, 0.413, 0.499], 0.078, 0.078, wood, 3, 7);
    block(end * 0.299, 0.363, 0.41 * edge, 0.167, 0.118, 0.145, iron, 16);
    block(end * 0.294, 0.483, 0.41 * edge, 0.074, 0.023, 0.074, brass, 16);
  } else {
    block(0, 0.37, 0.407 * edge, 0.12, 0.089, 0.148, iron, 16);
    block(0, 0.459, 0.407 * edge, 0.049, 0.02, 0.048, brass, 16);
  }
}
function display(g, o, near, k) {
  if (k === 'rack') {
    rack(g, o, near);
    return;
  }
  const west = k === 'trophy' ? !!(o.id & 2) : o.id === 0x1508 || o.id === 0x151a || !!(o.id & 1);
  const yaw = west ? Math.PI / 2 : 0;
  const r = rig(g, o.x, o.y + 0.009, o.z, yaw);
  const { block, oval, link, tri, taper } = r;
  const c = o.color ?? (k === 'mannequin' ? 0x777d81 : iron);
  if (k === 'mannequin') {
    block(0, 0, 0, 0.764, 0.139, 0.618, umber, 3);
    block(0, 0.14, 0, 0.671, 0.061, 0.55, brass, 16);
    taper(0, 0.931, 0, 0.192, 0.141, 0.312, 0.194, 0.569, c, 16, near ? 8 : 5);
    taper(0, 1.489, 0, 0.309, 0.196, 0.137, 0.11, 0.149, tint(c, 0.73), 16, near ? 8 : 5);
    for (const s of sides) {
      link([0.109 * s, 1.005, 0], [0.15 * s, 0.204, 0], 0.118, 0.09, c, 16, 5);
      link([0.299 * s, 1.452, 0], [0.346 * s, 0.945, 0.149], 0.096, 0.074, c, 16, 5);
      if (!near) continue;
      oval(0.291 * s, 1.475, 0, 0.146, 0.11, 0.159, tint(c, 1.171), 16, 6);
      oval(0.15 * s, 0.248, 0.041, 0.093, 0.074, 0.171, tint(c, 0.61), 16, 5);
      link([0.137 * s, 0.619, 0], [0.145 * s, 0.552, 0], 0.133, 0.127, brass, 16, 6);
      tri([0, 1.13, 0.192], [0.17 * s, 1.449, 0.191], [0, 1.33, 0.217], brass, 16);
    }
    if (near) {
      taper(0, 0.931, 0, 0.223, 0.171, 0.221, 0.172, 0.074, brass, 16, 7);
      const helm = rig(g, o.x, o.y + 1.605, o.z, yaw, 1.131);
      headwear(helm, 'helmet', palette({ ...o, name: 'plate helm' }, 'helmet'), 'plate helm');
    } else oval(0, 1.764, 0, 0.191, 0.219, 0.182, c, 16, 5);
  } else if (k === 'trophy') {
    // An enamel crest occupies the upper half of the wall tile. Keep
    // everything behind the tile centre, including the raised boss.
    taper(0, 1.179, -0.335, 0.317, 0.057, 0.322, 0.063, 0.272, umber, 3, 6);
    for (const s of sides) {
      link([-0.325 * s, 0.899, -0.213], [0.293 * s, 1.601, -0.213], 0.024, 0.016, brass, 16, 4);
      tri([0.294 * s, 1.668, -0.204], [0.161 * s, 1.487, -0.204], [0.26 * s, 1.453, -0.204], c, 16);
    }
    if (near) roundel(r, [0.04, 1.235, -0.287], o.color ?? textiles[o.id % textiles.length]);
    else oval(0, 1.267, -0.216, 0.223, 0.263, 0.049, c, 16, 4);
  } else if (k === 'stand') {
    block(0, 0, 0, 0.792, 0.068, 0.297, umber, 3);
    for (const s of sides) {
      block(s * 0.211, 0.063, 0, 0.057, 0.372, 0.088, hide, 3);
      block(s * 0.211, 0.401, 0, 0.066, 0.043, 0.097, brass, 16);
    }
    link([-0.421, 0.306, 0.087], [0.424, 0.306, 0.087], 0.038, 0.017, c, 16, 5);
    if (near) {
      link([-0.233, 0.183, 0.09], [-0.233, 0.421, 0.09], 0.023, 0.024, brass, 16, 4);
      tri([-0.191, 0.31, 0.122], [0.4, 0.309, 0.109], [0.313, 0.376, 0.111], linen, 16);
      link([-0.448, 0.303, 0.087], [-0.221, 0.306, 0.087], 0.036, 0.031, umber, 3, 6);
    }
  } else if (k === 'wigStand') {
    taper(0, 0, 0, 0.164, 0.164, 0.057, 0.057, 0.213, hide, 3, 6);
    oval(0, 0.323, 0, 0.128, 0.157, 0.14, linen, 15, 6);
    if (near)
      headwear(
        rig(g, o.x, o.y + 0.333, o.z, yaw),
        'wig',
        palette({ ...o, color: o.color ?? umber }, 'wig'),
        'hair',
      );
  } else if (k === 'pouch') {
    oval(0, 0.101, 0, 0.172, 0.103, 0.155, o.color ?? hide, 3, near ? 7 : 4);
    block(0, 0.082, 0.14, 0.196, 0.081, 0.034, umber, 3);
    if (near) block(0, 0.092, 0.168, 0.042, 0.034, 0.023, brass, 16);
  } else
    for (const s of sides) {
      for (let i = 0; i < 6; i++) {
        const p = (j) => [
          s * 0.139 + 0.104 * Math.sin(j * 0.746 - 0.658),
          0.036,
          0.132 * Math.cos(j * 0.746 - 0.658),
        ];
        link(p(i), p(i + 1), 0.024, 0.022, c, 16, near ? 5 : 3);
      }
    }
}

// Some static walls, doors and lamps have a nonzero layer: it is not
// sufficient to identify a wearable. Empty face graphics stay invisible.
export function equipmentStyle(o) {
  const { layer, id } = o;
  const n = o.name?.toLowerCase() ?? '';
  if (!(o.flags & FLAG_WEARABLE)) {
    const display = displayNames.get(n);
    if (display) return display;
    if (!byLayer[layer] || layer < 3 || !shopClothes.test(n)) return null;
  }
  if (!byLayer[layer]) return null;
  if (/(?:light source|candle|torch|lantern|backpack)/.test(n)) return null;
  if (layer === 1 || layer === 2) {
    if (/book|tome/.test(n)) return 'book';
    if (/shiel|buckler/.test(n)) return /kite|heater/.test(n) ? 'kite' : 'shield';
    if (/mask/.test(n)) return 'mask';
    if (archeryItem({ name: n, id }) || /composite lo/i.test(n)) return 'crescent';
    if (/scepter|staff|wand|crook|fishing/.test(n)) return 'staff';
    if (/pick|hammer|maul|mace|club|otsuchi/.test(n)) return 'hammer';
    if (/axe|hatchet|scythe|cleaver|bardich/.test(n)) return 'axe';
    if (/whip/.test(n)) return 'coil';
    if (/pole|spear|lance|fork|pike|javelin|naginata|halberd/.test(n)) return 'pike';
    return 'relic';
  }
  if (/glasses/.test(n)) return 'glasses';
  if (/circlet|garland/.test(n)) return 'circlet';
  if (/necklace|medallion/.test(n)) return 'necklace';
  if (/gorget|collar|mempo|neck_/.test(n)) return 'collar';
  if (/wizard|hood_mage/.test(n) || id === 0x1718) return 'wizard';
  if (/mask|kitsune/.test(n)) return 'mask';
  if (/robe|dress|kimono|shroud/.test(n)) return 'robe';
  if ((layer === 11 || layer === 16) && /horn/.test(n)) return 'horns';
  if (layer === 6 && /helm|bascinet|kabuto|coif|hatsuburi|jingasa/.test(n)) return 'helmet';
  if (/quiver/.test(n)) return 'quiver';
  if (/skirt|kilt|sarong|surong/.test(n)) return 'skirt';
  if (/apron/.test(n)) return 'apron';
  if (/sash/.test(n)) return 'sash';
  if (/sandals?|waraji/.test(n)) return 'sandals';
  if (/shoe/.test(n)) return 'shoes';
  return byLayer[layer];
}
// Stable names for art audits and preview labels. These use live layer
// indices even where the static definition omits the wearable flag.
export function wearableVariant(item, layer = item?.layer) {
  if (!item || !layer) return null;
  const id = item.id ?? item.itemId ?? item.artId;
  const n = item.name?.toLowerCase() ?? '';
  if (layer === 21 || (layer === 20 && n === 'backpack')) return 'pack';
  if (layer === 6) return 'head/' + hatType({ name: n, id });
  if (layer <= 2) {
    if (/lantern|torch|candle/.test(n))
      return n.includes('lantern') ? 'lantern' : n.includes('candle') ? 'candle' : 'torch';
    if (n === 'light source') return 'light';
  }
  const k = equipmentStyle({ id, layer, name: n, flags: FLAG_WEARABLE });
  if (!k) return null;
  if (k === 'staff') return 'staff/' + staffType(n);
  if (k === 'book') return 'book/' + bookType(n);
  const cut = relicStyle(k, n);
  if (cut) return k + '/' + cut;
  if (k === 'boots')
    return /tall|thigh/.test(n) ? 'boots/high' : n.includes('fur') ? 'boots/fur' : 'boots/short';
  if (k === 'wig')
    return /pony|braid|tail/.test(n)
      ? 'wig/tail'
      : /bun|topknot/.test(n)
        ? 'wig/bun'
        : /mohawk/.test(n)
          ? 'wig/crest'
          : k;
  if (k === 'robe')
    return /shroud/.test(n)
      ? 'robe/shroud'
      : /dress/.test(n)
        ? 'robe/dress'
        : /kimono/.test(n)
          ? 'robe/kimono'
          : k;
  if (attire.has(k))
    return (
      k + '/' + (n.match(/chainmail|ringmail|plate|bone|dragon|stud|leather|hide|fur|silk/)?.[0] ?? 'cloth')
    );
  return k;
}
function palette(o, style) {
  const n = o.name?.toLowerCase() ?? '';
  const metal =
    /plate|metal|mail|steel|iron|bronze|gargoyle armor stone|dragon|bone/.test(n) ||
    ['helmet', 'shield', 'kite', 'relic', 'pike', 'hammer', 'axe'].includes(style);
  const leather =
    /leath|hide|stud/.test(n) || ['belt', 'boots', 'sandals', 'shoes', 'quiver', 'coil'].includes(style);
  const gem = ['necklace', 'bracelet', 'ring', 'earrings', 'glasses', 'circlet', 'charm'].includes(style);
  const c =
    o.color ??
    (gem
      ? brass
      : /bone/.test(n)
        ? linen
        : /straw/.test(n)
          ? 0xb7904c
          : /shroud/.test(n)
            ? 0x55535a
            : /dragon/.test(n)
              ? 0x875146
              : /bronze/.test(n)
                ? 0xa57748
                : leather
                  ? hide
                  : metal
                    ? iron
                    : style === 'book'
                      ? 0x73352d
                      : textiles[(o.id ?? 0) % textiles.length]);
  const dye = attire.has(style) || hats.has(style) ? fabric(o, c) : c;
  return {
    c: dye,
    shade: tint(dye, 0.647),
    hi: tint(dye, 1.203),
    mat: metal || gem ? 16 : leather ? 3 : 15,
    gem,
  };
}
// The buckler, spellbook and archer's crescent have one silhouette across
// both camera modes and their ground display. Lay their facing axis upward.
function laid(r, scale, y, turn = false) {
  const point = ([x, h, z]) =>
    turn ? [h * scale, y + (0.44 * x + 0.05) * scale, z * scale] : [x * scale, y + z * scale, -h * scale];
  return {
    link: (a, b, w, v, ...rest) => r.link(point(a), point(b), w * scale, v * scale, ...rest),
    tri: (a, b, c, ...rest) => r.tri(point(a), point(b), point(c), ...rest),
    block: (x, h, z, w, t, d, ...rest) =>
      r.block(...point([x, h + t * 0.5, z - d * 0.5]), w * scale, d * scale, t * scale, ...rest),
  };
}
function gemCut(r, x, y, z, w, c = jewel) {
  r.taper(x, y, z, w * 0.77, w * 0.77, w, w, w * 0.36, c, 31, 6);
  r.taper(x, y + w * 0.36, z, w, w, w * 0.42, w * 0.42, w * 0.67, tint(c, 1.12), 31, 6);
}
function ring(r, x, h, z, rx, rz, width, c, n = 12) {
  let p = [x, h, z + rz];
  for (let i = 1; i <= n; i++) {
    const t = (i * 2 * Math.PI) / n;
    const q = [x + Math.sin(t) * rx, h, z + Math.cos(t) * rz];
    r.link(p, q, width, width, c, 16, 3);
    p = q;
  }
}
function jewelry(r, k, { c, hi, shade }) {
  const { link, oval, tri } = r;
  if (k === 'glasses' || k === 'earrings') {
    if (k === 'glasses') link([-0.163, 0.019, 0], [0.163, 0.019, 0], 0.009, 0.009, c, 16, 4);
    for (const s of sides) {
      const x = s * 0.112;
      ring(r, x, 0.024, 0, 0.077, k === 'earrings' ? 0.093 : 0.063, 0.013, c, 8);
      if (k === 'earrings') gemCut(r, x, 0.014, 0.108, 0.043, 0xba3a37);
      else {
        link([s * 0.187, 0.023, 0], [s * 0.19, 0.024, -0.181], 0.011, 0.008, shade, 16, 4);
        oval(x, 0.03, 0, 0.069, 0.011, 0.058, 0x78a4a1, 31, 5);
      }
    }
    return;
  }
  if (k === 'charm') {
    r.taper(0, 0.01, 0, 0.117, 0.117, 0.123, 0.123, 0.043, c, 16, 8);
    ring(r, 0, 0.058, 0, 0.109, 0.109, 0.012, hi);
    for (const s of sides) tri([0, 0.063, s * 0.107], [0.036, 0.065, 0], [-0.036, 0.065, 0], linen, 16);
    gemCut(r, 0, 0.067, 0, 0.034);
    return;
  }
  const torc = k === 'circlet',
    neck = k === 'necklace';
  const rad = torc ? 0.21 : neck ? 0.17 : k === 'bracelet' ? 0.113 : 0.067;
  ring(r, 0, 0.025, 0, rad, neck ? 0.222 : rad, neck ? 0.011 : 0.022, c);
  if (torc || neck)
    for (let i = -2; i <= 2; i++) {
      const angle = i * 0.43,
        x = Math.sin(angle) * rad,
        z = Math.cos(angle) * (neck ? 0.222 : rad);
      if (torc) {
        const p = [x, 0.044, z],
          q = [x * 1.03, i === 0 ? 0.178 : 0.12, z * 1.03];
        link(p, q, 0.029, 0.006, hi, 16, 5);
        if (i === 0) gemCut(r, x, 0.116, z + 0.016, 0.041);
      } else oval(x, 0.024, z, 0.025, 0.023, 0.023, i % 2 ? hi : c, 16, 4);
    }
  if (!torc) gemCut(r, 0, 0.024, neck ? 0.258 : rad, 0.043, neck ? 0x4d83bd : jewel);
}
// Flat, bevelled pieces for a folded garment. Shape in the XZ plane and
// crown the top of the panel so stitches and the facing catch side light.
function panel(r, outline, h, c, mat, base = 0.006) {
  const center = outline.reduce(([x, z], [a, b]) => [x + a / outline.length, z + b / outline.length], [0, 0]);
  const p = [center[0], h + 0.019, center[1]];
  const shade = tint(c, 0.61);
  for (let i = 0; i < outline.length; i++) {
    const [x, z] = outline[i],
      [u, v] = outline[(i + 1) % outline.length];
    const a = [x, h, z],
      b = [u, h, v];
    r.tri(a, b, p, i % 2 ? c : tint(c, 1.054), mat);
    r.quad([x, base, z], a, b, [u, base, v], shade, mat);
  }
}
function clothing(r, k, { c, shade, hi, mat }) {
  const { link, oval, tri, taper, block } = r;
  const plate = mat === 16;
  if (k === 'gloves' || k === 'sleeves') {
    for (const s of sides) {
      const x = 0.117 * s;
      if (k === 'sleeves') {
        link([x, 0.109, -0.247], [x, 0.092, 0.189], 0.103, 0.076, c, mat, 7);
        oval(x, 0.101, -0.196, 0.128, 0.097, 0.129, hi, mat, 6);
        for (const z of [-0.118, 0.046, 0.16])
          link([x, 0.107, z], [x, 0.107, z + 0.033], 0.108 - z * 0.079, 0.104 - z * 0.071, shade, mat, 7);
        continue;
      }
      block(x, 0.011, -0.033, 0.162, 0.065, 0.201, c, mat);
      block(x, 0.007, -0.133, 0.182, 0.087, 0.07, shade, mat);
      for (let i = 0; i < 4; i++) {
        const a = x + (i - 1.5) * 0.041;
        link(
          [a, 0.043, 0.037],
          [a + s * 0.013, 0.023, 0.185 - 0.017 * Math.abs(i - 1.15)],
          0.024,
          0.016,
          i % 2 ? c : hi,
          mat,
          5,
        );
      }
      link([x - 0.062 * s, 0.045, -0.061], [x - 0.108 * s, 0.032, 0.069], 0.032, 0.023, c, mat, 5);
    }
    return;
  }
  if (k === 'trousers') {
    panel(
      r,
      [
        [-0.204, -0.309],
        [0.204, -0.309],
        [0.216, -0.067],
        [0.208, 0.319],
        [0.033, 0.319],
        [0, -0.013],
        [-0.033, 0.319],
        [-0.208, 0.319],
      ],
      0.069,
      c,
      mat,
    );
    block(0, 0.067, -0.287, 0.426, 0.029, 0.045, shade, mat);
    for (const s of sides) {
      block(s * 0.119, 0.071, 0.286, 0.184, 0.023, 0.046, hi, mat);
      if (plate) oval(s * 0.112, 0.092, 0.098, 0.094, 0.069, 0.101, hi, 16, 6);
    }
    return;
  }
  if (k === 'sash' || k === 'belt' || k === 'coil') {
    const belt = k === 'belt';
    ring(r, 0, 0.037, 0, 0.236, 0.174, belt ? 0.037 : 0.026, c, 11);
    if (!belt) ring(r, 0, 0.062, 0.025, 0.163, 0.138, 0.027, hi, 10);
    block(0, 0.049, 0.166, 0.126, 0.041, 0.086, brass, 16);
    block(0, 0.091, 0.166, 0.073, 0.008, 0.047, shade, mat);
    return;
  }
  if (k === 'collar') {
    taper(0, 0.002, 0, 0.211, 0.192, 0.14, 0.133, 0.122, c, mat, 9);
    taper(0, 0.121, 0, 0.154, 0.147, 0.152, 0.145, 0.041, hi, mat, 9);
    taper(0, 0.163, 0, 0.122, 0.123, 0.124, 0.122, 0.002, ink, 0, 9);
    return;
  }
  const cape = k === 'cape',
    robe = k === 'robe',
    skirt = k === 'skirt',
    apron = k === 'apron',
    chest = k === 'torso',
    shoulders = chest || k === 'shirt' || robe;
  const width = cape ? 0.361 : skirt || robe ? 0.312 : 0.218;
  const height = chest ? 0.125 : 0.076;
  const long = cape || robe || apron;
  const back = long ? -0.343 : -0.259;
  const front = long ? 0.363 : 0.26;
  panel(
    r,
    [
      [-0.156, back],
      [0.156, back],
      [width, front - 0.023],
      [0, front],
      [-width, front - 0.023],
    ],
    height,
    c,
    mat,
  );
  if (!skirt) {
    link(
      [-0.116, height + 0.012, back + 0.034],
      [0, height + 0.033, back + 0.157],
      0.023,
      0.015,
      plate ? brass : hi,
      mat,
      5,
    );
    link(
      [0.116, height + 0.012, back + 0.034],
      [0, height + 0.033, back + 0.157],
      0.023,
      0.015,
      plate ? brass : hi,
      mat,
      5,
    );
    if (!apron) gemCut(r, 0, height + 0.036, back + 0.142, 0.029, brass);
  }
  if (cape || skirt || robe) {
    for (let i = -2; i <= 2; i++) {
      const x = i * 0.333 * width;
      tri(
        [x - 0.046, height + 0.014, front - 0.032],
        [x + 0.041, height + 0.014, front - 0.031],
        [x * 0.511, height + 0.028, back + 0.182],
        i % 2 ? hi : shade,
        mat,
      );
    }
    for (const s of sides)
      link([s * width, height, front - 0.042], [0, height, front - 0.018], 0.014, 0.016, brass, 16, 4);
  }
  if (shoulders)
    for (const s of sides) {
      const elbow = [s * 0.294, 0.086, back + 0.241];
      link([s * 0.138, 0.082, back + 0.093], elbow, 0.089, 0.073, c, mat, 6);
      link(elbow, [s * 0.204, 0.067, back + 0.402], 0.073, 0.052, shade, mat, 6);
      if (chest) oval(s * 0.208, 0.149, back + 0.087, 0.118, 0.074, 0.116, hi, mat, 6);
    }
  if (chest) {
    taper(0, height + 0.021, 0.049, 0.106, 0.133, 0.089, 0.119, 0.022, shade, mat, 7);
    for (const s of sides)
      tri(
        [0, height + 0.052, 0.157],
        [s * 0.066, height + 0.055, 0.014],
        [0, height + 0.052, -0.037],
        brass,
        16,
      );
  } else if (!cape) {
    block(0, height + 0.023, skirt ? back + 0.029 : 0.051, 0.397, 0.02, 0.057, hide, 3);
    block(0, height + 0.044, skirt ? back + 0.029 : 0.051, 0.063, 0.01, 0.05, brass, 16);
  }
}
function footwear(r, k, { c, shade, hi, mat }, name) {
  const { link, taper, block } = r;
  const boot = k === 'boots';
  for (const s of sides) {
    const x = s * 0.133;
    taper(x, 0.004, 0, 0.108, 0.216, 0.104, 0.218, 0.038, umber, 3, 7);
    if (k === 'sandals') {
      for (const z of [-0.079, 0.089])
        link([x - 0.091, 0.056, z], [x + 0.09, 0.056, z], 0.024, 0.027, c, mat, 5);
      continue;
    }
    const h = boot ? (/thigh|tall/.test(name) ? 0.317 : 0.224) : 0.081;
    const fur = /fur|holiday/.test(name);
    r.profile(
      x,
      0.038,
      0,
      [
        [0, 0.104, 0.21, 0.004],
        [0.049, 0.098, 0.203, 0.009],
        [0.103, 0.089, 0.124, -0.047],
        [h + 0.048, 0.106, 0.108, -0.066],
      ],
      c,
      mat,
      8,
    );
    taper(x, h + 0.056, -0.066, 0.119, 0.124, 0.126, 0.13, 0.061, fur ? linen : hi, mat, 8);
    taper(x, h + 0.118, -0.066, 0.093, 0.092, 0.094, 0.092, 0.002, ink, 0, 7);
    if (/jester/.test(name)) link([x, 0.088, 0.148], [x, 0.176, 0.247], 0.053, 0.007, c, mat);
    block(x, 0.125, 0.061, 0.17, 0.036, 0.053, shade, mat);
    block(x, 0.153, 0.063, 0.046, 0.023, 0.042, brass, 16);
  }
}
function headwear(r, k, style, n) {
  const { link, oval, taper, block, tri } = r;
  const { c, shade, hi, mat } = style;
  if (k === 'wig') {
    oval(0, 0.098, 0, 0.153, 0.099, 0.156, c, 27, 6);
    for (let i = -3; i <= 3; i++)
      link(
        [0.036 * i, 0.124, 0.027],
        [0.045 * i, 0.033, 0.184 + 0.091 * Math.sin(2 * i)],
        0.046,
        0.009,
        i % 2 ? c : shade,
        27,
        5,
      );
  } else if (k === 'horns') {
    for (const s of sides) {
      link([0.064 * s, 0.062, 0.147], [0.169 * s, 0.079, -0.055], 0.074, 0.042, c, 0, 5);
      link([0.169 * s, 0.079, -0.055], [0.076 * s, 0.177, -0.191], 0.046, 0, hi, 0, 5);
    }
  } else if (k === 'mask') {
    oval(0, 0.093, 0.01, 0.213, 0.091, 0.229, c, mat, 7);
    for (const s of sides) {
      link([s * 0.041, 0.188, 0.027], [s * 0.131, 0.148, -0.031], 0.022, 0.032, ink, 0, 5);
      tri([s * 0.091, 0.137, -0.09], [s * 0.219, 0.097, -0.211], [s * 0.176, 0.124, -0.026], shade, mat);
      link([s * 0.071, 0.116, 0.127], [s * 0.083, 0.138, 0.266], 0.033, 0, linen, 0, 5);
    }
    taper(0, 0.168, 0.074, 0.046, 0.096, 0.018, 0.036, 0.05, hi, mat, 5);
  } else if (k === 'helmet') {
    taper(0, 0.006, 0, 0.187, 0.178, 0.174, 0.179, 0.172, c, mat, 8);
    oval(0, 0.173, 0, 0.18, 0.148, 0.176, hi, mat, 8);
    taper(0, 0.141, 0, 0.191, 0.193, 0.191, 0.196, 0.034, shade, mat, 8);
    block(0, 0.081, 0.176, 0.254, 0.049, 0.021, ink, 0);
    for (const s of sides)
      link([0.084 * s, 0.135, 0.165], [0.142 * s, 0.179, 0.104], 0.014, 0.01, brass, 16, 5);
    block(0, 0.029, 0.193, 0.041, 0.141, 0.032, brass, 16);
    link([0, 0.164, 0.174], [0, 0.321, 0.061], 0.017, 0.018, brass, 16, 5);
    link([0, 0.321, 0.061], [0, 0.281, -0.115], 0.018, 0.016, brass, 16, 5);
    for (const s of sides) {
      for (let j = 0; j < 3; j++)
        block(s * 0.035 * (j + 1), 0.027, 0.174 - j * 0.003, 0.012, 0.033, 0.014, ink, 0);
      if (/wing|raven|vulture|dragon/.test(n)) {
        for (let i = 0; i < 3; i++)
          link(
            [s * 0.159, 0.138, 0],
            [s * (0.236 + 0.026 * i), 0.424 - 0.079 * i, -0.126],
            0.037,
            0,
            trim,
            16,
            4,
          );
      }
    }
  } else {
    const wizard = k === 'wizard';
    const cap = /skull|cap|bandana|hood/.test(n);
    const width = cap ? 0.178 : wizard ? 0.319 : 0.279;
    taper(0, 0.013, 0, width, width * 0.934, width + 0.009, width * 0.942, 0.037, shade, mat, 10, 0, 0, 3);
    taper(
      0,
      0.042,
      0,
      0.182,
      0.182,
      wizard ? 0.086 : 0.143,
      wizard ? 0.087 : 0.146,
      wizard ? 0.23 : 0.134,
      c,
      mat,
      8,
    );
    taper(0, 0.061, 0, 0.189, 0.189, 0.164, 0.166, 0.057, umber, 3, 8);
    block(0, 0.064, 0.175, 0.064, 0.05, 0.024, brass, 16);
    if (wizard) {
      link([0, 0.262, 0], [0.049, 0.389, -0.031], 0.086, 0.053, c, mat, 7);
      link([0.049, 0.389, -0.031], [0.186, 0.415, -0.047], 0.054, 0, c, mat, 7);
      for (let i = 0; i < 3; i++) {
        const x = 0.062 * i - 0.066;
        tri([x - 0.012, 0.161, 0.123], [x + 0.014, 0.16, 0.126], [x, 0.196, 0.116], trim, 16);
      }
    } else if (/feather|hood|tricorne/.test(n))
      link([-0.153, 0.095, 0], [-0.231, 0.329, -0.116], 0.039, 0, linen, 15, 5);
  }
}
function held(r, k, { c, hi, shade, mat }, o) {
  const { link, taper, block, tri } = r;
  const cut = relicStyle(k, o.name?.toLowerCase() ?? '');
  if (k === 'book') {
    tome(laid(r, 1.971, 0.094), [0, -0.106, 0], o.color, o, true);
    return;
  }
  if (k === 'shield') {
    const size = cut === 'small' ? 0.73 : cut === 'large' ? 1.133 : 1;
    taper(0, 0.011, 0, 0.267 * size, 0.287 * size, 0.267 * size, 0.286 * size, 0.043, shade, 16, 16, 0, 0, 3);
    roundel(laid(r, size, 0.056), [0.04, -0.04, -0.098], cut === 'wood' ? (o.color ?? hide) : c);
    regalia(r, k, cut, c, size);
    gemCut(r, 0, 0.056 + 0.083 * size, 0, 0.048, 0x714336);
    return;
  }
  if (k === 'kite') {
    const outline = [
      [-0.223, -0.237],
      [0, -0.303],
      [0.223, -0.237],
      [0.206, 0.044],
      [0, 0.337],
      [-0.206, 0.044],
    ];
    panel(r, outline, 0.067, c, 16);
    for (let j = 0; j < outline.length; j++) {
      const [x, z] = outline[j],
        [u, v] = outline[(j + 1) % outline.length];
      link([x, 0.073, z], [u, 0.073, v], 0.014, 0.014, brass, 16, 5);
    }
    for (const [j, [x, z]] of outline.entries()) {
      const [u, v] = outline[(j + 1) % outline.length];
      tri([0, 0.006, 0], [u, 0.006, v], [x, 0.006, z], shade, 16);
    }
    regalia(r, k, cut, c, 1);
    gemCut(r, 0, 0.103, -0.042, 0.037, brass);
    return;
  }
  if (k === 'crescent') {
    moonArc(laid(r, 0.776, 0.016, true), [0, 0, 0.076], 1, 0, o.color ?? hide);
    return;
  }
  if (k === 'staff') {
    arcaneStaff(r, o, (x, h) => [x, 0.038, h]);
    return;
  }
  if (k === 'quiver') {
    link([0, 0.109, -0.256], [0, 0.136, 0.129], 0.107, 0.134, c, mat, 7);
    link([0, 0.136, 0.126], [0, 0.136, 0.153], 0.138, 0.139, brass, 16, 7);
    for (let j = -1; j < 2; j++)
      link([0.053 * j, 0.127, 0.072], [0.083 * j, 0.159, 0.295 + j * 0.028], 0.019, 0.027, linen, 15, 5);
    return;
  }
  if (regalia(r, k, cut, c, 1, o.color != null)) return;
  // Stylised inventory silhouettes on the ground, independent of combat.
  const haft = k === 'hammer' || k === 'axe';
  const length = k === 'pike' ? 0.438 : haft ? 0.317 : 0.37;
  link([0, 0.057, -length], [0, 0.062, haft ? 0.235 : 0.315], 0.033, 0.026, hide, 3, 6);
  link([0, 0.057, -length], [0, 0.057, -length + 0.059], 0.04, 0.04, brass, 16, 5);
  if (haft) {
    if (k === 'hammer') block(0, 0.006, 0.211, 0.309, 0.139, 0.127, c, 16);
    else
      panel(
        r,
        [
          [-0.193, 0.064],
          [-0.011, 0.168],
          [0.076, 0.204],
          [0.072, 0.256],
          [-0.226, 0.34],
        ],
        0.082,
        c,
        16,
      );
    taper(0, 0.114, 0.213, 0.049, 0.049, 0.044, 0.044, 0.052, brass, 16, 6);
  } else {
    const w = k === 'pike' ? 0.061 : 0.073;
    const z = k === 'pike' ? 0.174 : -0.129;
    panel(
      r,
      [
        [-w, z],
        [w, z],
        [w * 0.611, 0.269],
        [0, 0.413],
        [-w * 0.61, 0.269],
      ],
      0.08,
      c,
      16,
    );
    link([-0.151, 0.085, z], [0.151, 0.085, z], 0.031, 0.031, brass, 16, 5);
    tri([-0.016, 0.111, z], [0.016, 0.111, z], [0, 0.094, 0.369], hi, 16);
    gemCut(r, 0, 0.116, z, 0.026);
  }
}

const attire = new Set([
  'shirt',
  'gloves',
  'sleeves',
  'trousers',
  'sash',
  'belt',
  'collar',
  'cape',
  'skirt',
  'robe',
  'apron',
  'torso',
  'coil',
]);
const hats = new Set(['wig', 'horns', 'mask', 'hat', 'wizard', 'helmet']);
export function drawEquipment(g, o, near) {
  if (o.serial && (isCollectionMarker(o) || drawKnownDrop(g, o, near))) return true;
  const k = equipmentStyle(o);
  if (!k) return false;
  // Match the reserve used by other market props in crowded cities.
  if (g.count >= 175000) near = false;
  if (special.has(k)) {
    display(g, o, near, k);
    return true;
  }
  const style = palette(o, k);
  const yaw = ((o.id ?? 0) % 4) * 0.337 - 0.514;
  if (near && o.layer === 6 && hats.has(k)) {
    const type = hatType(o);
    const bottom =
      type === 'closed'
        ? 1.451
        : /helmet|winged|horned/.test(type)
          ? 1.465
          : type === 'mask'
            ? 1.441
            : /cap|jester/.test(type)
              ? 1.622
              : 1.646;
    const scale = 1.14;
    const head = anatomy(g, o.x, o.y + 0.012 - bottom * scale, o.z, yaw, scale);
    headWear(head, null, o, style.c, trim, umber, style.mat, true, false);
    return true;
  }
  const r =
    near && (attire.has(k) || k === 'staff' || style.gem || /boots|shoes|sandals/.test(k))
      ? anatomy(g, o.x, o.y + 0.016, o.z, yaw)
      : rig(g, o.x, o.y + 0.016, o.z, yaw);
  if (!near) {
    if (style.gem) r.taper(0, 0, 0, 0.106, 0.106, 0.081, 0.081, 0.06, style.c, 16, 5);
    else if (hats.has(k)) r.taper(0, 0, 0, 0.184, 0.174, 0.104, 0.113, 0.178, style.c, style.mat, 6);
    else if (attire.has(k) || /shield|kite/.test(k))
      r.taper(0, 0, 0, 0.246, 0.284, 0.211, 0.243, 0.088, style.c, style.mat, 6);
    else if (/boots|sandals|shoes/.test(k))
      for (const s of sides) r.block(s * 0.117, 0, 0, 0.17, 0.146, 0.271, style.c, style.mat);
    else if (k === 'book') r.block(0, 0.007, 0, 0.319, 0.117, 0.379, style.c, style.mat);
    else r.link([0, 0.048, -0.33], [0, 0.051, 0.33], 0.029, 0.064, style.c, style.mat, 5);
  } else if (style.gem) jewelry(r, k, style);
  else if (attire.has(k)) clothing(r, k, style);
  else if (hats.has(k)) headwear(r, k, style, o.name?.toLowerCase() ?? '');
  else if (k === 'boots' || k === 'shoes' || k === 'sandals')
    footwear(r, k, style, o.name?.toLowerCase() ?? '');
  else held(r, k, style, o);
  return true;
}
