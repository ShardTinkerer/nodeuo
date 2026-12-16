import { tint } from './diorama-craft.js';
import { at } from './diorama-skeleton.js';

const sides = [-1, 1];
const iv = 0xb6a78b;
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// The humerus pulls back on the downstroke. The wrist leads the outer
// digits, and the trailing edge follows a little later. Keep the elbow
// and wrist lengths independent of the attack pose and of mesh detail.
export function dragonWings(r, base, shade, p, scale, low, bake) {
  const dark = tint(shade, 0.596),
    web = tint(shade, 0.913);
  const amplitude = 0.16 * p.wave + 0.104 * p.lift + 0.212 * p.attack - 0.12 * p.windup;
  const tuck = p.wingSweep + 0.085 * p.recoil;
  const bend = 0.117 * p.turn - 0.051 * p.quiver;
  for (const s of sides) {
    const hinge = (parent, length, azimuth, pitch) => {
      const h = length * scale * Math.cos(pitch);
      return [
        parent[0] + s * h * Math.cos(azimuth),
        parent[1] + length * scale * Math.sin(pitch),
        parent[2] + h * Math.sin(azimuth),
      ];
    };
    const shoulder = [base[0] + 0.212 * s, base[1] + 0.154, base[2] - 0.107];
    const elbow = hinge(shoulder, 0.831, -0.682 - tuck, 0.532 + amplitude);
    const wrist = hinge(elbow, 0.846, 0.504 + tuck * 0.52, 0.212 + amplitude * 0.687 + bend);
    const heel = [base[0] + 0.257 * s, base[1] - 0.14, base[2] - 0.936];
    if (low) {
      r.link(shoulder, elbow, 0.137 * scale, 0.082 * scale, dark, 26, 5);
      r.link(elbow, wrist, 0.082 * scale, 0.048 * scale, dark, 26, 5);
    } else {
      r.sweep(
        [
          [shoulder, 0.145 * scale],
          [mix(shoulder, elbow, 0.43), 0.153 * scale, 0.122 * scale],
          [elbow, 0.095 * scale],
          [mix(elbow, wrist, 0.58), 0.081 * scale],
          [wrist, 0.055 * scale],
        ],
        [0, 1, 0],
        dark,
        26,
        bake ? 8 : 5,
      );
    }
    const spur = hinge(wrist, 0.231, 0.747, 0.717);
    r.link(wrist, spur, 0.068 * scale, 0, iv, 0, 5);
    if (bake) r.link(elbow, hinge(elbow, 0.237, -1.31, 0.347), 0.058 * scale, 0, iv, 0, 6);
    r.tri(shoulder, elbow, heel, web, 15);
    r.tri(elbow, wrist, heel, tint(web, 0.816), 15);

    let last = heel;
    const steps = bake ? 5 : 2;
    const mid = (a, b, f) => {
      const v = mix(a, b, f);
      v[1] += Math.sin(f * Math.PI) * scale * (0.083 + 0.031 * p.wave);
      return v;
    };
    for (let i = 0; i < 5; i++) {
      const delta = i / 4;
      const sweep = -1.944 + delta * 1.887 - tuck * (0.167 + delta * 0.318);
      const dip = -0.435 + delta * 0.236 + amplitude * 0.618 + 0.566 * bend;
      const tip = hinge(wrist, 1.832 - 0.533 * delta + 0.175 * Math.sin(delta * Math.PI), sweep, dip);
      const color = tint(web, 0.836 + 0.164 * delta);
      if (low) {
        const notch = mix(mix(last, tip, 0.5), wrist, 0.135);
        r.tri(wrist, last, notch, color, 15);
        r.tri(wrist, notch, tip, color, 15);
        r.link(wrist, tip, 0.04 * scale, 0.008 * scale, dark, 0, 3);
      } else {
        // Every radial rib contributes the same boundary to both adjoining
        // panels. Sail camber is zero at each rib and at the moving wrist.
        const panel = [];
        for (let j = 1; j <= steps; j++) {
          const v = j / steps;
          const row = [];
          for (let k = 0; k <= steps; k++) {
            const t = k / steps;
            const arc = k === steps ? 0 : Math.sin(t * Math.PI);
            const dist = v - 0.135 * arc * v * v;
            const q = mid(wrist, mix(last, tip, t), dist);
            q[1] -= scale * arc * v * (0.127 + 0.043 * p.wave + 0.021 * Math.sin(p.turn + i));
            row.push(q);
          }
          panel.push(row);
        }
        for (let j = 0; j < steps; j++) r.tri(wrist, panel[0][j], panel[0][j + 1], color, 15);
        r.surface(panel, color, 15);
        if (bake) {
          const rows = [[wrist, 0.043 * scale]];
          for (let j = 1; j <= steps; j++)
            rows.push([panel[j - 1][steps], scale * (0.043 - (0.034 * j) / steps)]);
          r.sweep(rows, [0, 1, 0], dark, 26, 5);
        } else {
          const joint = panel[0][steps];
          r.link(wrist, joint, 0.039 * scale, 0.023 * scale, dark, 0, 3);
          r.link(joint, tip, 0.023 * scale, 0.005 * scale, dark, 0, 3);
        }
        r.link(tip, hinge(tip, 0.119, sweep, dip - 0.539), 0.021 * scale, 0, iv, 0, 4);
      }
      last = tip;
    }
  }
}

