import { Texture, ImageSource } from 'pixi.js';
import { fetchJson } from './asset-fetch.js';
import artisticStatics from './gfxv2-art.json' with { type: 'json' };
import artisticPaperdolls from './gfxv2-paperdoll-art.json' with { type: 'json' };
import { imagegenShardKey, validImagegenShardPath } from './gfxv2-imagegen-index.js';

const STORAGE_KEY = 'uo.graphicsVersion';
export function graphicsVersion() {
  try {
    const query = new URL(globalThis.location?.href ?? 'http://localhost').searchParams.get('graphicsVersion');
    return (query ?? globalThis.localStorage?.getItem(STORAGE_KEY)) === 'gfxv2' ? 'gfxv2' : 'classic';
  } catch { return 'classic'; }
}
export function saveGraphicsVersion(version) {
  try { globalThis.localStorage?.setItem(STORAGE_KEY, version === 'gfxv2' ? 'gfxv2' : 'classic'); } catch { /* Storage unavailable. */ }
}
export async function gfxV2Catalog() {
  try {
    const response = await fetch('/assets/gfxv2/index.json', { cache: 'no-cache' });
    if (!response.ok || !response.headers.get('content-type')?.includes('json')) return null;
    const index = await response.json();
    return index?.schemaVersion === 1 && index.format === 'nodeuo.gfxv2' && index.complete === true ? index : null;
  } catch { return null; }
}
export async function initializeGfxV2(manager, kinds = ['land', 'static', 'gump', 'texmap']) {
  if (manager.graphicsVersion !== 'gfxv2') return null;
  manager._gfxV2IndexPromise ??= gfxV2Catalog();
  const index = await manager._gfxV2IndexPromise;
  if (!index) {
    manager.graphicsVersion = 'classic';
    saveGraphicsVersion('classic');
    return null;
  }
  manager._gfxV2ImagegenPromise ??= fetch('/custom/gfxv2/imagegen-library/index.json', { cache: 'no-cache' })
    .then(async response => {
      if (!response.ok || !response.headers.get('content-type')?.includes('json')) return null;
      const art = await response.json();
      return [1, 2].includes(art?.schemaVersion) && art.format === 'nodeuo.imagegen-library' ? art : null;
    }).catch(() => null);
  manager._gfxV2ImagegenArt = await manager._gfxV2ImagegenPromise;
  manager._gfxV2Revision = index.finishedAt ?? index.startedAt ?? '';
  manager._gfxV2KindLoads ??= new Map();
  await Promise.all(kinds.map(async (kind) => {
    if (!manager._gfxV2KindLoads.has(kind)) manager._gfxV2KindLoads.set(kind,
      fetchJson(`/assets/${index.metadata[kind]}?v=${encodeURIComponent(manager._gfxV2Revision)}`));
    const manifest = await manager._gfxV2KindLoads.get(kind);
    const records = new Map(Object.entries(manifest.tiles).map(([id, tile]) => [Number(id), tile]));
    const artistic = kind === 'static' ? artisticStatics : kind === 'gump' ? artisticPaperdolls : {};
    for (const [id, variants] of Object.entries(artistic)) {
      const tile = index.scale >= 4 && variants.variant4x ? variants.variant4x : variants;
      if (manifest.tiles[id] && tile.scale <= index.scale) { manifest.tiles[id] = tile; records.set(Number(id), tile); }
    }
    if (kind === 'static') {
      // Match the original resolver: network art IDs are usually local,
      // while extracted static IDs have the 0x4000 art offset.
      for (let id = 0; id < 0xc000; id++) {
        const tile = manifest.tiles[id] ?? manifest.tiles[id + 0x4000];
        if (tile) records.set(id, tile);
      }
    }
    for (const [id, tile] of records) {
      // Explicit shard custom art keeps precedence over the experimental pack.
      if (manager._assetOverrides[kind].has(Number(id)) && !manager._assetOverrides[kind].get(Number(id)).gfxV2) continue;
      manager._assetOverrides[kind].set(Number(id), { file: tile.file, width: tile.w, height: tile.h,
        scale: tile.scale, gfxV2: true, sampling: 'linear', metadata: {} });
    }
  }));
  return index;
}

