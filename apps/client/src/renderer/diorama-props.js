import { rig } from './diorama-craft.js';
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
  const { point } = rig(g, x, y + 0.015, z, 0.46, n > 1 ? 0.49 : 0.54);
  if (n > 1) kit(g, 'coin_stack_small', point, null, c);
  else kit(g, 'coin', (u, v, w) => point(u, v * 0.56 + 0.034, w), null, c);
  if (n >= 50)
    for (const s of [-1, 1]) {
      const count = Math.min(s > 0 ? 7 : 4, Math.ceil(Math.log2(n) * 0.65));
      for (let i = 0; i < count; i++)
        g.cone(x + s * 0.227, y + 0.017 + i * 0.029, z + 0.168, 0.087, 0.087, 0.025, c, 9, 1, 16);
    }
}
export function drawProp(g, o, leaves) {
  const { x, y, z, id, name = '' } = o,
    d = x * x + z * z;
  const near = d <= 100 && g.count < 175000;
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
    if (d <= 256) bottle(g, o, near);
  } else if (id >= 0xeed && id <= 0xef2) {
    if (d <= 225) coins(g, o, near);
  } else if (id === 0x1011 || (id >= 0x1769 && id <= 0x176b) || /\bkey$/.test(name)) {
    if (!near) return true;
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
  } else if (near && name === 'candle' && o.flags & 0x800000) {
    kit(g, 'candle_lit', rig(g, x, y, z, 0.15, 0.43).point);
  } else return provisions(g, o, near) || smallGoods(g, o, near);
  return true;
}
