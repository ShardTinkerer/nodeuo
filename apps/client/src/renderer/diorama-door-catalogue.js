// Legacy art is not entirely in doors.txt. These runs are comprised of
// eight consecutive closed/open pairs. The permutation maps art order
// to the actual catalogued hinge, never to the low bits of the graphic.
import { OPEN_OFFSETS_BY_PIECE } from './door-tile-index.js';
import { staticEntry } from '../shared/tiledata.js';
const classic = new Map();
for (const [base, category] of [
  [0xe8, 11],
  [0x314, 11],
  [0x324, 11],
  [0x334, 12],
  [0x344, 13],
  [0x354, 14],
  [0x675, 0],
  [0x685, 1],
  [0x695, 2],
  [0x6a5, 3],
  [0x6b5, 4],
  [0x6c5, 0],
  [0x6d5, 5],
  [0x6e5, 6],
  [0x824, 7],
  [0x839, 8],
  [0x84c, 9],
  [0x866, 10],
  [0x1fed, 1],
  [0x367b, 24],
  [0x368b, 25],
  [0x9ad7, 35],
  [0x9b3c, 36],
])
  for (let i = 0; i < 8; i++) classic.set(base + 2 * i, { category, pieceIdx: [2, 3, 0, 1, 4, 5, 6, 7][i] });
for (const [category, ...ids] of [
  [15, 0x2423, 0x241f],
  [16, 0x2a0f, 0x2a0d, 0x2a13, 0x2a11],
  [17, 0x2a07, 0x2a05, 0x2a0b, 0x2a09],
  [18, 0x2a17, 0x2a15, 0x2a1b, 0x2a19],
  [19, 0x31ae, 0x31ac, 0x2d48, 0x2d46],
  [20, 0x2d65, 0x31a0, 0x2d63, 0x31a2],
  [21, 0x2d69, 0x31a4, 0x2d67, 0x31a6],
  [22, 0x2d6d, 0x31aa, 0x2d6b, 0x31a8],
  [23, 0x2fe4, 0x319c, 0x2fe2, 0x319e],
])
  ids.forEach((id, pieceIdx) => classic.set(id, { category, pieceIdx }));

export function doorHints(id, assets) {
  const closed = assets.doorPiece?.(id);
  const open = !closed && assets.doorPiece?.(id - 1);
  const info = closed || open || classic.get(id) || classic.get(id - 1);
  if (!info) {
    if (id === 0x6f5 || id === 0x6f6)
      return { role: 'door', axis: id === 0x6f5 ? 'x' : 'z', doorLift: true, doorOpen: false };
    return;
  }
  const doorOpen = Boolean(open || (!closed && !classic.has(id)));
  const base = id - Number(doorOpen);
  const category = info.category ?? classic.get(base)?.category;
  const stats = staticEntry(assets.tiledata, base);
  const result = { role: 'door', doorIndex: info.pieceIdx & 7, doorOpen, doorCategory: category };
  // Several open graphics have zero height or are titled "secret door"
  // even when the closed form is an ordinary sliding door.
  if (doorOpen && stats?.height) result.height = stats.height;
  if (doorOpen && stats?.name) result.doorName = stats.name.toLowerCase();
  if (
    (category >= 15 && category <= 23) ||
    (category >= 26 && category <= 29) ||
    category === 31 ||
    category === 32 ||
    category === 34
  ) {
    // Four-entry categories use the last pair on the orthogonal wall.
    result.axis = info.pieceIdx < (category === 15 ? 1 : 2) ? 'x' : 'z';
  }
  return result;
}

export function threshold(t) {
  const offset = t.doorOpen && !t.doorLift ? OPEN_OFFSETS_BY_PIECE[t.doorIndex] : null;
  return offset ? { ...t, x: t.x - offset.dx, z: t.z - offset.dy } : t;
}

export function doorStyle(t) {
  const n = t.doorName ?? t.name ?? '';
  const c = t.doorCategory;
  if (t.doorLift || n === 'portcullis') return 'lift';
  if ((c >= 11 && c <= 14) || /secret/.test(n)) return 'secret';
  if ((c >= 15 && c <= 18) || /sliding/.test(n)) return 'slide';
  if (c === 1 || c === 34 || /barred|prison/.test(n)) return 'bars';
  if (c === 7 || c === 9 || /iron gate/.test(n)) return 'grille';
  if (c === 8 || c === 10 || /wooden gate/.test(n)) return 'fence';
  if (c === 24 || c === 23 || /crystal|moon/.test(n)) return 'moon';
  if (c === 0 || c === 25 || /metal|iron/.test(n)) return 'iron';
  if (c === 2 || /rattan/.test(n)) return 'wicker';
  if ((c >= 19 && c <= 22) || /ornate|elven/.test(n)) return 'carved';
  return 'oak';
}
