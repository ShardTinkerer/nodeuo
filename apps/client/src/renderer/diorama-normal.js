// Project a direction onto an octahedron. Two bytes suffice even for
// highlights, and the optional point[5] uses no additional vertex storage.
// The solid vertex shader unfolds the lower hemisphere before interpolation.
export function packNormal(nx, ny, nz) {
  const scale = Math.abs(nx) + Math.abs(ny) + Math.abs(nz);
  if (!(scale > 0) || !Number.isFinite(scale)) return undefined;
  const x = nx / scale,
    y = ny / scale;
  const u = nz < 0 ? (1 - Math.abs(y)) * (nx < 0 ? -1 : 1) : x;
  const v = nz < 0 ? (1 - Math.abs(x)) * (ny < 0 ? -1 : 1) : y;
  return Math.round((u + 1) * 127.5) + Math.round((v + 1) * 127.5) * 256;
}
