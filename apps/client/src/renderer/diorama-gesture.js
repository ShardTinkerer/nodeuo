import { rig, tint } from './diorama-craft.js';
import { armament, moonArc } from './diorama-wardrobe.js';

// Camera space, +Z towards the aim point. Keep the centre clear when
// extending the arm so that small creatures remain visible.
export function drawGesture(g, player, motion) {
  if (!player?.humanoid || player.ghost || !motion) return;
  const gear = player.gear ?? {};
  const glove = gear[7];
  const skin = glove?.color ?? (glove ? 0x594431 : (player.color ?? 0xba815d));
  const sleeve = (gear[22] ?? gear[19] ?? gear[13] ?? gear[5])?.color ?? 0x3e4b45;
  const archery = motion.kind === 'archery' || (motion.kind === 'attack' && armament(gear) === 'archery');
  const cast = motion.kind === 'cast',
    t = motion.t;
  const reach = Math.sin(Math.PI * Math.pow(t, cast ? 0.78 : 0.67));
  const r = rig(g, 0, 0, 0),
    { oval, link, tri } = r;
  const loose = t < 0.63 ? 1 - (1 - t / 0.63) ** 2 : Math.exp(-34 * (t - 0.63));
  const other = [0.246 - 0.154 * reach, -0.283 + 0.164 * reach, 0.52 - 0.147 * loose];
  for (const s of cast || archery ? [-1, 1] : [1]) {
    let x = s * (0.38 - reach * (cast ? 0.115 : 0.26)),
      y = -0.44 + reach * (cast ? 0.28 : 0.34),
      z = 0.24 + reach * (cast ? 0.27 : 0.45);
    if (archery) {
      if (s > 0) [x, y, z] = other;
      else {
        x = -0.267 + 0.078 * reach;
        y = -0.334 + 0.254 * reach;
        z = 0.526 + 0.311 * reach;
        const glow = loose > 0.196 ? [other[0] - 0.031, other[1] + 0.029, other[2] + 0.086] : null;
        moonArc(r, [x, y, z + 0.046], 0.752, loose, (gear[2] ?? gear[1])?.color, glow);
      }
    }
    const wrist = [x, y, z];
    const elbow = [s * 0.39, -0.43, 0.08];
    const along = (k) => elbow.map((v, i) => v + (wrist[i] - v) * k);
    link(elbow, along(0.69), 0.096, 0.069, sleeve, 15, 9);
    link(along(0.66), wrist, 0.075, 0.05, 0x56372b, 15, 9);
    for (const k of [0.66, 0.89])
      link(along(k), along(k + 0.032), k < 0.7 ? 0.078 : 0.061, k < 0.7 ? 0.078 : 0.061, 0xb38a51, 16, 9);
    oval(x, y + 0.012, z + 0.04, 0.063, 0.048, 0.077, skin, 17);
    if (!cast && glove) {
      const p = [x, y + 0.061, z + 0.022];
      for (let j = -1; j < 2; j++)
        link(
          [x + j * 0.022, y + 0.032, z],
          [p[0] + j * 0.014, p[1], p[2] + 0.021],
          0.006,
          0.014,
          0x956c38,
          16,
          5,
        );
    }
    for (let i = 0; i < 4; i++) {
      const d = (i - 1.5) * s;
      const base = [x + d * 0.026, y + 0.018, z + 0.086];
      const tip = [
        x + d * (cast ? 0.051 : 0.026),
        y + (cast ? 0.078 - 0.009 * i : -0.022),
        z + (cast ? 0.162 : 0.112),
      ];
      const mid = [(base[0] + tip[0]) / 2, y + (cast ? 0.066 : 0.029), (base[2] + tip[2]) / 2];
      link(base, mid, 0.015, 0.013, skin, 15, 6);
      link(mid, tip, 0.013, 0.01, tint(skin, 0.93), 15, 6);
      oval(...mid, 0.014, 0.014, 0.015, skin, 15, 5);
    }
    link(
      [x - s * 0.041, y, z + 0.03],
      [x - s * (cast ? 0.095 : 0.044), y - 0.015, z + 0.098],
      0.024,
      0.016,
      skin,
      15,
    );
    if (cast) {
      const pulse = reach * reach;
      const col = motion.tint ?? 0x79c6ce;
      const point = (i, r, z0) => [
        x + Math.sin(i * 0.392699) * r,
        y + 0.097 + Math.cos(i * 0.392699) * r,
        z + 0.207 + z0,
      ];
      if (pulse > 0.003) {
        for (let j = 0; j < 32; j++) {
          const a = j * 0.5 + s * t * 4.8;
          const ray = (p, r) => point(p, r * pulse, 0.006);
          r.quad(ray(a, 0.124), ray(a + 0.5, 0.124), ray(a + 0.5, 0.122), ray(a, 0.122), col, 18);
          r.quad(ray(a, 0.108), ray(a + 0.5, 0.108), ray(a + 0.5, 0.106), ray(a, 0.106), 0xffd989, 1);
          if (j % 4 === 0) {
            const h = ray(a, 0.144),
              base = ray(a, 0.097);
            tri(h, ray(a - 0.165, 0.121), base, 0xf9e1ac, 1);
            tri(base, ray(a + 0.165, 0.121), h, col, 18);
            const d = -a + 3;
            tri(ray(d, 0.046), ray(d + 0.347, 0.067), ray(d + 1.94, 0.085), col, 18);
            tri(ray(d + 0.119, 0.088), ray(d + 0.713, 0.088), ray(d + 0.491, 0.105), col, 18);
          } else {
            tri(ray(a, 0.119), ray(a - 0.18, 0.111), ray(a + 0.14, 0.113), col, 1);
          }
          if (j % 3 === 0) {
            const b = a * 0.937 + 4;
            tri(ray(b, 0.047), ray(b + 0.191, 0.016), ray(b + 0.339, 0.039), col, 1);
            const u = a + t * 11,
              d = 0.156 + 0.014 * Math.sin(t * 8 + j);
            tri(ray(u, d), ray(u + 0.091, d + 0.011), ray(u + 0.18, d + 0.003), 0xf7eacb, 1);
          }
        }
        oval(x, y + 0.097, z + 0.217, 0.017 * pulse, 0.02 * pulse, 0.014 * pulse, 0xffebc3, 1, 6);
      }
      oval(x, y + 0.058, z + 0.033, 0.026, 0.008, 0.031, 0xc59852, 16);
      oval(x, y + 0.064, z + 0.033, 0.014, 0.008, 0.017, 0x78dedc, 1);
    }
  }
  return g.finish();
}
