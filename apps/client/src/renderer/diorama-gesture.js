import { rig, tint } from './diorama-craft.js';

// Camera space, +Z towards the aim point. Keep the centre clear when
// extending the arm so that small creatures remain visible.
export function drawGesture(g, player, motion) {
  if (!player?.humanoid || player.ghost || !motion) return;
  const gear = player.gear;
  const glove = gear[7];
  const skin = glove?.color ?? (glove ? 0x594431 : (player.color ?? 0xba815d));
  const sleeve = (gear[22] ?? gear[19] ?? gear[13] ?? gear[5])?.color ?? 0x3e4b45;
  const cast = motion.kind === 'cast',
    t = motion.t;
  const reach = Math.sin(Math.PI * Math.pow(t, cast ? 0.78 : 0.67));
  const { oval, link } = rig(g, 0, 0, 0);
  for (const s of cast ? [-1, 1] : [1]) {
    const x = s * (0.38 - reach * (cast ? 0.115 : 0.26)),
      y = -0.44 + reach * (cast ? 0.28 : 0.34),
      z = 0.24 + reach * (cast ? 0.27 : 0.45);
    const wrist = [x, y, z];
    const elbow = [s * 0.39, -0.43, 0.08];
    const along = (k) => elbow.map((v, i) => v + (wrist[i] - v) * k);
    link(elbow, along(0.69), 0.096, 0.069, sleeve, 15, 9);
    link(along(0.66), wrist, 0.075, 0.05, 0x56372b, 15, 9);
    for (const k of [0.66, 0.89])
      link(along(k), along(k + 0.032), k < 0.7 ? 0.078 : 0.061, k < 0.7 ? 0.078 : 0.061, 0xb38a51, 16, 9);
    oval(x, y + 0.012, z + 0.04, 0.063, 0.048, 0.077, skin, 15);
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
      oval(x, y + 0.058, z + 0.033, 0.026, 0.008, 0.031, 0xc59852, 16);
      oval(x, y + 0.064, z + 0.033, 0.014, 0.008, 0.017, 0x78dedc, 1);
    }
  }
  return g.finish();
}
