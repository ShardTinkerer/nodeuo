// Only extrapolate real steps, never a camera pan, facet jump or teleport.
export function aheadChunks(prev, x, y, facet, reach, width, height) {
  if (!prev || prev.facet !== facet) return [];
  const dx = x - prev.x,
    dy = y - prev.y;
  if ((!dx && !dy) || Math.max(Math.abs(dx), Math.abs(dy)) > 2) return [];
  const u = Math.sign(dx),
    v = Math.sign(dy),
    jobs = [];
  for (const delta of [0, -1, 1])
    for (const d of [reach, reach + 8]) {
      const cx = Math.floor((x + u * d - v * 8 * delta) / 8);
      const cy = Math.floor((y + v * d + u * 8 * delta) / 8);
      if (cx >= 0 && cy >= 0 && cx < width && cy < height) jobs.push([cx, cy]);
    }
  return jobs;
}

// Compare the lower envelope of three sampling windows in a stable scene.
// Growth on the JS heap alone can be pending GC, so require resource growth.
export function retentionTrend(history) {
  if (history.length < 36) return null;
  const groups = [0, 12, 24].map((i) => history.slice(i, i + 12));
  const minimum = (key) => groups.map((g) => Math.min(...g.map((x) => x[key])));
  const [a, b, c] = minimum('resources');
  const chunks = minimum('chunks');
  if (Math.max(...chunks) - Math.min(...chunks) > 4 || b <= a + 40 || c <= b + 40) return null;
  return { extra: c - a, heapMB: Math.round((minimum('heap')[2] - minimum('heap')[0]) / 1048576) };
}
export function checkStream(renderer, now, resources) {
  if (now < (renderer._healthAt ?? 0)) return;
  renderer._healthAt = now + 5000;
  const history = (renderer._healthSamples ??= []);
  history.push({ chunks: renderer.visuals.size, resources, heap: performance.memory?.usedJSHeapSize || 0 });
  if (history.length > 36) history.shift();
  const warning = retentionTrend(history);
  if (warning && !renderer.retentionWarning) console.warn('[stream] Persistent resource growth', warning);
  renderer.retentionWarning = warning;
}
