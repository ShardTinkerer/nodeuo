// Presentation only. All poses follow a local cast already in progress.
// Keep hand paths on the edge of the reticle. No new effect events are sent.
export function castPath(school, side, t, reach) {
  const pulse = Math.sin(t * Math.PI);
  const a = (t + side * 0.125) * Math.PI * 2;
  const x = side * (0.38 - reach * 0.115);
  const y = -0.44 + reach * 0.28;
  const z = 0.24 + reach * 0.27;
  switch (school) {
    case 'necromancy':
      return [x + side * 0.038 * pulse, y - 0.072 * Math.sin(Math.PI * 2 * t), z + 0.079 * pulse];
    case 'mysticism':
      return [x + 0.047 * pulse * Math.cos(a), y + 0.059 * pulse * Math.sin(a), z + 0.057 * pulse];
    case 'chivalry':
      return [x - side * 0.063 * pulse, y + 0.08 * pulse, z + 0.106 * pulse];
    case 'spellweaving':
      return [x + 0.066 * pulse * Math.sin(a), y + 0.053 * pulse * Math.cos(a), z + side * 0.071 * pulse];
    default:
      return [x, y, z];
  }
}

// Use the camera gesture's displacement in local torso space. Keep the
// rest position and arm length of the actual actor for the elbow solver.
export function worldCastTarget(target, school, side, t) {
  const [x, y, z] = castPath(school, side, t, 0);
  target[0] += x - side * 0.38;
  target[1] += y + 0.44;
  target[2] += z - 0.24;
}

// A much smaller version of the first-person seal for visible casters.
// One closed ribbon, at most 36 triangles. Only a release lights it.
export function palmSeal(r, [x, y, z], school, side, t, colour) {
  const pulse = Math.sin(Math.PI * t);
  if (pulse < 0.1) return;
  const count = school === 'chivalry' ? 16 : school === 'mysticism' ? 8 : 18;
  const petal = school === 'spellweaving';
  const claw = school === 'necromancy';
  let prev;
  for (let i = 0; i <= count; i++) {
    const u = i / count;
    const arc = u * Math.PI * 2;
    const a = arc * (claw ? 0.76 : 1) + side * t * 4.8;
    const rad =
      pulse *
      (claw
        ? 0.102
        : petal
          ? 0.087 + 0.026 * Math.cos(3 * arc)
          : school === 'chivalry'
            ? i % 4
              ? 0.068
              : 0.144
            : i % 2
              ? 0.081
              : 0.109);
    const width = pulse * (claw ? 0.003 + 0.022 * Math.sin(u * Math.PI) : 0.009);
    const at = (v) => [
      x + Math.sin(a) * v,
      y + 0.119 + Math.cos(a) * v,
      z + 0.169 + (petal ? 0.035 * Math.sin(3 * arc) : 0),
    ];
    const next = [at(rad), at(rad - width)];
    if (prev) r.quad(prev[0], prev[1], next[1], next[0], i % 4 ? colour : 0xffe6b5, 18);
    prev = next;
  }
}

export function schoolSeal(r, school, at, col, side, t, pulse) {
  const p = (a, radius, depth = 0) => at(a, radius * pulse, depth);
  const stroke = (a, b, d, w, c = col) => r.quad(p(a, d), p(a, d + w), p(b, d + w), p(b, d), c, 18);
  if (school === 'necromancy') {
    // An opening crescent above five bone-white claws.
    for (let i = 0; i < 32; i++) {
      const a = i * 0.415 + side * t * 3;
      const w = 0.016 * Math.sin((Math.PI * (i + 0.5)) / 32);
      stroke(a, a + 0.421, 0.104 - w, w + 0.0016);
      if (i % 3 === 1) r.tri(p(a, 0.117), p(a + 0.21, 0.121), p(a + 0.7, 0.145), 0xbed0aa, 1);
    }
    for (let i = -2; i <= 2; i++) {
      const a = 8 + i * 1.24;
      const tip = p(a + 7, 0.01 + 0.07 * pulse, 0.04);
      r.tri(p(a, 0.089), p(a + 0.22, 0.028), tip, 0xe9e5be, 1);
      r.tri(p(a + 0.22, 0.028), p(a + 0.51, 0.092), tip, col, 18);
    }
  } else if (school === 'mysticism') {
    // Two counter-rotating tetrahedral projections.
    for (const dir of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const a = 4 * i + dir * side * t * 6;
        stroke(a, a + 4, dir > 0 ? 0.124 : 0.096, 0.005);
        const tip = p(a, 0.136, 0.018);
        const centre = p(a, 0.051, -0.029);
        const peak = p(a, 0.074, 0.04);
        r.tri(tip, p(a - 0.57, 0.088), peak, 0xfff5dd, 1);
        r.tri(tip, peak, p(a + 0.57, 0.088), col, 18);
        r.tri(peak, centre, p(a + 0.57, 0.088), 0xb9b0fa, 1);
      }
    }
  } else if (school === 'chivalry') {
    for (let i = 0; i < 32; i++) {
      const a = i * 0.5;
      stroke(a, a + 0.5, 0.087, 0.002);
      stroke(a + 0.13, a + 0.36, 0.097, 0.003, 0xffd695);
      if (i % 2) continue;
      const tip = p(a, i % 8 ? 0.073 : 0.144);
      const root = p(a, 0.021, 0.006);
      r.tri(root, p(a - 0.37, 0.046), tip, 0xfff4cd, 1);
      r.tri(root, tip, p(a + 0.37, 0.046), col, 18);
    }
  } else if (school === 'spellweaving') {
    for (let j = 0; j < 3; j++) {
      const thread = (a, w) => {
        const weave = Math.sin((a * 0.25 + (j * 2) / 3 + side * t) * Math.PI);
        return p(a, 0.098 + weave * 0.034 + w, weave * 0.046);
      };
      for (let i = 0; i < 32; i++) {
        const a = i * 0.5;
        r.quad(
          thread(a, 0),
          thread(a, 0.004),
          thread(a + 0.5, 0.004),
          thread(a + 0.5, 0),
          [col, 0xcbe5a6, 0xf6d589][j],
          j ? 1 : 18,
        );
      }
    }
    for (let i = 0; i < 6; i++) {
      const a = (i * 8) / 3 - side * t * 8;
      r.tri(p(a, 0.011), p(a + 1.64, 0.041), p(a + 0.3, 0.066), 0xffefc9, 1);
      r.tri(p(a, 0.011), p(a + 0.3, 0.066), p(a - 0.46, 0.041), col, 18);
    }
  } else return false;
  return true;
}
