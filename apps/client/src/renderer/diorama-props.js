import { rig, tint } from './diorama-craft.js';
import { potionGlass } from './diorama-glass.js';
import { drawCurio } from './diorama-curios.js';
import { puzzleSwitch } from './diorama-puzzle.js';
import { kit } from './diorama-kaykit.js';
import { smallGoods } from './diorama-goods.js';
import { provisions } from './diorama-provisions.js';

const east = Math.PI / 2;
const potions = [0x302937, 0xf77728, 0x345bed, 0xf1eddc, 0x49bb42, 0xd02231, 0xffcb28, 0x9c48be];
const iron = 0x5c6669,
  brass = 0xcb9b4d;
function chest(o) {
  const metal =
    o.name === 'metal chest' || o.id === 0x9ab || o.id === 0xe7c || o.id === 0xe40 || o.id === 0xe41;
  return {
    x: o.x,
    y: o.y,
    z: o.z,
    serial: o.serial,
    base: o.id,
    name: o.name,
    lid: true,
    angle: [0xe40, 0xe42, 0x9ab].includes(o.id) ? east : 0,
    wood: o.color ?? (metal ? iron : 0x9e6036),
    trim: metal ? brass : 0x81796a,
  };
}
export function drawChestLid(g, d, fraction, contents) {
  const { point } = rig(g, d.x, d.y, d.z, d.angle, 0.55);
  const c = Math.cos(fraction * 1.78),
    s = Math.sin(fraction * 1.78);
  // Hinge runs along the rear band of the OBJ, in model coordinates.
  kit(
    g,
    'chest_lid',
    (x, y, z) => point(x, 0.6 + (y - 0.6) * c + (z + 0.465) * s, -0.465 + (z + 0.465) * c - (y - 0.6) * s),
    d.wood,
    d.trim,
  );
  if (!contents?.length || fraction <= 0.1) return;
  // Only miniature items from this open container's server snapshot.
  // The lid and the visible contents both pick the parent, never a hidden item.
  const slots = [
    [-0.36, 0.14],
    [0.4, -0.14],
    [0.22, 0.19],
    [-0.36, -0.17],
    [0, -0.17],
  ];
  for (const [i, item] of contents.entries()) {
    const [u, w] = slots[i],
      { id } = item;
    const at = (x, y, z) => point(u + x, 0.472 + y, w + z);
    if (id >= 0xeed && id <= 0xef2)
      kit(
        g,
        'coin_stack_small',
        (x, y, z) => at(x * 0.46, y * 0.46, z * 0.41),
        null,
        id < 0xef0 ? 0xffbe38 : 0xa7acbc,
      );
    else if (id >= 0xf06 && id <= 0xf0d)
      kit(
        g,
        'bottle_C_green',
        (x, y, z) => at(x * 0.399, y * 0.399, z * 0.399),
        null,
        null,
        potions[id - 0xf06],
      );
    else if (item.name.endsWith('key'))
      kit(g, 'key', (x, y, z) => at((x - 0.2) * 0.61, (z + 0.075) * 0.61, y * 0.61), null, brass);
    else if (id >= 0xf0f && id <= 0xf30) {
      const [x, y, z] = at(0, 0, 0);
      g.cone(x, y, z, 0.063, 0.029, 0.084, 0x65dffd, 7, 1, 31);
    } else if (item.name.includes('scroll')) {
      const [x, y, z] = at(0, 0, 0);
      g.cone(x, y, z, 0.047, 0.048, 0.161, 0xeacf8c, 7, 1, 15);
    } else {
      const [x, y, z] = at(0, 0, 0);
      g.box(x, y, z, 0.141, 0.066, 0.132, 0x8f6041, 1, 15);
    }
  }
}
function bottle(g, o, near) {
  const { x, y, z, id, name } = o;
  const potion = id >= 0xf06 && id <= 0xf0d,
    glass =
      o.color ??
      potions[id - 0xf06] ??
      (name.includes('wine') ? 0x74324a : /ale|liquor/.test(name) ? 0xa3531a : 0x4d958c);
  if (!near) {
    g.cone(x, y, z, 0.097, 0.04, 0.32, glass, 5, 1, 31);
    return;
  }
  if (potion && x * x + z * z <= 49) return potionGlass(g, o, glass);
  const count = name.startsWith('bottles') ? 3 : 1;
  for (let i = 0; i < count; i++) {
    const scale = potion ? 0.41 : 0.52;
    const { point } = rig(
      g,
      x + (i === 0 ? 0 : i === 1 ? -0.194 : 0.187),
      y,
      z + (count === 1 ? 0 : i === 0 ? -0.134 : 0.135),
      i * 1.1 - 0.25,
      scale,
    );
    const type =
      potion || name === 'flask'
        ? 'bottle_C_green'
        : /ale|liquor/.test(name)
          ? 'bottle_B_brown'
          : 'bottle_A_labeled_green';
    kit(g, type, point, null, null, glass);
  }
}
function coins(g, o, near) {
  const { x, y, z, id } = o;
  const n = Math.max(o.amount ?? 1, [1, 3, 6][(id - 0xeed) % 3] ?? 1);
  const c = o.color ?? (id < 0xef0 ? 0xf9bd45 : 0xc2ccd3);
  if (!near) return g.cone(x, y + 0.016, z, 0.16, 0.16, n > 1 ? 0.091 : 0.036, c, 6, 1, 16);
  // Use one ridged outer wall per stack, with a struck face on the top
  // coin. The logarithmic count keeps a full stack within one tile.
  const { taper, tri } = rig(g, x, y + 0.006, z, 0.46);
  const shadow = tint(c, 0.62),
    gleam = tint(c, 1.24);
  const stack = (u, v, radius, count) => {
    const h = 0.038 * count;
    taper(u, 0, v, radius, radius, radius, radius, h, c, 16, 12);
    for (let j = 1; j < count; j++)
      taper(
        u,
        j * 0.038 - 0.007,
        v,
        radius + 0.002,
        radius + 0.002,
        radius + 0.002,
        radius + 0.002,
        0.007,
        shadow,
        16,
        10,
        0,
        0,
        0,
      );
    taper(u, h, v, radius, radius, radius * 0.89, radius * 0.89, 0.008, gleam, 16, 12);
    taper(u, h + 0.008, v, radius * 0.76, radius * 0.76, radius * 0.76, radius * 0.76, 0.003, c, 16, 10);
    for (const s of [-1, 1])
      tri(
        [u, h + 0.012, v - radius * 0.61],
        [u + s * radius * 0.43, h + 0.012, v],
        [u, h + 0.012, v + radius * 0.61],
        s > 0 ? gleam : shadow,
        16,
      );
  };
  const size = Math.min(7, Math.ceil(Math.log2(n + 1)));
  stack(0, n > 2 ? -0.084 : 0, n === 1 ? 0.131 : 0.115, size);
  if (n > 2) stack(-0.117, 0.137, 0.104, n > 12 ? 2 : 1);
  if (n > 6) stack(0.113, 0.134, 0.103, n >= 50 ? 4 : 1);
}
const reagents = new Set([0xf7a, 0xf7b, 0xf84, 0xf85, 0xf86, 0xf88, 0xf8c, 0xf8d]);
export function drawProp(g, o, leaves, cache) {
  const { x, y, z, id, name = '' } = o,
    d = x * x + z * z;
  const near = d <= 100 && g.count < 175000;
  if (id >= 0x108c && id <= 0x1094 && puzzleSwitch(g, o, leaves)) return true;
  if (near && cache && ((id >= 0xeed && id <= 0xef2) || (id >= 0xf06 && id <= 0xf30) || reagents.has(id))) {
    // Share only the immutable shape. The caller marks the translated
    // triangles with each item's live serial after both hits and misses.
    const key = ['trade', id, name, o.color, Math.min(256, o.amount ?? 1), d <= 49].join('/');
    cache.prop(g, key, o, () => drawProp(g, o, leaves));
    return true;
  }
  // Limit ornate props to the walkable foreground. Keep compact proxies
  // farther away so a market square cannot crowd the rest of the map out.
  if (
    (near || (o.serial && d <= 196)) &&
    (/^(?:metal |wooden )?chest$/.test(name) || [0xe40, 0xe41, 0xe42, 0xe43, 0xe7c, 0x9ab].includes(id))
  ) {
    const desc = chest(o);
    kit(g, 'chest', rig(g, x, y, z, desc.angle, 0.55).point, desc.wood, desc.trim);
    if (leaves && o.serial && leaves.length < 108) leaves.push(desc);
    else drawChestLid(g, desc, 0);
  } else if (near && /^(?:small |large |medium )?crate$|^(?:strong|wooden|metal) box$/.test(name)) {
    const w = name.includes('small') || name.includes('box') ? 0.39 : 0.552;
    const { point } = rig(g, x, y, z, id % 2 ? east : 0, w);
    const h = (o.height || 3) / 7 / (w * 1.5);
    kit(
      g,
      'box_large',
      (a, b, c) => point(a, b * h, c),
      o.color ?? (name.startsWith('metal') ? iron : 0xa16e43),
      name.includes('box') ? brass : iron,
    );
  } else if (near && /^(?:water )?barrel$|^keg$/.test(name)) {
    const keg = name === 'keg',
      full = d <= 36 && id !== 0xfae;
    const { point } = rig(g, x, y, z, 0, keg ? 0.28 : full ? 0.414 : 0.73);
    const height = keg ? 1 : (o.height || 5) / 7 / (full ? 0.828 : 0.745);
    kit(
      g,
      keg ? 'keg' : full ? 'barrel_large' : 'barrel_small',
      (a, b, c) => point(a, b * height, c),
      o.color ?? 0x98603d,
      iron,
    );
    if (name === 'water barrel') g.cone(x, y + 5 / 7 - 0.02, z, 0.283, 0.283, 0.026, 0x4a879c, 10, 1, 2);
  } else if (near && /^(wooden )?chair$|^stool$/.test(name)) {
    const angle = [Math.PI, east, 0, -east][(id + 2) & 3];
    kit(
      g,
      name === 'stool' ? 'stool' : 'chair',
      rig(g, x, y, z, angle, 1.02).point,
      o.color ?? 0x885735,
      iron,
    );
  } else if ((id >= 0xf06 && id <= 0xf0e) || /\bbottles?\b|\bpotion$|^flask$/.test(name)) {
    if (o.serial || d <= 256 || g.remaining > 1600) bottle(g, o, near);
  } else if (id >= 0xeed && id <= 0xef2) {
    if (o.serial || d <= 225 || g.remaining > 1600) coins(g, o, near);
  } else if (id === 0x1011 || (id >= 0x1769 && id <= 0x176b) || /\bkey$/.test(name)) {
    if (!near) {
      if (o.serial || g.remaining > 1600)
        g.box(x, y + 0.012, z, 0.225, 0.044, 0.074, o.color ?? brass, 1, 16);
      return true;
    }
    const ring = name === 'key ring' || id === 0x1011 || (id >= 0x1769 && id <= 0x176b);
    const { point } = rig(g, x, y + 0.019, z, 1.09, 0.49);
    kit(
      g,
      ring ? 'keyring' : 'key',
      (u, v, w) => (ring ? point(u, v, w) : point(u - 0.25, w + 0.07, v)),
      null,
      o.color ?? (id === 0x100f ? brass : 0xa6a6a6),
    );
  } else if (near && /^(?:plate|platter of food|food|cooked bird%s%|roast pig%s%)$/.test(name)) {
    const food = name !== 'plate';
    kit(g, food ? 'plate_food_B' : 'plate', rig(g, x, y, z, 0.36, food ? 0.704 : 0.46).point);
  } else if (name === 'roast pig%s%' || name === 'cooked bird%s%') {
    g.cone(x, y, z, 0.31, 0.314, 0.032, 0xba946c, 7, 1, 15);
    g.cone(x, y + 0.032, z, 0.246, 0.126, 0.213, 0xae562f, 6, 1, 15);
  } else if (near && name === 'candle' && o.flags & 0x800000) {
    // The candle kit shares material zero between wick and wax. Remap
    // its four wax swatches only. The flame keeps its emissive surface.
    const surface =
      o.color == null
        ? g
        : {
            face(a, b, c, base, brightness, mat) {
              const wax = waxTone.get(base);
              const color = mat === 0 && wax != null ? tint(o.color, wax) : base;
              g.face(a, b, c, color, brightness, mat);
            },
          };
    kit(surface, 'candle_lit', rig(g, x, y, z, 0.15, 0.43).point);
  } else return drawCurio(g, o, near) || provisions(g, o, near) || smallGoods(g, o, near);
  return true;
}
const waxTone = new Map([
  [0xbda48c, 0.79],
  [0xdccfc1, 1],
  [0xe3d9cf, 1.04],
  [0xf6f3ef, 1.17],
]);
