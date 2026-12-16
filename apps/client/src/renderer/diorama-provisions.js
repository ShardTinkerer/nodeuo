import { rig } from './diorama-craft.js';
import { kit } from './diorama-kaykit.js';

const food =
  /bowl|soup|^pot$|dirty pot|pot%s%|^(?:dirty )?pan\b|\bjar|\bcheese|^ham\b|sliced ham|steak|lettuce|cabbage|onion|carrot|potato|turnip|melon|pumpkin|squash|gourd|grape bunch|\bcorn\b|pie%|muffin|cake|sausage|raw ribs|^fish$|small fish|raw bird|plate of food|dirty plate|egg%s%/;
export function provisions(g, o, near) {
  const { name = '', id, x, y, z } = o;
  if (!food.test(name) || /^(plant|fruit) bowl|corner|cornice|cornucopia|unicorn/.test(name)) return false;
  const crop =
    /lettuce|cabbage|onion|carrot|turnip|melon|pumpkin|squash|gourd|corn/.test(name) &&
    !name.includes('bowl');
  if (!near && !o.serial) {
    if (g.remaining <= 1600) return true;
    if (name === 'corn stalk') {
      g.cone(x, y, z, 0.06, 0.025, 1.22, 0x899751, 4, 1, 10);
      g.cone(x, y + 0.38, z, 0.045, 0.166, 0.526, 0x819145, 5, 1, 10);
    } else if (crop)
      g.cone(x, y, z, 0.196, 0.137, 0.24, /pumpkin|squash|carrot/.test(name) ? 0xb46229 : 0x72803e, 5, 1, 10);
    else if (/plate|pan\b|bowl|soup|pot\b/.test(name)) {
      const plate = /plate|pan/.test(name);
      g.cone(
        x,
        y,
        z,
        0.169,
        0.225,
        plate ? 0.048 : 0.14,
        /wooden/.test(name) ? 0x9a6542 : 0x938b81,
        6,
        1,
        16,
      );
    } else if (/\bjar/.test(name)) {
      g.cone(x, y, z, 0.134, 0.089, 0.297, 0xad7241, 6, 1, 11);
    } else if (/fish|sausage|steak|rib/.test(name)) {
      g.box(x, y, z, 0.376, 0.117, 0.148, /fish/.test(name) ? 0x778588 : 0xa65233, 1, 15);
    } else {
      const c = /ham|bird/.test(name)
        ? 0xa95736
        : /cheese/.test(name)
          ? 0xe89b34
          : /grape/.test(name)
            ? 0x68375c
            : 0xc58841;
      g.cone(x, y, z, 0.204, 0.153, 0.167, c, 6, 1, 15);
    }
    return true;
  }
  const { point, oval, taper, link, tri } = rig(g, x, y + 0.007, z, id % 2 ? 0.61 : -0.66);
  const model = (key, scale, base = 0) =>
    kit(g, key, (u, v, w) => point(u * scale, v * scale + base, w * scale));
  const produce = (key, scale, base) => model('food_ingredient_' + key, scale, base);
  if (name.includes('bowl') || name.includes('soup')) {
    model('bowl', 0.48);
    if (/stew|soup/.test(name)) model('stew_bowl', 0.461, -0.027);
    else if (/potatoes/.test(name)) produce('potato', 0.25, 0.134);
    else if (/ of |dough/.test(name))
      oval(
        0,
        0.122,
        0,
        0.175,
        0.064,
        0.175,
        /flour|dough/.test(name) ? 0xe4cf9a : /corn|carrot/.test(name) ? 0xf89330 : 0x7d9138,
      );
  } else if (/\bpan\b/.test(name)) model('pan_A', 0.51);
  else if (/\bpot/.test(name) && !name.includes('potato'))
    model(/dirty/.test(name) ? 'pot_A_stew' : 'pot_A', 0.56);
  else if (/\bjar/.test(name)) {
    const count = name.endsWith('jars') ? 3 : 1;
    for (let i = 0; i < count; i++)
      kit(g, /empty/.test(name) ? 'jar_A_small' : 'jar_C_medium', (u, v, w) =>
        point(u * 0.48 + (i - 1) * 0.281 * (count > 1), v * 0.48, w * 0.48),
      );
  } else if (name.includes('cheese')) {
    if (name.includes('wheel')) taper(0, 0, 0, 0.274, 0.274, 0.271, 0.271, 0.17, 0xe89b34, 15, 12);
    else produce('cheese', 0.39);
  } else if (name.includes('ham')) produce('ham', 0.485, 0.202);
  else if (/steak|ribs/.test(name)) produce('steak', 0.41, 0.016);
  else if (/lettuce|cabbage/.test(name)) produce('lettuce', 0.56);
  else if (/onion|turnip/.test(name)) produce('onion', 0.42);
  else if (/potato/.test(name)) produce('potato', 0.39, 0.151);
  else if (/carrot/.test(name)) {
    if (name === 'carrots') produce('carrot', 0.55, 0.064);
    else kit(g, 'food_ingredient_carrot', (u, v, w) => point(u * 0.39, 0.109 + w * 0.39, v * 0.39));
  } else if (/ear.*of corn/.test(name)) {
    link([-0.176, 0.077, 0], [0.157, 0.077, 0], 0.07, 0.049, 0xf6bc47, 15, 7);
    tri([-0.201, 0.05, 0], [0.069, 0.048, 0.124], [-0.056, 0.107, 0.058], 0x819145, 10);
  } else if (/corn/.test(name)) {
    link([0, 0, 0], [0.04, 1.22, 0], 0.024, 0.018, 0x899751, 10);
    for (let k = 0; k < 4; k++) {
      const s = k % 2 ? 1 : -1,
        h = 0.24 + k * 0.192;
      tri([0, h, 0], [0, h, 0.09], [s * 0.38, h + 0.27, 0.04], 0x819145, 10);
      oval(s * 0.057, h + 0.19, 0, 0.046, 0.169, 0.052, 0xf6bc47, 15, 5);
    }
  } else if (/pumpkin|melon|squash|gourd/.test(name)) {
    const c = name.includes('melon') ? 0x728444 : 0xe37c26;
    for (let i = 0; i < 8; i++)
      oval(0.159 * Math.cos(i * 0.785), 0.218, 0.159 * Math.sin(i * 0.785), 0.126, 0.21, 0.128, c, 15, 5);
    link([0, 0.33, 0], [0.072, 0.53, 0], 0.042, 0.029, 0x6f6034, 3);
  } else if (name.includes('fish')) {
    oval(0, 0.061, 0, 0.209, 0.061, 0.092, 0x778588, 16);
    tri([0.132, 0.065, 0], [0.26, 0.051, 0.089], [0.29, 0.061, -0.099], 0x587879, 16);
    oval(-0.128, 0.112, 0, 0.018, 0.014, 0.017, 0x292219, 16, 5);
  } else if (name.includes('plate') || name.includes('bird')) model('plate_food_B', 0.57);
  else if (name.includes('sausage'))
    link([-0.18, 0.065, 0.09], [0.18, 0.065, -0.09], 0.063, 0.068, 0xa65233, 15, 8);
  else if (/cake|pie/.test(name)) {
    taper(0, 0, 0, 0.203, 0.203, 0.243, 0.243, 0.15, 0xc58245, 15, 10);
    taper(0, 0.15, 0, 0.241, 0.241, 0.192, 0.192, 0.041, 0xffdfa6, 15, 10);
  } else
    for (let i = 0; i < 5; i++)
      oval(
        0.109 * Math.cos(i * 1.257),
        0.083,
        0.112 * Math.sin(i * 1.257),
        0.069,
        0.082,
        0.069,
        /grape/.test(name) ? 0x68375c : /egg/.test(name) ? 0xe2d6ae : 0xc58841,
        15,
        5,
      );
  return true;
}
