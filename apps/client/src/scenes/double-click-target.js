/** Preserve the first mobile of a double click while its animation changes
 * the silhouette under the pointer between the two mouse presses. */
export function armedMobileForDoubleClick(serial, point, x, y, expiresAt, now, mobiles) {
  const id = Number(serial) >>> 0;
  if (!id || !point || !mobiles?.has?.(id) || now >= expiresAt) return 0;
  const dx = x - point.x;
  const dy = y - point.y;
  return dx * dx + dy * dy <= 12 * 12 ? id : 0;
}
