// Geometric reflections. A small fixed strip is clipped against both the
// receiving diamond and the reflected sprite. Empty rows degenerate; the
// mesh always has the same layout so Pixi can reuse the same GPU buffers.
export const SLICES = 10;
const clamp = (n, low, high) => Math.min(high, Math.max(low, n));

export function mirrorStrip(pos, uv, tile, source, phase) {
  const {cx, cy, rx, ry} = tile;
  const {left, top, width, height, mirror} = source;
  const start = Math.max(cy - ry, top);
  const end = Math.min(cy + ry, top + height);
  if (!(height > 0 && width > 0 && end > start)) return false;
  let visible = false;
  for (let i=0;i<=SLICES;i++) {
    const index = i*4;
    const y = start + i*(end-start)/SLICES;
    const dy = Math.abs((y-cy)/ry);
    const extent = rx * (tile.puddle ? Math.sqrt(Math.max(0, 1-dy*dy)) : Math.max(0, 1-dy));
    const dx = Math.sin(phase + y*.39) * (tile.puddle ? .45 : 1.15);
    const x0 = left+dx;
    const lo = clamp(x0, cx-extent, cx+extent);
    const hi = clamp(x0+width, cx-extent, cx+extent);
    if (hi-lo > .01) visible = true;
    pos[index] = lo;
    pos[index+1] = pos[index+3] = y;
    pos[index+2] = hi;
    const u0 = clamp((lo-x0)/width,0,1), u1 = clamp((hi-x0)/width,0,1);
    uv[index] = mirror ? 1-u0 : u0;
    uv[index+2] = mirror ? 1-u1 : u1;
    uv[index+1] = uv[index+3] = clamp(1 - (y-top)/height,0,1);
  }
  return visible;
}

export function triangleStripIndices(n) {
  const data = new Uint32Array(6*n);
  for (let i=0;i<n;i++) {
    const a=2*i;
    data.set([a,a+1,a+2,a+1,a+3,a+2], i*6);
  }
  return data;
}

export function weatherCover(previous, elapsedMs, snow, outdoors) {
  const elapsed = Math.max(0,Math.min(2000,elapsedMs));
  const rate = outdoors && snow ? 1/30000 : -1/60000;
  return clamp(previous + rate*elapsed, 0, 1);
}
