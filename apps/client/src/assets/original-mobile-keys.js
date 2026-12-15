import { fetchJsonVerified } from './asset-fetch.js';
import { ORIGINALS_ROOT } from './original-art-index.js';

const base = ORIGINALS_ROOT + 'animation-keys/';

// Older packs address painted frames by position in a specific packed PNG.
// Atlas positions shift even for unrelated bodies when an animation is fixed.
// Keep native metadata authoritative, and translate only the lookup key.
export function unpackMobileKey(packed, meta) {
  if (!Number.isSafeInteger(packed) || packed < 0) return null;
  const h = packed % 1024, w = Math.floor(packed / 1024) % 1024;
  if (w !== meta.w || h !== meta.h) return null;
  const cell = Math.floor(packed / 1048576);
  const page = Math.floor(cell / 16777216);
  const u = Math.floor(cell / 4096) % 4096, v = cell % 4096;
  return `gfxv2/ai4x/hd/mobiles/${String(page).padStart(3, '0')}/${u}-${v}-${w}-${h}.png`;
}

export async function configureOriginalMobiles(manager, native, support) {
  if (native?.animationLayout !== 2) {
    if (support) manager.configureMobileAtlas(support);
    return;
  }
  manager._originalsFromClassic = true;
  manager._originalMobileKey = null;
  let index;
  try {
    const response = await fetch(base + 'index.json', { cache: 'no-cache' });
    if (response.ok && response.headers.get('content-type')?.includes('json')) index = await response.json();
  } catch { /* Optional for packs created with this layout. */ }
  // The key table belongs to the pack's original atlas. Updating a paperdoll
  // fit or an unrelated tile also changes the pack timestamp, but not that
  // atlas. Use the immutable source revision and shard hashes instead.
  const compact = index?.version === 1 && /^[a-f0-9]{64}$/.test(index.revision) && index.shards;
  // A local pre-upgrade support index can provide the same keys if the
  // portable table has not been built. It must never replace native pages.
  if (!compact && (!support || support.animationLayout === native.animationLayout)) {
    if (index) manager._originalMobileKey = () => null;
    return;
  }
  const shards = new Map();
  manager._originalMobileKey = async ({ realBody, action, direction, frame, meta }) => {
    const group = Math.floor(realBody / (compact ? 64 : support.shardSize));
    const row = (compact || support.shards)?.[group];
    if (!row || !/^[a-f0-9]{64}$/.test(row.sha256)) return null;
    if (!compact && !/^nodeuo-originals-support\/metadata\/mobiles-[\da-f-]+\.json$/i.test(row.file)) return null;
    const url = compact ? base + row.sha256 + '.json' : '/assets/' + row.file;
    if (!shards.has(group)) shards.set(group, fetchJsonVerified(url, row).catch(() => null));
    const shard = await shards.get(group);
    if (compact) return unpackMobileKey(shard?.[realBody + '/' + action + '/' + direction]?.[frame], meta);
    const old = shard?.bodies?.[realBody]?.actions?.[action]?.dirs?.[direction]?.[frame];
    return old?.w === meta.w && old.h === meta.h && /^gfxv2\/ai4x\/hd\/mobiles\/\d{3}\/\d+-\d+-\d+-\d+\.png$/.test(old.customFile)
      ? old.customFile : null;
  };
}
