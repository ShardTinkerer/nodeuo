import { tint } from './diorama-craft.js';
import { insignia } from './diorama-insignia.js';
import { bone, at, rootJoint } from './diorama-skeleton.js';
const sides = [-1, 1],
  iv = 0xcab993;
const pos = (p, x, y, z) => [p[0] + x, p[1] + y, p[2] + z];
const mix = (p, q, t) => p.map((x, i) => x + t * (q[i] - x));

function wrappings(r, a, b, w, segments, shade) {
  for (let i = 0; i < segments; i++) {
    const t = i / segments;
    const u = w * (1 - 0.28 * t);
    r.link(
      mix(a, b, t),
      mix(a, b, t + 0.78 / segments),
      u,
      u * 0.978,
      tint(shade, i % 2 ? 1.088 : 0.974),
      15,
      5,
    );
  }
}
export function revenant(r, m, pose, low, kind, skull) {
  const { link, oval, tri, taper } = r,
    { attack, wave, step, recoil } = pose;
  const lich = kind === 'lich',
    wraith = kind === 'wraith',
    mummy = kind === 'mummy',
    robe = wraith || lich;
  const c = m.color ?? (wraith ? 0x383c46 : mummy ? 0xb7a17c : lich ? 0x45323e : 0x7d8267);
  const skin = robe ? (wraith ? 0x75918c : iv) : c;
  const edge = tint(c, 0.529),
    gold = lich ? 0x99713d : edge,
    flame = lich ? 0xd8ae6b : wraith ? 0x75b9b6 : 0xb5ab65;
  const hover = robe ? 0.121 + 0.087 * wave : 0;
  const lurch = robe || mummy ? 0 : step * pose.side + 0.32 * pose.breathe;
  const root = rootJoint(lurch * 0.116, 0.847 + hover - Math.abs(lurch) * 0.088, 0);
  const belly = bone(root, 0.26, 1.394 + 0.232 * recoil + 0.117 * step);
  const chest = bone(belly, 0.351, robe ? 0.04 : -0.247 - 0.271 * attack - 0.31 * lurch, 0.167 * step);
  const head = bone(chest, 0.214, -0.465 + 0.239 * wave, (mummy ? 0.098 : 0.293) * wave);
  if (!low && robe) {
    insignia(r, m, kind, head.p, chest.p, belly.p, 0.22, pose);
    for (let j = 0; j < (lich ? 7 : 4); j++) {
      const a = pose.seethe + (2 * Math.PI * j) / (lich ? 7 : 4);
      let last;
      for (let k = 0; k < (lich ? 4 : 11); k++) {
        const b = a - k * 0.181;
        const d = 0.5 + 0.077 * Math.cos(a) + attack * 0.27;
        const point = pos(
          chest.p,
          d * Math.cos(b),
          (lich ? 0.296 : -0.07 - k * 0.134) + 0.19 * Math.sin(b + pose.wave),
          d * Math.sin(b),
        );
        if (lich && !last) {
          const peak = pos(point, 0, 0.079, 0);
          link(pos(point, 0, -0.04, 0), peak, 0.049, 0, gold, 16, 5);
          link(pos(point, 0, -0.04, 0), pos(point, 0, -0.127, 0), 0.049, 0, 0x67cbb3, 18, 5);
        }
        if (last) {
          tri(last, point, pos(point, 0, 0.046, 0), flame, 18);
          if (!lich) tri(last, point, pos(last, 0, -0.098, 0), 0x4d736a, 15);
        }
        last = point;
      }
    }
  }
  const n = low ? 5 : 7;
  link(root.p, belly.p, 0.183, 0.143, c, robe ? 15 : 17, n);
  link(belly.p, chest.p, 0.161, 0.233, c, robe ? 15 : 17, n);
  link(chest.p, head.p, 0.083, 0.061, skin, 0, 5);
  if (robe) {
    taper(0, 0.261 + hover, -0.043, 0.317, 0.231, 0.185, 0.153, 0.659, c, 15, n, 0, 0.043, 2);
    taper(0, 0.893 + hover, 0, 0.204, 0.156, 0.198, 0.155, 0.069, gold, lich ? 16 : 15, n);
    const a = head.p;
    oval(...pos(a, 0, 0.028, -0.097), 0.225, 0.249, 0.252, edge, 15, n);
    for (const s of sides) {
      const p = pos(a, s * 0.195, -0.256, -0.038);
      link(p, pos(a, s * 0.13, 0.132, -0.016), 0.114, 0.09, c, 15, 5);
      tri(pos(a, 0, 0.196, 0.183), pos(a, s * 0.197, 0.038, 0.171), pos(a, 0, 0.06, 0.212), c, 15);
      tri(pos(a, s * 0.191, 0.126, 0.055), pos(a, 0, 0.196, 0.183), pos(a, s * 0.107, 0.153, -0.29), c, 15);
      if (lich) link(pos(a, s * 0.121, 0.186, 0.054), pos(a, s * 0.174, 0.358, -0.044), 0.064, 0, gold, 16);
    }
    if (lich) skull(r, head.p, skin, low);
    else oval(...pos(a, 0, -0.013, 0.028), 0.137, 0.148, 0.157, 0x15161c, 0, 6);
    const count = low ? 9 : 17;
    for (let i = 0; i < count; i++) {
      const u = (i * 6.283) / count;
      const point = (t, w, h) => [Math.cos(t) * w, hover + h, Math.sin(t) * w * 0.816 - 0.037];
      tri(
        point(u - 0.352, 0.327, 0.282),
        point(u + 0.249, 0.329, 0.32),
        point(u + 0.149 * wave, 0.397, 0.077 + 0.073 * Math.cos(i * 13.178)),
        tint(c, 0.746 + 0.103 * (i % 4)),
        15,
      );
    }
  } else {
    oval(...head.p, 0.127, 0.153, 0.141, skin, mummy ? 15 : 17, n);
    const jaw = pos(head.p, 0, -0.091, 0.08);
    link(jaw, pos(jaw, 0, -0.036 - 0.079 * attack, 0.029), 0.093, 0.061, tint(c, 0.641), 17, 6);
    if (mummy && !low) {
      wrappings(r, root.p, belly.p, 0.19, 4, c);
      wrappings(r, chest.p, belly.p, 0.239, 5, c);
      wrappings(r, pos(head.p, 0, 0.016, 0), pos(head.p, 0.018, 0.116, 0), 0.146, 3, c);
      wrappings(r, pos(head.p, 0, -0.031, 0.017), pos(head.p, 0, -0.144, 0.049), 0.126, 3, c);
    } else {
      taper(0, 0.724, 0, 0.241, 0.179, 0.211, 0.157, 0.185, 0x423325, 15, 7);
      for (let i = 0; i < 4; i++) {
        const p = mix(chest.p, belly.p, 0.137 + i * 0.147);
        link(pos(p, -0.121, 0.013, 0.096), pos(p, 0.134, 0, 0.182), 0.016, 0.008, iv, 0, 4);
      }
    }
  }
  for (const s of sides) {
    const eye = pos(head.p, s * 0.053, -0.004, robe ? 0.159 : 0.131);
    link(eye, pos(eye, s * 0.029, 0.024, 0.021), 0.021, 0.013, flame, 1, 4);
    if (!robe) {
      const hip = pos(root.p, 0.097 * s, 0, 0);
      const knee = [s * 0.123, 0.48, 0.142 + step * s * 0.515];
      const ankle = [s * 0.164, 0.088 + Math.max(step * s, 0) * 0.339, s * step];
      link(hip, knee, 0.119, 0.084, edge, mummy ? 15 : 3, 5);
      link(knee, ankle, 0.092, 0.057, c, 17, 5);
      oval(...pos(ankle, 0, -0.026, 0.061), 0.078, 0.062, 0.157, edge, 0, 5);
      if (mummy && !low) {
        wrappings(r, hip, knee, 0.126, 5, c);
        wrappings(r, knee, ankle, 0.094, 6, c);
      }
    }
    const shoulder = rootJoint(...pos(chest.p, s * 0.198, 0, 0));
    const elbow = bone(
      shoulder,
      0.327,
      (robe ? -0.798 : -0.272) + wave * s * 0.169 + attack * 0.418,
      0.426 * s,
    );
    const palm = bone(elbow, 0.324, robe ? 0.896 + 0.514 * attack : 0.14 - 0.38 * attack, -0.642 * s);
    link(shoulder.p, elbow.p, robe ? 0.139 : 0.084, 0.073, c, robe ? 15 : 17, 5);
    link(elbow.p, palm.p, 0.078, robe ? 0.143 : 0.048, c, robe ? 15 : 17, 5);
    if (mummy && !low) {
      wrappings(r, shoulder.p, elbow.p, 0.094, 5, c);
      wrappings(r, elbow.p, palm.p, 0.078, 5, c);
    }
    const hand = at(palm, 0, 0, 0.053);
    oval(...hand, 0.062, 0.065, 0.067, skin, 17, 4);
    for (let j = -1; j < 2; j++)
      link(pos(hand, 0.037 * j, 0, 0.022), pos(hand, 0.059 * j, -0.087, 0.133), 0.015, 0.007, skin, 0, 4);
    if (robe) {
      tri(
        pos(elbow.p, 0.071 * s, 0.01, -0.021),
        pos(palm.p, 0.037 * s, -0.056, 0.077),
        pos(elbow.p, 0, -0.462, 0.151 + 0.062 * wave),
        c,
        15,
      );
      if (lich && s > 0) {
        const top = pos(hand, 0.062, 0.641, 0.013);
        link(pos(hand, -0.093, -1.14, 0.056), top, 0.029, 0.037, 0x493225, 3, 6);
        for (const side of sides) link(top, pos(top, 0.099 * side, 0.226, -0.055), 0.046, 0.01, gold, 16);
        oval(...pos(top, 0, 0.202, 0), 0.063, 0.133, 0.079, 0x79bfb2, 18, n);
      }
    }
  }
}
export function anomaly(r, m, pose, low, kind) {
  const { link, oval, tri, taper, block } = r,
    { attack, wave, step } = pose;
  const tree = kind === 'treant',
    gazer = kind === 'gazer',
    slime = kind === 'slime',
    mimic = kind === 'mimic';
  const root = m.body === 8 || m.body === 66 || m.body === 129;
  const mat = tree || root ? 20 : slime ? 16 : 17;
  const c =
    m.color ??
    (tree || root ? 0x604633 : gazer ? 0x723e2a : slime ? (m.body === 94 ? 0x819999 : 0x52733b) : 0x633f44);
  const shade = tint(c, 0.623),
    light = tint(c, 1.31);
  const n = low ? 5 : 8;
  if (mimic) {
    block(0, 0.057, 0, 0.849, 0.418, 0.582, 0x644024, 3);
    const hinge = rootJoint(0, 0.466, -0.273);
    const lid = bone(hinge, 0.592, 0.347 + 0.439 * attack + 0.147 * wave);
    for (const s of sides) {
      const a = at(hinge, s * 0.422, 0, 0),
        b = at(lid, s * 0.422, 0, 0);
      link(a, b, 0.055, 0.057, 0x937244, 16, 5);
      link(a, at(hinge, s * 0.422, 0, 0.589), 0.047, 0.042, 0x937244, 16, 5);
    }
    r.quad(
      at(hinge, -0.422, 0, 0),
      at(lid, -0.422, 0, 0),
      at(lid, 0.422, 0, 0),
      at(hinge, 0.422, 0, 0),
      0x6a462a,
      3,
    );
    for (let i = -4; i <= 4; i++) {
      const p = at(lid, 0.083 * i, 0, 0),
        q = at(hinge, 0.083 * i, 0, 0.546);
      link(p, pos(p, 0, -0.105, 0), 0.042, 0, iv);
      link(q, pos(q, 0, 0.096, 0), 0.033, 0, iv);
    }
    link(at(hinge, 0, 0.017, 0.127), at(hinge, step, 0.125, 0.789), 0.089, 0.041, 0xad4a4b, 17);
    return;
  }
  if (slime) {
    const h = 0.407 + 0.093 * wave + 0.243 * attack;
    taper(0, 0.01, 0, 0.739, 0.647, 0.419, 0.492, h, c, mat, n + 1, 0.184 * step, 0.187 * attack);
    oval(0.184 * step, h, 0.187 * attack, 0.462, h * 0.488, 0.491, c, mat, n);
    for (let i = 0; i < (low ? 4 : 9); i++) {
      const t = i * 2.39 + wave * 0.186;
      oval(
        0.436 * Math.sin(t),
        0.13,
        0.436 * Math.cos(t),
        0.239,
        0.169 + 0.037 * Math.sin(t * 7),
        0.208,
        i % 2 ? c : light,
        mat,
        low ? 4 : 5,
      );
    }
    return;
  }
  const core = rootJoint(0.114 * step, tree ? 1.643 : gazer ? 1.195 + 0.127 * wave : root ? 0.372 : 0.742, 0);
  if (tree) {
    const waist = bone(core, 0.871, -1.393 + 0.133 * wave);
    link(waist.p, core.p, 0.241, 0.458, c, 20, n);
    link(waist.p, [0, 0.15, 0], 0.236, 0.369, shade, 20, n);
    for (const s of sides) {
      const jaw = pos(core.p, s * 0.219, 0.059, 0.297);
      link(jaw, pos(jaw, -0.194 * s, -0.057, 0.096), 0.042, 0.016, 0xf5b23a, 1, 5);
      link(
        pos(core.p, 0.356 * s, 0.168, 0.321),
        pos(core.p, 0.023 * s, -0.014, 0.389),
        0.087,
        0.034,
        shade,
        20,
        5,
      );
      for (let i = 0; i < 3; i++) {
        const a = pos(waist.p, 0.054 * s, -0.17, 0.146 * (i - 1));
        link(a, [s * (0.477 + 0.166 * i), 0.016, 0.531 * (i - 1) + step * s], 0.184, 0, shade, 20, 6);
      }
    }
  } else {
    oval(...core.p, 0.481, 0.473, 0.489, c, mat, n + 1);
    if (gazer) {
      oval(...pos(core.p, 0, 0, 0.323), 0.358, 0.289, 0.21, iv, 17, n);
      oval(...pos(core.p, 0, 0.023 * wave, 0.499), 0.194, 0.197, 0.082, 0xb2662a, 1, n);
      oval(...pos(core.p, 0.01, 0.021 * wave, 0.567), 0.042, 0.154, 0.043, 0x211c13, 0, 6);
      oval(...pos(core.p, 0.039, 0.096, 0.596), 0.034, 0.036, 0.023, 0xffdc83, 1, 4);
    }
  }
  const larva = gazer && m.body === 778;
  const count = larva ? 4 : m.body === 149 ? 8 : low ? 6 : 9;
  for (let i = 0; i < count; i++) {
    const a = (i * 6.283) / count;
    const rear = Math.cos(a);
    let p = bone(
      core,
      0,
      tree
        ? 0.615 + 0.43 * Math.cos(i * 7)
        : gazer
          ? 0.644 - 0.396 * rear
          : root
            ? 0.171
            : 0.144 - 0.397 * rear,
      a,
    );
    const seg = low ? 4 : 7;
    const len = tree ? 1.468 : larva ? 0.47 : gazer ? 0.756 : root ? 1.641 : 1.962;
    for (let j = 0; j < seg; j++) {
      const t = j / seg;
      const q = bone(
        p,
        len / seg,
        (0.579 * wave + 0.703 * Math.cos(i * 3 + t * 4) + attack * 0.391) / seg,
        (step * 1.615 + Math.sin(a + t * 3.745 + wave)) / seg,
      );
      q.p[1] = Math.max(0.093, q.p[1]);
      const w = (tree ? 0.151 : gazer ? 0.051 : 0.129) * (1 - t * 0.875);
      link(p.p, q.p, w, w * 0.884, j % 2 ? c : shade, mat, low ? 4 : 5);
      if (tree && j === seg - 2) link(p.p, at(q, 0.243, 0.294, 0.451), w, 0, c, 20, 4);
      if (!tree && !gazer && !low)
        link(at(q, 0, -w * 0.793, -0.119), at(q, 0, -w * 1.441, -0.143), w * 0.491, w * 0.569, light, 17, 4);
      p = q;
    }
    if (gazer) {
      oval(...p.p, 0.077, 0.081, 0.084, c, 17, 4);
      oval(...pos(p.p, 0, 0, 0.064), 0.047, 0.041, 0.039, 0xdd9141, 1, 4);
    } else if (tree) {
      oval(...p.p, 0.351, 0.257, 0.324, i % 2 ? 0x54532a : 0x4a5429, 10, 5);
      tri(p.p, at(p, 0.193, 0.469, 0.451), at(p, -0.31, 0.434, 0.47), 0x596339, 19);
    } else {
      for (const s of sides) link(p.p, at(p, 0.116 * s, 0.213, 0.194), 0.037, 0, iv, 0, 4);
    }
  }
}
