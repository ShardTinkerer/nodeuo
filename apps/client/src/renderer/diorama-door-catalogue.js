import { OPEN_OFFSETS_BY_PIECE } from './door-tile-index.js';
import { staticEntry } from '../shared/tiledata.js';
import { doorPiece } from './door-pieces.js';

export function doorHints(id, assets) {
  const piece = doorPiece(id, assets);
  if (!piece) {
    if (id === 0x6f5 || id === 0x6f6)
      return { role: 'door', axis: id === 0x6f5 ? 'x' : 'z', doorLift: true, doorOpen: false };
    return;
  }
  const { closedId: base, isOpen: doorOpen, info, category } = piece;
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
