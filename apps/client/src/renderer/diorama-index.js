import { STRIDE, TRIANGLE_SIZE } from './diorama-geometry.js';

// Mesh primitives are emitted in local groups (one building, tree, limb...).
// Reject batches of faces with a slab test before doing exact ray tests.
// The index borrows the GPU upload array. It never copies vertex data.
export const BATCH = 48 * TRIANGLE_SIZE;
export function indexMesh({ data, boxes: prebuilt, dirtyStart = 0, dirtyEnd = data.length }, previous) {
  if (prebuilt) return { data, boxes: prebuilt };
  // Only actor batches with the same layout can retain their old bounds.
  const reuse = previous && previous.data.length === data.length && previous.data.buffer === data.buffer;
  const boxes = reuse ? previous.boxes : new Float32Array(Math.ceil(data.length / BATCH) * 6);
  const first = reuse ? Math.floor(dirtyStart / BATCH) : 0;
  const last = reuse ? dirtyEnd : data.length;
  for (let i = first * BATCH, k = first * 6; i < last; i += BATCH, k += 6) {
    let a = Infinity,
      b = Infinity,
      c = Infinity,
      d = -Infinity,
      e = -Infinity,
      f = -Infinity;
    for (let j = i, end = Math.min(i + BATCH, data.length); j < end; j += STRIDE) {
      const x = data[j],
        y = data[j + 1],
        z = data[j + 2];
      a = Math.min(a, x);
      b = Math.min(b, y);
      c = Math.min(c, z);
      d = Math.max(d, x);
      e = Math.max(e, y);
      f = Math.max(f, z);
    }
    boxes[k] = a;
    boxes[k + 1] = b;
    boxes[k + 2] = c;
    boxes[k + 3] = d;
    boxes[k + 4] = e;
    boxes[k + 5] = f;
  }
  return { data, boxes };
}
