import { tint } from './diorama-craft.js';

const leather = 0x482b1b;
const brass = 0xab8043;
const smooth = (t) => t * t * (3 - 2 * t);

// This is presentation only. The server alone can change equipment layer 25.
// Never keep the old mount visible, turn an illusion into a real mount or
// move the character's tile. A new action interrupts the scramble immediately.
export function mountingPose(state, actor, old, now) {
  if (actor.action || actor.stride || actor.lift || actor.ghost || actor.sitting) {
    delete state.seatAt;
    return false;
  }
  if (old && !old.ghost && Boolean(old.mounted) !== Boolean(actor.mounted)) state.seatAt = now;
  const t = (now - state.seatAt) / (actor.mounted ? 570 : 410);
  if (!(t >= 0 && t < 1)) return false;
  actor.seating = Math.round(t * 24) / 24;
  return true;
}

export function riding(m) {
  const seat = m.mounted ? 0.612 : 0;
  if (m.seating == null) return { rise: seat, side: 0, sweep: 0 };
  const t = m.seating;
  // Step into the stirrup from the near side and lift the other leg over
  // the cantle. On descent the rider lands in a short crouch.
  const up = m.mounted ? smooth(t) : 1 - smooth(Math.min(1, t / 0.78));
  const sweep = Math.sin(Math.PI * up);
  return {
    rise:
      up * 0.612 +
      0.227 * sweep -
      (!m.mounted && t > 0.72 ? 0.074 * Math.sin((Math.PI * (t - 0.72)) / 0.28) : 0),
    side: -0.54 * (m.mounted ? 1 - up : sweep * 0.57),
    sweep,
  };
}

// Neck and tack use the same local displacement. Keep the two rooting
// points inside the chest while the poll follows the beat of the gait.
export function saddleRise(m) {
  // The barrel and tack move together. The rider absorbs only a small
  // residual displacement in the knees as the hooves finish planting.
  const lift = m.lift ?? (m.stride ?? 0) * 0.377;
  return Math.abs(lift) * 0.43 - Math.min(0.025, (m.brace ?? 0) * 0.45);
}

export function equinePose(m) {
  const step = m.stride ?? 0;
  const lift = m.lift ?? step * 0.377;
  const moving = !!(step || lift);
  const t = m.wildTick == null ? 0 : m.wildTick * 0.083 + (m.serial ?? 0) * 0.94;
  const graze =
    moving || !t || m.mounted || m.action || m.fall != null
      ? 0
      : Math.max(0, Math.sin(t * 0.56) * 3 - 2) ** 2;
  const pitch =
    -1.39 * graze -
    (moving ? lift * (m.running ? 1.2 : 0.83) : 0.044 * Math.sin(t * 1.74)) -
    (m.pitchForward ?? 0) * 0.53 +
    (m.brace ?? 0) * 0.74;
  const yaw =
    (moving ? -step * 0.117 : 0.085 * Math.sin(t * 0.75)) - (m.saddleRoll ?? 0) * 0.46 + (m.bank ?? 0) * 1.69;
  const sp = Math.sin(pitch),
    cp = Math.cos(pitch),
    sy = Math.sin(yaw),
    cy = Math.cos(yaw);
  const point = ([x, y, z]) => {
    const dy = y - 1.13,
      dz = z - 0.33;
    const h = dy * cp + dz * sp,
      f = dz * cp - dy * sp;
    return [x * cy + f * sy, 1.13 + h + saddleRise(m) - 0.136 * graze, 0.33 + f * cy - x * sy];
  };
  return {
    point,
    flick: (s) => Math.pow(Math.max(0, Math.sin(t * 2.67 + s * 0.65)), 10) * (t ? 1 : 0),
    tail: 0.128 * Math.sin(t * 1.39) + 0.184 * Math.sin(t * 3.2) ** 7,
    mane: Math.sin(t * 2.8) * 0.012 - step * 0.17 + (m.drape ?? 0) * 0.2,
    graze,
  };
}

export function bendNeck(r, { point }) {
  return {
    link: (a, b, ...args) => r.link(point(a), point(b), ...args),
    sweep: (rows, guide, ...args) =>
      r.sweep(
        rows.map(([p, ...shape]) => [point(p), ...shape]),
        guide,
        ...args,
      ),
    quad: (a, b, c, d, ...args) => r.quad(point(a), point(b), point(c), point(d), ...args),
    tri: (a, b, c, ...args) => r.tri(point(a), point(b), point(c), ...args),
    oval: (x, y, z, ...args) => r.oval(...point([x, y, z]), ...args),
    taper: (x, y, z, ...args) => r.taper(...point([x, y, z]), ...args),
  };
}

// Anchors are already in the mount's frame. Transform the solved palm back
// out of the rider frame once, including recoil and attacks.
export function reinEnd(palm, turn, sway, height, shift) {
  const c = Math.cos(turn),
    s = Math.sin(turn);
  return [sway + palm[0] * c + palm[2] * s, height + palm[1], shift + palm[2] * c - palm[0] * s];
}
export function reins(r, m, side, palm, build) {
  const bit = equinePose(m).point([0.117 * side, 1.457, 1.178]);
  const start = [bit[0] * (build?.[0] ?? 1), bit[1], bit[2] * (build?.[2] ?? 1)];
  // A busy hand releases the leather at the saddle horn.
  const end = palm ?? [side * 0.097, 1.408, 0.231];
  const mid = [
    (side * 0.29 + end[0]) * 0.61 + (m.saddleRoll ?? 0) * 0.32,
    (start[1] + end[1]) * 0.5 - (palm ? 0.132 : 0.197) + (m.seatBob ?? 0) * 0.42,
    0.647,
  ];
  r.link(start, mid, 0.014, 0.011, leather, 3, 5);
  r.link(mid, end, 0.011, 0.012, leather, 3, 5);
}

export function saddleTrim(r, s, bob, base) {
  const hem = tint(base, 0.69);
  const x = 0.414 * s;
  for (let i = 0; i < 6; i++) {
    const z = -0.386 + 0.112 * i,
      y = 0.874 - 0.016 * i + bob;
    r.tri([x, y + 0.014, z], [x, y, z + 0.112], [x, y - 0.116, z + 0.057], i % 2 ? base : hem, 15);
  }
  r.link([x, 0.874 + bob, -0.386], [x, 0.777 + bob, 0.295], 0.013, 0.013, brass, 16, 5);
  r.link([0.059 * s, 1.397 + bob, 0.234], [0.226 * s, 1.304 + bob, 0.269], 0.049, 0.057, leather, 3, 6);
  r.link([0, 1.438 + bob, -0.205], [0.286 * s, 1.311 + bob, -0.26], 0.057, 0.06, leather, 3, 6);
}

export function stirrup(legs, s, ankle) {
  const [x, y, z] = ankle;
  const top = [x + s * 0.018, y + 0.147, z + 0.091];
  legs.link([s * 0.334, 0.708, 0.079], top, 0.021, 0.015, leather, 3, 4);
  for (const edge of [-1, 1])
    legs.link(top, [x + 0.102 * edge, y - 0.111, z + 0.09], 0.012, 0.014, brass, 16, 4);
  legs.link([x - 0.107, y - 0.112, z + 0.09], [x + 0.107, y - 0.112, z + 0.09], 0.018, 0.018, brass, 16, 5);
}
