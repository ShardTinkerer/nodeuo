export const IMAGEGEN_ROOT = '/custom/gfxv2/imagegen-library/';

// World art has at most 256 IDs per shard; animation art follows its source page.
export function imagegenShardKey(source, mobilePageBuckets = {}) {
  const tile = /^gfxv2\/ai4x\/hd\/(land|static|gump|texmap)\/([a-f0-9]{4,8})\.png$/.exec(source);
  if (tile) return `${tile[1]}/${tile[2].slice(0, -2)}`;
  const frame = /^gfxv2\/ai4x\/hd\/mobiles\/(\d{3})\/[a-z0-9-]+\.png$/.exec(source);
  if (!frame) return null;
  const count = mobilePageBuckets[frame[1]] ?? 1;
  if (count === 1) return `mobiles/${frame[1]}`;
  if (!Number.isInteger(count) || count < 2 || count > 256 || (count & (count - 1))) return null;
  let hash = 2166136261;
  for (let i = 0; i < source.length; i++) hash = Math.imul(hash ^ source.charCodeAt(i), 16777619);
  return `mobiles/${frame[1]}-${((hash >>> 0) & (count - 1)).toString(16).padStart(2, '0')}`;
}

export function validImagegenShardPath(file) {
  return typeof file === 'string' && /^\/custom\/gfxv2\/imagegen-library\/manifests\/(?:(?:land|static|gump|texmap)-[a-f0-9]{2,6}|mobiles-\d{3}(?:-[a-f0-9]{2})?)-[a-f0-9]{16}\.json$/.test(file);
}
