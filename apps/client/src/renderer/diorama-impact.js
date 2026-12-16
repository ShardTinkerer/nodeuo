// All effects are submitted through a single bounded depth-tested pass.
// The hot centre is a circular sprite, the halo and embers occupy actual
// world positions. A closer wall therefore hides each independently.
const gold = [1, 0.79, 0.37];
const pearl = [1, 0.93, 0.77];
export function pathPoint(a, b, u) {
  const x = b[0] - a[0],
    z = b[2] - a[2];
  const d = Math.max(0.001, Math.hypot(x, z));
  const contact = 1 - Math.min(0.34 / d, 0.28);
  const trail = Math.sin(Math.PI * u);
  const side = Math.min(d, 1) * (0.32 * trail + 0.046 * Math.sin(u * Math.PI * 3));
  return [
    a[0] + x * u * contact - (z / d) * side,
    a[1] + (b[1] - a[1]) * u + 0.215 * trail + u * 0.095,
    a[2] + z * u * contact + (x / d) * side,
  ];
}

export function paintBolt(emit, a, b, at, c, t, fade, ember) {
  const s = Math.min(1, t / 0.705);
  const burst = Math.max(0, (t - 0.705) / 0.295);
  const energy = fade * (1 - burst);
  // A negative size selects the plasma shader. It does not change the
  // packed eight-float vertex format used by the world effects buffer.
  emit(at, c, -(0.46 + 0.38 * burst), energy * 0.83);
  emit(at, c, 0.98 + burst, energy * 0.2);
  for (let i = 1; i <= 38; i++) {
    const d = i / 38,
      u = s - d * 0.42;
    if (u < 0) break;
    const p = pathPoint(a, b, u);
    const phi = 3.65 * i + 18 * t;
    const width = 0.13 * d;
    p[0] += Math.cos(phi) * width;
    p[1] += (Math.sin(phi) + 0.4) * width;
    p[2] += Math.sin(phi * 2) * width;
    emit(p, c, 0.112 * (1 - d) + 0.029, 0.126 * (1 - d) * energy);
    if (i % 2 === 0) {
      p[0] += 0.12 * Math.cos(phi);
      p[1] += 0.087 + 0.17 * Math.sin(phi);
      emit(p, ember ? gold : c, 0.029 + 0.045 * (1 - d), 0.94 * energy);
    }
  }
  if (!burst) return;
  for (let i = 0; i < 60; i++) {
    const angle = i * 2.399963,
      elevation = i / 30 - 0.98;
    const d = (0.45 + 0.36 * Math.sin(5.36 * i) ** 2) * Math.sqrt(burst);
    const r = d * Math.sqrt(1 - elevation * elevation);
    const offset = Math.sin(angle) * r;
    const p = [at[0] + Math.cos(angle) * r, at[1] + d * elevation - 0.32 * burst * burst, at[2] + offset];
    emit(p, i % 3 === 0 && ember ? gold : c, 0.108 * (1 - burst) + 0.029, fade * 0.96);
  }
}

export function paintSwing(emit, a, b, t, fade) {
  const x = b[0] - a[0],
    z = b[2] - a[2],
    d = Math.hypot(x, z);
  if (d < 0.18 || d > 3.1) return;
  const f = Math.min(1, t * 1.17);
  for (let i = 0; i < 40; i++) {
    const u = f - i * 0.014;
    if (u < 0) break;
    const sweep = Math.sin(u * Math.PI);
    const side = 0.46 * Math.cos(u * Math.PI) * Math.min(d, 1);
    const forward = 0.56 + 0.15 * sweep;
    const p = [
      a[0] + x * forward - (side * z) / d,
      a[1] + (b[1] - a[1]) * forward + 0.48 - 0.29 * u + 0.18 * sweep,
      a[2] + z * forward + (side * x) / d,
    ];
    emit(p, i < 6 ? pearl : gold, 0.055 + 0.05 * sweep, (1 - i / 40) * 0.45 * fade);
    if (i % 3 === 0) emit(p, gold, 0.16, 0.105 * (1 - i / 40) * fade);
  }
}

export function paintStorm(emit, at, c, t, fade) {
  const seed = Math.floor(t * 9);
  for (let i = 0; i < 156; i++) {
    const y = i * 0.043,
      d = Math.min(1, y * 1.35);
    const x =
      (0.094 * Math.sin(y * 5 + seed) + 0.044 * Math.cos(y * 14 + seed) + 0.14 * Math.sin(y * 2.3)) * d;
    const z = Math.sin(y * 4 + seed) * d * 0.11;
    const p = [at[0] + x, at[1] + y, at[2] + z];
    emit(p, c, 0.19, fade * 0.81);
    if (i % 3 === 0) emit(p, c, 0.46, fade * 0.17);
    if (i > 10 && i < 57) {
      const r = 1 - (i - 10) / 47;
      for (const sign of [-1, 1]) {
        emit([p[0] + sign * r * 0.87, p[1] + r * 0.23, p[2] + r * 0.19], c, 0.076, fade * 0.65 * (1 - r));
      }
    }
  }
  emit(at, c, 1.56, 0.58 * fade);
}
