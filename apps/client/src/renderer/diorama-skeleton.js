// Forward kinematics on a small tree of rigid bones. +Z runs down a bone,
// pitch angles raise its tip, yaw turns to the right. Every descendant
// inherits the new axes, including details like teeth, horns and webbing.
// Coordinates are model local, so world heading and scale are applied once.
const X = [1, 0, 0],
  Y = [0, 1, 0],
  Z = [0, 0, 1];
const blend = (a, b, c, s) => [a[0] * c + b[0] * s, a[1] * c + b[1] * s, a[2] * c + b[2] * s];
export function at(j, x = 0, y = 0, z = 0) {
  const { p, u, v, w } = j;
  return [
    p[0] + x * u[0] + y * v[0] + z * w[0],
    p[1] + x * u[1] + y * v[1] + z * w[1],
    p[2] + x * u[2] + y * v[2] + z * w[2],
  ];
}
export function rootJoint(x, y, z) {
  return { p: [x, y, z], u: X, v: Y, w: Z };
}
// A two-link elbow or knee. Keep bone lengths fixed during the arm sweep
// and weight transfer. A pole vector picks the bend direction independently
// of the target so both sides fold outwards, including in the saddle.
export function hinge(root, target, upper, lower, pole) {
  const delta = target.map((value, i) => value - root[i]);
  const distance = Math.hypot(...delta);
  const axis = distance > 1e-6 ? delta.map((v) => v / distance) : Z;
  const reach = Math.min(upper + lower - 0.002, Math.max(Math.abs(upper - lower) + 0.002, distance));
  const along = (upper * upper - lower * lower + reach * reach) / (2 * reach);
  const height = Math.sqrt(Math.max(0, upper * upper - along * along));
  function project(p) {
    const dot = p[0] * axis[0] + p[1] * axis[1] + p[2] * axis[2];
    return p.map((v, i) => v - dot * axis[i]);
  }
  let across = project(pole);
  if (Math.hypot(...across) < 1e-5) across = project(Math.abs(axis[1]) < 0.92 ? Y : X);
  const scale = height / Math.hypot(...across);
  return {
    joint: root.map((v, i) => v + axis[i] * along + across[i] * scale),
    end: root.map((v, i) => v + axis[i] * reach),
  };
}
export function bone(parent, length, pitch = 0, yaw = 0) {
  const cy = Math.cos(yaw),
    sy = Math.sin(yaw),
    cp = Math.cos(pitch),
    sp = Math.sin(pitch);
  const u = blend(parent.u, parent.w, cy, -sy);
  const forward = blend(parent.w, parent.u, cy, sy);
  const w = blend(forward, parent.v, cp, sp),
    v = blend(parent.v, forward, cp, -sp);
  return { p: blend(parent.p, w, 1, length), u, v, w };
}
// The projection advances in the mobile's forward direction, including
// north and west. A planted foot travels backwards at walking speed, then
// rolls through the toe as the opposite leg takes the character's weight.
export function walkingPose(p, dir, running) {
  if (!p.moving) return { stride: 0, lift: 0 };
  const along = [-p.y, (p.x - p.y) / 2, p.x, (p.x + p.y) / 2, p.y, (p.y - p.x) / 2, -p.x, -(p.x + p.y) / 2][
    dir
  ];
  const angle = along * Math.PI;
  const support = Math.cos(angle);
  // The straight part of the trace cancels one tile of root translation
  // per phase unit. A short quadratic roll removes the velocity jump at
  // toe-off. Diagonal steps travel sqrt(2) world units per server tile.
  const raw = Math.asin(Math.sin(angle)) / Math.PI;
  const start = dir % 2 ? (running ? 0.167 : 0.125) : running ? 0.317 : 0.198;
  const roll = Math.max(0, Math.abs(raw) - start);
  const stride =
    Math.sign(raw) * (Math.abs(raw) - (roll * roll) / (1 - 2 * start)) * (dir % 2 ? Math.SQRT2 : 1);
  const lift = support * (running ? 0.152 : 0.091) * (1 - 0.24 * support * support);
  return { stride, lift };
}

// Animation is driven by the same sampled frame/step as the sprite.
// No private timers: two views of a pose have identical meshes and hit tests.
export function motion(m) {
  const phase = ((m.frame ?? 0) * 6.28318530718) / Math.max(3, m.frames || 8);
  const cycle = (1 - Math.cos(phase)) * 0.5;
  const heavy = m.style === 'overhead' || /plate|chain|ringmail/.test(m.gear?.[13]?.name);
  const t = Math.max(0, Math.min(1, phase / (Math.PI * 2)));
  const peak = heavy ? 0.588 : 0.473;
  const windup = m.action === 'attack' ? Math.max(0, Math.sin((t * Math.PI) / peak)) : 0;
  const strike = m.action === 'attack' || m.action === 'archery' || m.action === 'cast';
  return {
    step: m.stride ?? 0,
    lift: m.lift ?? (m.stride ?? 0) * 0.39,
    wave: Math.sin(phase),
    turn: Math.cos(phase),
    attack:
      m.action === 'attack'
        ? Math.sin(0.5 * Math.PI * (t > peak ? (1 - t) / (1 - peak) : t / peak)) ** (heavy ? 4 : 2)
        : strike
          ? cycle
          : 0,
    recoil: m.action === 'hit' ? Math.sin(Math.PI * Math.sqrt(t)) ** 2 : 0,
    guard: m.action === 'block' ? cycle : 0,
    evade: m.action === 'dodge' ? cycle : 0,
    breath: m.breath ?? 0,
    windup,
    heavy,
  };
}
