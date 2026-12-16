// Both the spell rehearsal and the live renderer interpret the ordinary
// hued effect packet. Nothing in this module executes a spell or predicts HP.
const inks = { 37: 0xff6139, 53: 0xffbb39, 89: 0x48f5a0, 1153: 0xfff0ce, 1154: 0x66ceff };
const signatures = new Map([
  [0x376a, 'crown'],
  [0x36bd, 'sun'],
  [0x3728, 'mist'],
  [0x373a, 'vortex'],
  [0x3709, 'embers'],
  [0x374a, 'miasma'],
  [0x374b, 'miasma'],
  [0x37cc, 'crystal'],
  [0x3818, 'crystal'],
  [0x375a, 'ward'],
  [0x376b, 'ward'],
  [0x372a, 'vortex'],
  [0x3729, 'vortex'],
]);
const white = [1, 0.94, 0.71],
  blue = [0.54, 0.87, 1],
  rose = [1, 0.61, 0.18],
  smoke = [0.4, 0.33, 0.32];
const tau = 2 * Math.PI;
export function spellInk({ graphic, hue, renderMode, blend }, fallback = [0.56, 0.86, 1]) {
  const kind = signatures.get(graphic);
  if (!kind) return;
  const raw = inks[hue & 0x3fff];
  const ink = raw ? [((raw >> 16) & 255) / 255, ((raw >> 8) & 255) / 255, (raw & 255) / 255] : fallback;
  return {
    kind,
    ink,
    glow: renderMode === 3 || blend === 'glow' ? 1.26 : renderMode === 4 || blend === 'mist' ? 0.54 : 0.9,
  };
}

export function paintSignature(emit, at, s, t, fade) {
  const { ink, glow, kind } = s;
  const [x, y, z] = at;
  const soft = kind === 'mist' || kind === 'miasma',
    armor = kind === 'ward',
    ice = kind === 'crystal';
  const star = kind === 'sun',
    vortex = kind === 'vortex',
    fire = kind === 'embers';
  const alpha = fade * glow;
  const pulse = Math.sin(Math.PI * t);
  // The same little flourishes appear in the workbench rehearsal and in
  // play. Shape follows the graphic. Hue and blend remain independent.
  for (let i = 0; i < 36; i++) {
    const u = i / 36,
      theta = u * tau;
    let a = theta + t * 1.52;
    let r = 0.56,
      h = 0.66,
      w = 0.082,
      strength = pulse * 0.76;
    if (kind === 'crown') {
      const tooth = Math.abs(Math.sin(theta * 3));
      h = 0.751 + tooth * 0.236 * pulse;
      r = 0.438 + tooth * 0.121;
    } else if (armor) {
      h = 0.33 * Math.sin(a);
      r = 0.857 - 0.098 * Math.cos(a * 2);
      a = -a;
    } else if (soft) {
      // Low, rolling wisps or slowly ascending mist.
      const q = (t + (i % 6) / 6) % 1;
      a = (Math.floor(i / 6) * tau) / 6 + q * 0.95;
      r = 0.38 + q * 0.441;
      h = -0.822 + q * (kind === 'mist' ? 1.304 : 0.444);
      w = 0.13 + q * 0.14;
      strength = 0.36 * Math.sin(q * Math.PI) * pulse;
    } else if (star || ice) {
      const q = (i % 3) / 2;
      a = (Math.floor(i / 3) * tau) / 12 + t * 0.76;
      r = 0.33 + q * 0.32;
      h = (star ? 0.21 : 0.66) * (1 - q) + 0.163 * Math.sin(3 * a);
    } else if (fire) {
      const q = (i * 0.618 + t) % 1;
      r = 0.34 + 0.29 * q;
      h = 0.262 + q * 1.086;
      w = 0.087 - q * 0.055;
      strength = 0.84 * pulse * (1 - q);
    } else if (vortex) {
      a = -theta - 5 * t;
      h = 0.003 + 0.26 * Math.sin(2 * a);
      r = 0.66 + 0.22 * Math.cos(2 * a);
    }
    emit([x + r * Math.cos(a), y + h, z + r * Math.sin(a)], i % 6 ? ink : white, w, strength * alpha);
  }
  for (let i = 0; i < 80; i++) {
    const a = (tau * i) / 80 + t * 1.95;
    const r = 0.596 + 0.09 * Math.sin(a * (star ? 8 : 5) - t * 5);
    emit([x + r * Math.cos(a), y - 0.884, z + r * Math.sin(a)], i % 8 ? ink : white, 0.094, 0.72 * alpha);
  }
  for (let i = 0; i < 90; i++) {
    const seed = i * 0.618033989;
    const f = (seed + t * (fire ? 1.42 : 1)) % 1;
    let a = i * 2.39996 + t * 2.8,
      h = f * 1.96 - 0.82,
      r = 0.55;
    let c = ink,
      size = 0.095,
      power = alpha * Math.sin(f * Math.PI);
    if (soft) {
      r = 0.24 + f * 0.7;
      h = -0.67 + f * (kind === 'mist' ? 1.3 : 0.66) + 0.09 * Math.sin(i * 37 + t * 4);
      size = 0.33 + f * 0.35;
      power *= 0.16;
    } else if (vortex) {
      a = f * tau * 1.75 + t * 3.6 + ((i % 3) * tau) / 3;
      r = 0.31 + 0.44 * f * f;
    } else if (armor) {
      r = 0.86 * Math.sin(f * Math.PI);
      h = 0.98 * Math.cos(Math.PI * f);
      a = (Math.floor(i / 10) * tau) / 9 + t * 0.72;
      if (i % 10 === 0) c = white;
      size = 0.14;
    } else if (star || ice) {
      const u = (i % 9) / 8;
      a = (Math.floor(i / 9) * tau) / 10 + t * 0.76;
      r = ice ? 0.64 + u * 0.16 : u * (0.7 + 0.35 * Math.sin(t * 5));
      h = ice ? -0.85 + u * (1.12 + 0.32 * Math.sin(a * 3)) : 0.18 + u * 0.24 * Math.sin(a * 5);
      size = 0.04 + 0.115 * (1 - u);
      power = alpha;
      c = u > 0.8 ? (ice ? blue : white) : ink;
    } else if (fire) {
      h = f * (1.3 + 0.64 * Math.cos(i * 29)) - 0.82;
      r = 0.42 + 0.17 * Math.sin(i * 53 + f * 6);
      size = 0.063 + 0.16 * (1 - f);
      if (f < 0.3) c = rose;
    } else {
      a = (tau * i) / 90 + t * 1.4;
      r = 0.52 + 0.19 * f;
      h = 0.65 + 0.22 * Math.cos(a * 6 + t);
      power = alpha * 0.78;
      c = i % 9 === 0 ? white : ink;
    }
    emit([x + r * Math.cos(a), y + h, z + r * Math.sin(a)], c, size, power);
  }
}

