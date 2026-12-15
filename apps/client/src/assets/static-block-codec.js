// UO statics use seven bytes per record. Keep the two decoding paths
// identical, including the signed elevation and invalid-offset guards.
export function decodeStatics(view, offset, size) {
  const rows = [];
  if (offset < 0 || size < 0 || offset + size > view.byteLength) return rows;
  for (let i = offset; i + 7 <= offset + size; i += 7) {
    const x = view.getUint8(i + 2),
      y = view.getUint8(i + 3);
    if (x > 7 || y > 7) continue;
    rows.push({
      id: view.getUint16(i, true),
      x,
      y,
      z: view.getInt8(i + 4),
      hue: view.getUint16(i + 5, true),
    });
  }
  return rows;
}
