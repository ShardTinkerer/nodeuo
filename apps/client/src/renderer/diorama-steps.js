// The same orientation and rise must drive the structural mesh and the
// local actor contact solver. Neither function changes walk validation.
export function stepDirection(t) {
  // The straight stairs in stairs.txt rise N/E/S/W. Without a catalogue
  // the top two tiledata bits encode N/E/W/S, apart from the two families
  // below that reuse flag pairs across distinct directions.
  if (t.stair >= 0 && t.stair < 4) return t.stair;
  if (/^(gargstair|gragstair)/.test(t.name)) return [1, 0, 2, 3][(t.id - 0x435a) & 3];
  if (!t.name && t.exhibit === 'district' && t.id >= 0x360a && t.id <= 0x360d)
    return [1, 2, 0, 3][t.id - 0x360a];
  return [0, 1, 3, 2][t.flags >>> 30];
}
export const stepRise = (t) => Math.max(2, t.height || 5) / 7;

export function stepHeight([side, base, rise], x, z) {
  const offset = side & 1 ? x : z;
  const u = (side === 0 || side === 3 ? -offset : offset) + 0.5;
  return base + (rise * (1 + Math.max(0, Math.min(2, Math.floor(3 * u))))) / 3;
}
