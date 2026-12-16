// Distances are in tiles, with east and south positive. Both views use
// exactly the same local marks, even when the map origin shifts.
const colors = {
  ash: 0x544941,
  scorch: 0x49332b,
  frost: 0xb3d6dc,
  rubble: 0x897864,
  bloom: 0xd9a773,
  rut: 0x654b36,
  tracks: 0x715344,
};
export function groundTrace(mark, emit) {
  let seed = 17;
  for (const c of String(mark.id)) seed = Math.imul(31, seed) + c.charCodeAt(0);
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
  const radius = Math.max(0.25, Math.min(5, mark.radius ?? 1));
  const color = colors[mark.kind];
  if (!color) return;
  const strength = Math.min(1, Math.ceil(mark.intensity * 10) / 10);
  if (!(strength > 0)) return;
  const rut = mark.kind === 'rut';
  if (rut || mark.kind === 'tracks') {
    const angle = Math.atan2(mark.dy ?? 0, mark.dx ?? 0);
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const steps = Math.ceil(radius * 5);
    for (let i = 0; i < steps; i++) {
      const along = radius * ((2 * (i + 0.5)) / steps - 1);
      const side = i % 2 ? 1 : -1;
      const place = (d) =>
        emit(
          along * c - d * s,
          along * s + d * c,
          (rut ? 0.2 : 0.13) * strength,
          0.053 * strength,
          angle,
          color,
        );
      if (rut) {
        place(0.31);
        place(-0.31);
      } else place(side * 0.114);
    }
    return;
  }
  for (let i = 0; i < Math.min(50, 14 + radius * 8); i++) {
    const t = random() * Math.PI * 2;
    const d = radius * random() ** 0.79;
    const size = (0.055 + random() * 0.19) * strength * (mark.kind === 'bloom' ? 0.55 : 1);
    emit(d * Math.cos(t), d * Math.sin(t), size, size * (0.4 + random() * 0.58), t, color);
  }
}