export function dragonBody(r, joints, scales, p, bake) {
  const { root, chest, throat, brow, skull } = joints;
  const inhale = 0.019 * (p.breathe || p.breath) + 0.029 * p.windup;
  // One continuous breast, nape and shoulder transition. A closed end
  // under the cheek prevents gaps when the head turns to either side.
  r.sweep(
    [
      [at(root, 0, 0, -0.729), 0],
      [at(root, 0, -0.023, -0.502), 0.389, 0.321],
      [root.p, 0.471, 0.439],
      [mix(root.p, chest.p, 0.518), 0.525 + inhale, 0.481 + inhale],
      [chest.p, 0.469 + inhale, 0.449 + inhale],
      [mix(chest.p, throat.p, 0.526), 0.359, 0.348],
      [throat.p, 0.301, 0.273],
      [mix(throat.p, brow.p, 0.52), 0.236, 0.212],
      [brow.p, 0.18, 0.174],
      [skull.p, 0],
    ],
    [1, 0, 0],
    scales,
    26,
    bake ? 12 : 7,
  );
}

export function dragonHead(r, skull, chin, scales, ridge, p, bake) {
  // The nostrils, eye sockets, upper teeth and lower jaw now inherit the
  // same skull axes as the breath origin, even through a sideways turn.
  r.sweep(
    [
      [at(skull, 0, 0, -0.301), 0],
      [at(skull, 0, 0, -0.162), 0.252, 0.209],
      [at(skull, 0, 0.005, 0.052), 0.309, 0.247],
      [at(skull, 0, 0.012, 0.19), 0.247, 0.182],
      [at(skull, 0, 0.001, 0.337), 0.177, 0.124],
      [at(skull, 0, 0.002, 0.528), 0.149, 0.112],
      [at(skull, 0, -0.022, 0.599), 0.089, 0.087],
      [at(skull, 0, -0.037, 0.617), 0],
    ],
    skull.u,
    scales,
    26,
    bake ? 12 : 7,
  );
  r.sweep(
    [
      [at(skull, 0, -0.099, -0.041), 0.121, 0.082],
      [at(chin, 0, -0.126, -0.351), 0.157, 0.078],
      [at(chin, 0, -0.112, -0.158), 0.123, 0.061],
      [at(chin, 0, -0.101, 0.018), 0.101, 0.055],
      [at(chin, 0, -0.099, 0.051), 0],
    ],
    chin.u,
    ridge,
    26,
    bake ? 8 : 5,
  );
  for (const s of sides) {
    const eye = (u, v, k = 0) => at(skull, s * (0.249 + u * 0.666 + k), 0.051 + v, 0.163 - u * 0.811 + k);
    const blink = 1 - 0.72 * p.recoil - 0.317 * p.attack;
    const l = eye(-0.057, -0.011),
      rgt = eye(0.054, 0.015),
      hi = eye(0, 0.036 * blink, 0.009),
      lo = eye(0, -0.042 * blink, 0.009);
    r.quad(l, hi, rgt, lo, 0xffac37, 1);
    r.quad(
      eye(-0.008, 0, 0.016),
      eye(0, 0.03 * blink, 0.014),
      eye(0.008, 0, 0.016),
      eye(0, -0.035 * blink, 0.014),
      0x241011,
      0,
    );
    r.tri(eye(0.017, 0.012, 0.015), eye(0.012, 0.023, 0.016), eye(0.008, 0.014, 0.016), 0xffffc9, 1);
    r.tri(
      at(skull, s * 0.052, 0.091, 0.564),
      at(skull, s * 0.125, 0.061, 0.523),
      at(skull, s * 0.08, 0.088, 0.486),
      0x201610,
      0,
    );
    if (!bake) continue;
    r.link(eye(-0.064, 0.016), eye(0.069, 0.07), 0.015, 0.037, ridge, 26, 5);
    const lip = at(chin, s * 0.103, -0.069, -0.142);
    r.tri(at(skull, s * 0.176, -0.079, 0.161), lip, at(chin, s * 0.148, -0.128, -0.355), 0x71222a, 17);
    for (let i = 0; i < 3; i++) {
      const u = 0.078 - 0.078 * i;
      r.link(
        at(skull, s * 0.259, -0.087, u),
        at(skull, s * 0.348, -0.12, -0.113 + u),
        0.048,
        0,
        tint(scales, 1.14),
        26,
        6,
      );
    }
  }
}
