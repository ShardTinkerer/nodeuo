// The 20220424 Vulkan engine can corrupt a long sequence of differently
// sized images. Every invocation receives one fixed RGBA canvas size.
// Padding is temporary: final files retain exactly the original bounds.
export function fixedCanvasBatches(jobs, limit = 4096) {
  const buckets = new Map();
  for (const job of jobs) for (const entry of job.entries) {
    const width = Math.ceil(entry.w / 16) * 16;
    const height = Math.ceil(entry.h / 16) * 16;
    const key = `${width}x${height}`;
    if (!buckets.has(key)) buckets.set(key, { width, height, entries: [] });
    buckets.get(key).entries.push(entry);
  }
  const batches = [];
  for (const [key, bucket] of [...buckets].sort((a, b) => b[1].entries.length - a[1].entries.length)) {
    for (let offset = 0; offset < bucket.entries.length; offset += limit) {
      batches.push({ kind: 'fixed-rgba', page: `${key}-${offset / limit}`, width: bucket.width,
        height: bucket.height, entries: bucket.entries.slice(offset, offset + limit) });
    }
  }
  return batches;
}
