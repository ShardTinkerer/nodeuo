/** Merge one-based wire pages into the reader's zero-based page array. */
export function mergeBookPages(info, pages, edited = null) {
  const changed = new Set();
  if (!Array.isArray(pages)) return changed;
  const contents = info.pages ??= [];
  for (const { num, lines } of pages) {
    const index = num - 1;
    if (!Number.isInteger(num) || num < 1 || num > info.pageCount ||
        !Array.isArray(lines) || edited?.has(index)) continue;
    contents[index] = lines.slice();
    changed.add(index);
  }
  return changed;
}
