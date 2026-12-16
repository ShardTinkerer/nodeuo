// Reuse the same stylised mesh in the world, in the portrait and in
// camera space. Only the local transform changes when an item is worn.
import { FLAG_WEARABLE } from '../shared/tiledata-flags.js';
import { drawEquipment, equipmentStyle } from './diorama-equipment.js';
import { tome, arcaneStaff, isLantern } from './diorama-wardrobe.js';
import { isFolio } from './diorama-folio.js';
import { LEATHER } from './diorama-outfit.js';
import { tint } from './diorama-craft.js';

export function gripStyle(item, side) {
  if (!item || item.custom) return;
  if (isLantern(item)) return 'lantern';
  if (isFolio(item)) return 'book';
  return equipmentStyle({
    id: item.id ?? item.itemId ?? 0,
    name: item.name,
    flags: FLAG_WEARABLE,
    layer: side < 0 ? 2 : 1,
  });
}

function inclination(style, reach) {
  if (style === 'shield' || style === 'kite') return -0.07;
  return style === 'staff' ? 0.159 + reach * 0.76 : 0.28 + 1.07 * reach;
}

// Keep the knuckle line parallel to the handle. During a swing the
// handle can pivot inside the palm as the wrist reaches its limit.
export function gripPitch(style, reach) {
  if (!style || style === 'book' || style === 'crescent' || style === 'lantern') return 0;
  return -Math.min(0.47, inclination(style, reach));
}

// Blend from the walking socket before solving the elbow. Both the
// object and the fingers are attached to the resulting palm.
export function carry(target, style, side, amount) {
  const [out, high, forward] =
    style === 'staff'
      ? [0.327, 1.102, 0.294]
      : style === 'book'
        ? [0.178, 1.079, 0.278]
        : style === 'shield' || style === 'kite'
          ? [0.358, 0.968, 0.274]
          : style === 'lantern'
            ? [0.361, 0.912, 0.238]
            : [0.317, 0.951, 0.276];
  target[0] += amount * (side * out - target[0]);
  target[1] += amount * (high - target[1]);
  target[2] += amount * (forward - target[2]);
}

export function wield(r, p, item, side, reach = 0, scale = 1, portrait = false, style) {
  if (!item) return false;
  const o = {
    id: item.id ?? item.itemId ?? 0,
    name: item.name?.toLowerCase() ?? '',
    color: item.color,
    flags: FLAG_WEARABLE,
    layer: side < 0 ? 2 : 1,
    x: 0,
    y: 0,
    z: 0,
  };
  const k = style ?? equipmentStyle(o);
  if (k === 'book') {
    tome(r, [p[0] - side * 0.041, p[1] - 0.031, p[2] + 0.039], item.color, item, false, portrait);
    return true;
  }
  if (!k || ['crescent', 'quiver'].includes(k)) return false;
  const disc = k === 'shield' || k === 'kite';
  const angle = (o.id % 4) * 0.337 - 0.514;
  const cs = Math.cos(angle),
    sn = Math.sin(angle);
  const tilt = inclination(k, reach);
  const co = Math.cos(tilt),
    si = Math.sin(tilt);
  if (k === 'staff') {
    const t = scale * (/wand|scepter/.test(o.name) ? 1.22 : 1.91);
    arcaneStaff(
      r,
      o,
      (x, h) => [p[0] + x * scale + side * h * t * 0.061, p[1] + h * t * co, p[2] + h * t * si],
      scale,
      portrait,
    );
    return true;
  }
  const shift = disc ? 0 : 0.22;
  function local([u, v, w]) {
    const x = u * cs - w * sn;
    const y = (u * sn + w * cs) * (disc ? -1 : 1) + shift;
    // The decorated top of a dropped shield faces away from the character.
    // The reverse is visible in the first-person camera.
    const z = disc ? 0.064 + v : 0.067 - v;
    return [
      p[0] + scale * (x + (disc ? 0 : side * 0.105 * y)),
      p[1] + scale * (y * co - z * si),
      p[2] + scale * (y * si + z * co),
    ];
  }
  const drawn = drawEquipment(
    {
      count: 0,
      face(a, b, c, col, light, m) {
        r.tri(local(a), local(b), local(c), col, m, light);
      },
      quad(a, b, c, d, col, light, m) {
        r.quad(local(a), local(b), local(c), local(d), col, m, light);
      },
    },
    o,
    true,
  );
  if (drawn && disc && (item.id != null || item.itemId != null)) {
    // Inside face visible in first person. Keep the existing brass straps,
    // with an inset of dyed leather and a pair of rivets at each end.
    const size = k === 'kite' ? 1 : /buckler|small/.test(o.name) ? 0.73 : /large/.test(o.name) ? 1.133 : 1;
    const inner = k === 'kite' ? 0.017 : 0.022;
    if (portrait && k === 'shield') {
      const rim = (u, d) => local([0.261 * size * Math.sin(u), d, 0.282 * size * Math.cos(u)]);
      const trim = o.color ?? 0xbf9759;
      for (let i = 0; i < 40; i++) {
        const a = (i * Math.PI) / 20,
          b = ((i + 1) * Math.PI) / 20;
        r.link(rim(a, 0.054), rim(b, 0.054), 0.011, 0.011, trim, 16, 6);
        if (i % 2 === 0) r.oval(...rim(a, 0.066), 0.006, 0.006, 0.006, 0xeac88b, 16, 6);
      }
    }
    const stamp = (x, z, depth = 0) =>
      local([size * (x * cs + z * sn), inner - depth, size * (z * cs - x * sn)]);
    // Close the visible gap between the inside face and the palm.
    const grasp = (s) => stamp(0, (s * 0.087) / size, inner + 0.064);
    r.link(grasp(-1), grasp(1), 0.021 * scale, 0.021 * scale, 0x613a28, LEATHER, 5);
    for (const sign of [-1, 1]) {
      r.link(grasp(sign), stamp(0, sign * 0.137), 0.02 * scale, 0.031 * scale, 0xa57b40, 16, 5);
      const x = sign * 0.151;
      r.quad(
        stamp(x - 0.012, -0.109),
        stamp(x + 0.012, -0.109),
        stamp(x + 0.012, 0.109),
        stamp(x - 0.012, 0.109),
        tint(item.color ?? 0x895432, 0.78),
        LEATHER,
      );
      for (const d of [-1, 1]) {
        const z = 0.091 * d;
        const top = stamp(x, z - 0.009, 0.001),
          bottom = stamp(x, z + 0.009, 0.001);
        r.tri(top, bottom, stamp(x + 0.009, z, 0.003), 0xf0cd88, 16);
        r.tri(top, bottom, stamp(x - 0.009, z, 0.003), 0x92632e, 16);
      }
    }
  }
  return drawn;
}