// A sustained plume starts at the snout and follows the shard's actual
// missile. Let the leading edge reach the destination before it dissipates.
export function paintBreath(emit, a, b, t, ink, cold, jaw) {
  const len = Math.max(0.001, Math.hypot(b[0] - a[0], b[2] - a[2]));
  const reach = Math.min(0.65, 1.94 / len);
  const ox = a[0] + (b[0] - a[0]) * reach,
    oz = a[2] + (b[2] - a[2]) * reach;
  const oy = a[1] + 0.51;
  const front = Math.min(1, t * 1.76),
    back = Math.max(0, (t - 0.41) / 0.59);
  const sideX = (a[2] - b[2]) / len,
    sideZ = (b[0] - a[0]) / len;
  const at = (u) => {
    const start = jaw?.mouth ?? [ox, oy, oz];
    const p = start.map((v, k) => v + (b[k] - v) * u);
    if (jaw) for (let k = 0; k < 3; k++) p[k] += (jaw.lead[k] - start[k]) * Math.sin(u * Math.PI) * 1.2;
    p[1] += 0.15 * Math.sin(u * Math.PI);
    return p;
  };
  const fade = Math.min(1, t * 9, (1 - t) * 5);
  for (let i = 0; i < 242; i++) {
    const seed = i * 0.61803;
    const u = back + (front - back) * ((seed + t * 1.83) % 1);
    const p = at(u),
      spin = 2.4 * i + u * 5 - t * 4;
    const rim = i % 4 === 0;
    const r = (rim ? 0.94 : 0.57) * (0.14 + u * 1.03) * Math.abs(Math.sin(seed * 17));
    const v = Math.cos(spin) * r;
    p[0] += sideX * v;
    p[2] += sideZ * v;
    p[1] += Math.sin(spin) * r + (rim ? u * u * 0.35 : 0);
    emit(
      p,
      rim ? ink : i % 9 === 0 ? white : cold ? blue : i % 3 === 0 ? ink : rose,
      (rim ? 0.11 : 0.18) + u * 0.14,
      fade * (rim ? 0.36 : 0.128),
    );
    if (!cold && i % 7 === 0) emit(p, ink, -(0.27 + u * 0.63), 0.143 * fade);
    if (i % 8 === 0) {
      p[1] += 0.31 + u * 0.57;
      emit(p, cold ? blue : smoke, 0.42 + u * 0.38, 0.085 * fade);
    }
  }
  return [at(back), at((front + back) * 0.5), at(front)];
}
export function addBurst(out, pos, c, power) {
  if (out.length >= 4 || power < 0.02) return;
  const [x, y, z] = pos;
  if (!Number.isFinite(x + y + z + power)) return;
  out.push({
    x,
    y,
    z,
    power: Math.min(3.2, power),
    color: (Math.round(c[0] * 255) << 16) | (Math.round(c[1] * 255) << 8) | Math.round(c[2] * 255),
  });
}
