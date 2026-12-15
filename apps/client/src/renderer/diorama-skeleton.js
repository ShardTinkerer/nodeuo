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
// Animation is driven by the same sampled frame/step as the sprite.
// No private timers: two views of a pose have identical meshes and hit tests.
export function motion(m) {
  const phase = ((m.frame ?? 0) * 6.28318530718) / Math.max(3, m.frames || 8);
  const strike = m.action === 'attack' || m.action === 'archery' || m.action === 'cast';
  return {
    step: m.stride ?? 0,
    wave: Math.sin(phase),
    turn: Math.cos(phase),
    attack: strike ? 0.5 - 0.5 * Math.cos(phase) : 0,
    recoil: m.action === 'hit' ? 0.5 - 0.5 * Math.cos(phase) : 0,
  };
}
