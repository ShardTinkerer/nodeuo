// The standard spell command carries the wire number. A server effect
// identifies the release. Never infer school from chat, names or hue.
export function schoolFor(id) {
  if (!Number.isInteger(id)) return;
  if (id >= 1 && id <= 64) return 'magery';
  if (id >= 101 && id <= 117) return 'necromancy';
  if (id >= 201 && id <= 210) return 'chivalry';
  if (id >= 601 && id <= 616) return 'spellweaving';
  if (id >= 678 && id <= 693) return 'mysticism';
}

export const schoolTint = {
  necromancy: 0x71ed83,
  chivalry: 0xffc054,
  mysticism: 0x99acff,
  spellweaving: 0x44f2cf,
};
const gold = [1, 0.62, 0.13],
  pearl = [1, 0.95, 0.72],
  green = [0.31, 1, 0.46],
  sulphur = [0.74, 0.98, 0.38],
  amethyst = [0.56, 0.31, 1],
  sky = [0.25, 0.71, 1],
  leaf = [0.1, 0.97, 0.74],
  rose = [1, 0.31, 0.76];
export const schoolLight = {
  necromancy: green,
  chivalry: gold,
  mysticism: amethyst,
  spellweaving: leaf,
};
const tau = Math.PI * 2;

// Keep the patterns in world space so the actual depth buffer handles
// occlusion. No extra texture, canvas or draw call per school. These are
// ornamental strokes drawn after the existing projectile or aura.
export function paintSchool(emit, [x, y, z], school, t, fade, ink) {
  const pulse = Math.min(1, t * 9, (1 - t) * 6);
  if (!(pulse > 0) || !(fade > 0)) return;
  const light = schoolLight[school] ?? ink;
  const base = y - 0.9;
  const gain = pulse * fade;
  const dot = (dx, dy, dz, c, size = 0.08, power = 0.85) =>
    emit([x + dx, base + dy, z + dz], c, size, power * gain);
  const orbit = (a, r, h, color, size, power) => dot(Math.cos(a) * r, h, Math.sin(a) * r, color, size, power);

  if (school === 'necromancy') {
    // Two articulated palms break through the mist and close inward.
    const rise = 0.21 + Math.min(1, t * 2.45) * 0.47;
    for (const s of [-1, 1]) {
      const centre = 0.73 * s;
      for (let i = 0; i < 38; i++) {
        const u = (i / 38 + t) % 1;
        const a = i * 2.4 + t;
        dot(
          centre + 0.31 * Math.cos(a),
          u * 0.55,
          0.31 * Math.sin(a),
          green,
          0.73 - u * 0.32,
          0.093 * (1 - u),
        );
      }
      for (let i = 0; i < 19; i++) {
        const u = i / 18;
        dot(centre + s * (1 - u) * 0.17, rise * u, 0.11, green, 0.16 + 0.14 * u, 0.35);
      }
      for (let f = -2; f <= 2; f++) {
        const thumb = f === -2;
        const len = thumb ? 0.24 : 0.46 - 0.028 * f * f;
        for (let i = 0; i < 12; i++) {
          const u = i / 11,
            curl = Math.max(0, u - 0.5) * (0.32 + t * 0.43);
          dot(
            centre + s * (f * (0.057 + 0.038 * u) - curl * 0.67),
            rise + u * len - curl * curl - (thumb ? 0.112 : 0),
            0.11 + 0.09 * Math.sin(u * Math.PI) + curl,
            i > 8 ? sulphur : green,
            0.119 - u * 0.044,
            0.74,
          );
        }
      }
    }
    return;
  }
  if (school === 'chivalry') {
    // A fan of feathered light opens beneath a small solar corona.
    for (const s of [-1, 1]) {
      for (let k = 0; k < 8; k++) {
        const span = 1.17 - k * 0.081;
        for (let j = 0; j < 17; j++) {
          const u = j / 16;
          const h = 1.08 + u * (1.01 - 0.18 * k) + 0.17 * u * Math.sin(t * Math.PI);
          dot(
            s * (0.21 + u * span),
            h,
            -0.07 - 0.47 * Math.sin(2.1 * u),
            k % 2 ? pearl : gold,
            0.145 - u * 0.049,
            0.52 * u + 0.16,
          );
        }
      }
    }
    for (let i = 0; i < 50; i++) {
      const a = (tau * i) / 50;
      orbit(a, 0.42, 2.04 + Math.sin(a) * 0.067, i % 5 ? gold : pearl, i % 5 ? 0.101 : 0.18, 0.93);
    }
    return;
  }
  if (school === 'mysticism') {
    // Five floating prisms with counter-rotating facets.
    for (let i = 0; i < 5; i++) {
      const a = t * 2.28 + (i * tau) / 5;
      const h = 1.06 + 0.43 * Math.sin(2 * a + t * 3);
      const cx = 0.83 * Math.cos(a),
        cz = 0.83 * Math.sin(a);
      dot(cx, h, cz, amethyst, 0.68, 0.55);
      for (let f = 0; f < 4; f++) {
        const b = (f * tau) / 4 - t * 6;
        for (let j = -7; j <= 7; j++) {
          const r = 0.151 * (1 - Math.abs(j) / 7);
          dot(cx + Math.sin(b) * r, h + 0.043 * j, cz + Math.cos(b) * r, f % 2 ? sky : amethyst, 0.084, 0.82);
        }
      }
    }
    return;
  }
  if (school === 'spellweaving') {
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 113; j++) {
        const f = j / 112;
        const a = f * tau * 1.45 + (i * tau) / 3 + t * 4.65;
        const r = 0.68 + 0.17 * Math.cos(f * tau * 4 - t * 4 + (i * tau) / 3);
        orbit(a, r, f * 2.1, i === 1 ? rose : i === 2 ? sky : leaf, 0.104, 0.69);
        if (j % 7 === 0) orbit(a, r, f * 2.1, pearl, 0.156, 0.7);
      }
    }
    return;
  }
  // Magery keeps the shard's projectile colour. Interrupted rune strokes
  // surround two interlocking triangles inscribed in the outer circle.
  const radius = 1.024 + 0.054 * Math.sin(t * tau);
  for (let i = 0; i < 153; i++) orbit((tau * i) / 153 + t, radius, 0, light, 0.097, 0.87);
  for (let i = 0; i < 6; i++) {
    const a = (tau * i) / 6 + t,
      b = a + tau / 3;
    for (let j = 0; j < 29; j++) {
      const f = j / 29;
      dot(
        radius * ((1 - f) * Math.cos(a) + f * Math.cos(b)),
        0.011,
        radius * ((1 - f) * Math.sin(a) + f * Math.sin(b)),
        ink,
        0.091,
        0.64,
      );
    }
    for (let k = -5; k <= 5; k++) {
      orbit(
        a + k * 0.038,
        radius + 0.16 + 0.088 * Math.cos(k * 1.87),
        0.18 + Math.sin(a * 2 + t * 5) * 0.11,
        pearl,
        0.092,
        0.91,
      );
    }
  }
}
