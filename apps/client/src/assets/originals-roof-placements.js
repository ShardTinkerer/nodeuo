import { ORIGINALS_FILE } from './original-art-index.js';

const LEAF_ROOF_FACET = 5;
const placementFile = /^\/custom\/nodeuo-originals\/placements\/leaf-roofs-[a-f0-9]{20}\.json$/;
const modes = new Set(['level', 'pitch']);
const roofIds = new Set([0x2ba5, 0x2ba6]);
const address = (id, x, y, z) => id + '/' + x + '/' + y + '/' + z;
const tileCoordinate = n => Number.isSafeInteger(n) && n >= 0 && n <= 65535;

export function validLeafRoofPlacementPath(file) {
  return typeof file === 'string' && placementFile.test(file);
}

export function parseLeafRoofPlacements(doc) {
  if (doc?.schemaVersion !== 1 || doc.format !== 'nodeuo.originals-leaf-roofs'
    || doc.facet !== LEAF_ROOF_FACET || !Array.isArray(doc.placements)) return null;
  const entries = new Map();
  for (const row of doc.placements) {
    const { id, x, y, z, mode } = row ?? {};
    if (!roofIds.has(id) || !tileCoordinate(x) || !tileCoordinate(y)
      || !Number.isSafeInteger(z) || z < -128 || z > 127 || !modes.has(mode)) return null;
    const art = doc.art?.[id]?.[mode], key = address(id, x, y, z);
    if (entries.has(key) || !ORIGINALS_FILE.test(art?.file ?? '')
      || art.w !== 48 || art.h !== 63 || art.scale !== 4) return null;
    entries.set(key, { file: art.file, width: art.w, height: art.h, scale: art.scale, gfxV2: true });
  }
  return entries;
}

export function leafRoofPlacement(manager, facet, id, x, y, z, fetchIndex = fetch) {
  if (manager.graphicsVersion !== 'originals' || facet !== LEAF_ROOF_FACET || !roofIds.has(id)) return null;
  const file = manager._originalArt?.leafRoofPlacements?.file;
  if (!validLeafRoofPlacementPath(file)) return null;
  if (manager._leafRoofPlacements?.file !== file) {
    const pending = Promise.resolve().then(async () => {
      const response = await fetchIndex(file, { cache: 'force-cache' });
      if (!response.ok || !response.headers.get('content-type')?.includes('json')) return null;
      return parseLeafRoofPlacements(await response.json());
    }).catch(() => null);
    manager._leafRoofPlacements = { file, pending };
  }
  return manager._leafRoofPlacements.pending.then(entries => entries?.get(address(id, x, y, z)) ?? null);
}
