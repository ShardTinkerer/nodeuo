// Legacy art is not entirely in doors.txt. These runs are comprised of
// eight consecutive closed/open pairs. The permutation maps art order
// to the actual catalogued hinge, never to the low bits of the graphic.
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

export function doorPiece(id, source) {
  const closed = source.doorPiece?.(id);
  const open = !closed && source.doorPiece?.(id - 1);
  const info = closed || open || classic.get(id) || classic.get(id - 1);
  if (!info) return null;
  const isOpen = Boolean(open || (!closed && !classic.has(id)));
  const closedId = id - Number(isOpen);
  return { closedId, isOpen, info, category: info.category ?? classic.get(closedId)?.category };
}
