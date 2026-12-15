import { moveItem } from './_movement.js';
import { itemBySerial } from './_entities.js';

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
// 0x675 (WestCW) is piece 2 and swings (-1,+1). Low graphic bits alone
// cannot identify a hinge because the families are not eight-aligned.
const OPEN_OFFSETS = [
  { dx: -1, dy: 0 }, // 0 — WestCCW (housedata pieces[0] = 0x679)
  { dx: 1, dy: -1 }, // 1 — EastCW  (housedata pieces[1] = 0x67b)
  { dx: -1, dy: 1 }, // 2 — WestCW  (housedata pieces[2] = 0x675)
  { dx: 1, dy: 1 }, // 3 — EastCCW (housedata pieces[3] = 0x677)
  { dx: 1, dy: 1 }, // 4 — SouthCW (housedata pieces[4] = 0x67d)
  { dx: 1, dy: -1 }, // 5 — NorthCCW(housedata pieces[5] = 0x67f)
  { dx: 0, dy: 0 }, // 6 — SouthCCW(housedata pieces[6] = 0x681)
  { dx: 0, dy: -1 }, // 7 — NorthCW (housedata pieces[7] = 0x683)
];

const LIFT = { dx: 0, dy: 0, rise: 20 };
const STILL = { dx: 0, dy: 0 };
function displacement(api, id) {
  if (id === 0x6f5 || id === 0x6f6) return LIFT;
  return OPEN_OFFSETS[doorPieceFor(api, id)?.pieceIdx] ?? STILL;
}

// A generator, a saved world and a moving leaf all refer to the same
// doorway. Old saves may only have the displaced coordinates of an open leaf.
export function doorThreshold(api, item) {
  const door = item.door;
  const { dx, dy, rise = 0 } = door?.isOpen ? displacement(api, door.closedId) : STILL;
  return {
    x: door?.closedX ?? item.x - dx,
    y: door?.closedY ?? item.y - dy,
    z: door?.closedZ ?? (item.z ?? 0) - rise,
  };
}

// Keep compact styles on their own wall axes. In eight-piece styles the
// low bit selects the hinge, so rotating both halves preserves the pair.
const EIGHT = { south: 2, east: 4, north: 0, west: 6 };
const FOUR = { south: 0, east: 2, north: 1, west: 3 };
export function rotateDoor(api, item, style, facing) {
  const { pieces, pieceIdx, isOpenGraphic } = style;
  const slot = pieces.length === 8 ? EIGHT[facing] + (pieceIdx & 1)
    : pieces.length === 4 ? FOUR[facing] : Number(facing === 'east' || facing === 'west');
  const closedId = pieces[slot];
  if (!closedId) return false;
  const door = item.door ??= { closedId: pieces[pieceIdx], isOpen: isOpenGraphic };
  const origin = doorThreshold(api, item);
  if (door.linkSerial && door.closedId !== closedId) {
    const linked = itemBySerial(api, door.linkSerial)?.door;
    if (linked?.linkSerial === item.serial) delete linked.linkSerial;
    delete door.linkSerial;
  }
  Object.assign(door, {
    closedId, openId: closedId + 1, facing,
    closedX: origin.x, closedY: origin.y, closedZ: origin.z,
  });
  positionDoor(api, item, door.isOpen);
  return true;
}

// Keep one threshold across double clicks, triggers, switches and edits.
export function positionDoor(api, item, open) {
  const door = item.door;
  const origin = doorThreshold(api, item);
  const { dx, dy, rise = 0 } = displacement(api, door.closedId);
  door.closedX = origin.x;
  door.closedY = origin.y;
  door.closedZ = origin.z;
  door.isOpen = !!open;
  item.itemId = (open ? door.openId : door.closedId) ?? item.itemId;
  moveItem(api, item, {
    x: door.closedX + (open ? dx : 0),
    y: door.closedY + (open ? dy : 0),
    z: Math.min(127, door.closedZ + (open ? rise : 0)),
    map: item.map,
  });
}