// These textures own their image and GPU source. They deliberately bypass
// Pixi's global Assets cache, which would retain every separate sprite forever.
export async function imagegenReplacement(manager, file) {
  const index = manager._gfxV2ImagegenArt;
  if (index?.schemaVersion !== 2) return index?.replacements?.[file];
  const key = imagegenShardKey(file, index.mobilePageBuckets), descriptor = index.shards?.[key];
  if (!key || !validImagegenShardPath(descriptor?.file)) return null;
  const path = descriptor.file;
  const cache = manager._gfxV2ImagegenShards ??= new Map();
  if (cache.has(path)) {
    const shard = cache.get(path); cache.delete(path); cache.set(path, shard);
    return shard?.replacements?.[file];
  }
  const pending = manager._gfxV2ImagegenShardLoads ??= new Map();
  if (!pending.has(path)) {
    const request = fetch(path, { cache: 'force-cache' }).then(async response => {
      if (!response.ok || !response.headers.get('content-type')?.includes('json')) return null;
      const shard = await response.json();
      return shard?.schemaVersion === 1 && shard.format === 'nodeuo.imagegen-shard'
        && shard.key === key ? shard : null;
    }).catch(() => null).then(shard => {
      cache.set(path, shard);
      while (cache.size > 32) cache.delete(cache.keys().next().value);
      return shard;
    }).finally(() => pending.delete(path));
    pending.set(path, request);
  }
  const shard = await pending.get(path);
  return shard?.replacements?.[file];
}

export async function loadGfxV2Texture(manager, file, { scale = 2, width, height } = {}) {
  const artistic = await imagegenReplacement(manager, file);
  if (artistic?.scale === scale && artistic.w === width && artistic.h === height
    && artistic.file?.startsWith('/custom/gfxv2/') && !artistic.file.includes('..')) file = artistic.file;
  const stats = manager.gfxV2Stats;
  stats.requests++;
  const url = file.startsWith('/custom/gfxv2/') ? file : `/assets/${file}`;
  const response = await fetch(`${url}${url.includes('?') ? '&' : '?'}v=${encodeURIComponent(manager._gfxV2Revision ?? '')}`);
  if (!response.ok) throw new Error(`GFX v2 image ${response.status}: ${file}`);
  if (!response.headers.get('content-type')?.startsWith('image/'))
    throw new Error(`GFX v2 image missing or invalid content type: ${file}`);
  const bitmap = await globalThis.createImageBitmap(await response.blob(), { premultiplyAlpha: 'premultiply' });
  if (bitmap.width !== width * scale || bitmap.height !== height * scale) {
    bitmap.close(); throw new Error(`GFX v2 dimensions do not match metadata: ${file}`);
  }
  const source = new ImageSource({ resource: bitmap, resolution: scale, scaleMode: 'linear',
    alphaMode: 'premultiplied-alpha', autoGenerateMipmaps: false });
  const texture = new Texture({ source });
  texture._uoGfxV2 = true;
  texture._uoGfxV2Bytes = bitmap.width * bitmap.height * 4;
  texture._uoGfxV2File = file;
  stats.decoded++; stats.liveTextures++; stats.liveBytes += texture._uoGfxV2Bytes;
  stats.peakBytes = Math.max(stats.peakBytes, stats.liveBytes);
  return texture;
}
export function disposeGfxV2Texture(manager, texture) {
  if (!texture?._uoGfxV2 || texture.destroyed) return;
  const resource = texture.source?.resource;
  texture.destroy(true);
  resource?.close?.();
  manager.gfxV2Stats.liveTextures--;
  manager.gfxV2Stats.liveBytes -= texture._uoGfxV2Bytes;
  manager._gfxV2Owners?.delete(texture);
}
export function trackGfxV2Texture(manager, texture, cache, key) {
  if (!texture?._uoGfxV2) return;
  manager._gfxV2Owners ??= new Map();
  manager._gfxV2Owners.set(texture, { cache, key });
  const budget = manager.runtimeProfile?.atlasBytes ?? 768 * 1024 ** 2;
  for (const [candidate, owner] of manager._gfxV2Owners) {
    if (manager.gfxV2Stats.liveBytes <= budget) break;
    if (candidate === texture || candidate._uoLiveSpriteRefs > 0) continue;
    if (owner.cache.get(owner.key) === candidate || owner.cache.get(owner.key)?.texture === candidate) owner.cache.delete(owner.key);
    disposeGfxV2Texture(manager, candidate);
  }
}
