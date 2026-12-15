import { moveItem } from './_movement.js';

export const ELVEN = [0x2d69, 0x2d67, 0x31a4, 0x31a6];
export const MOON = [0x2fe4, 0x2fe2, 0x319c, 0x319e];

// Coverage for legacy families missing from doors.txt and servers with
// no house data. Retain the same piece ordering used by the 2D renderer.
const fallback = new Map();
for (const base of [
  0xe8, 0x314, 0x324, 0x334, 0x344, 0x354, 0x675, 0x685, 0x695, 0x6a5, 0x6b5, 0x6c5, 0x6d5, 0x6e5, 0x824,
  0x839, 0x84c, 0x866, 0x1fed,
]) {
  [2, 3, 0, 1, 4, 5, 6, 7].forEach((pieceIdx, i) => fallback.set(base + 2 * i, { category: base, pieceIdx }));
}
for (const closed of [ELVEN, MOON]) {
  [0, 2, 1, 3].forEach((pieceIdx, i) => fallback.set(closed[i], { category: closed[0], pieceIdx }));
}

[0x2a0f, 0x2a0d, 0x2a13, 0x2a11].forEach((id, pieceIdx) => fallback.set(id, { category: 16, pieceIdx }));

export function doorPieceFor(api, id) {
  return api.housedata?.doorPiece?.(id) ?? fallback.get(id);
}

// Closed to open translation indexed by housedata pieceIdx. In retail art
// 0x675 (WestCCW) is piece 2 and swings (-1,+1). Low graphic bits alone
// cannot identify a hinge because the families are not eight-aligned.
const OPEN_OFFSETS = [
  { dx: -1, dy: 0 }, // 0 — WestCW  (housedata pieces[0] = 0x679)
  { dx: 1, dy: -1 }, // 1 — EastCCW (housedata pieces[1] = 0x67b)
  { dx: -1, dy: 1 }, // 2 — WestCCW (housedata pieces[2] = 0x675)
  { dx: 1, dy: 1 }, // 3 — EastCW  (housedata pieces[3] = 0x677)
  { dx: 1, dy: 1 }, // 4 — SouthCW (housedata pieces[4] = 0x67d)
  { dx: 1, dy: -1 }, // 5 — SouthCCW(housedata pieces[5] = 0x67f)
  { dx: 0, dy: 0 }, // 6 — NorthCW (housedata pieces[6] = 0x681)
  { dx: 0, dy: -1 }, // 7 — NorthCCW(housedata pieces[7] = 0x683)
];

// The same movement must be used for double-clicks, triggers and switches.
// Remember the threshold so repeated use never accumulates a shift, even
// when loading an already-open graphic from a world save.
export function positionDoor(api, item, open) {
  const door = item.door;
  const lift = door.closedId === 0x6f5 || door.closedId === 0x6f6;
  const info = doorPieceFor(api, door.closedId);
  const { dx, dy } = OPEN_OFFSETS[info?.pieceIdx] ?? { dx: 0, dy: 0 };
  const rise = lift ? 20 : 0;
  door.closedX ??= item.x - (door.isOpen ? dx : 0);
  door.closedY ??= item.y - (door.isOpen ? dy : 0);
  door.closedZ ??= (item.z ?? 0) - (door.isOpen ? rise : 0);
  door.isOpen = !!open;
  item.itemId = (open ? door.openId : door.closedId) ?? item.itemId;
  moveItem(api, item, {
    x: door.closedX + (open ? dx : 0),
    y: door.closedY + (open ? dy : 0),
    z: Math.min(127, door.closedZ + (open ? rise : 0)),
    map: item.map,
  });
}
