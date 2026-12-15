import { staticFlags } from '../shared/tiledata.js';
import { FLAG_ANIMATION } from '../shared/tiledata-flags.js';

/** True when this static graphic has both a valid animdata row and the
 *  TileFlag.Animation bit. The bit is 0x01000000 in ServUO / CUO; using
 *  StairBack (0x40000000) here disables every animated static in our
 *  extracted tiledata set. */
export function isAnimdataStaticGraphic(tiledata, animdata, graphicId) {
  const id = graphicId | 0;
  if (!animdata?.entries?.[id]) return false;
  return (staticFlags(tiledata, id) & FLAG_ANIMATION) !== 0;
}

// Keep frame state on this animation, never on a pooled sprite. A slow
// atlas decode must not override a frame which has already cycled back.
export function updateStaticAnimation(a, assets, now) {
  const id = assets.currentAnimatedGraphic(a.baseId, now);
  if (id === (a.frameId ?? a.baseId)) {
    a.pendingId = undefined;
    return;
  }
  if (a.pendingId === id) return;
  const cached = assets.staticTextureSync?.(id);
  if (cached) {
    a.pendingId = undefined;
    showFrame(a, id, cached);
    return;
  }
  a.pendingId = id;
  const generation = a.sprite._uoPoolGeneration;
  assets.staticTexture(id).then((tex) => {
    if (tex && a.pendingId === id && a.sprite && !a.sprite.destroyed
        && a.sprite._uoPoolGeneration === generation) showFrame(a, id, tex);
  }).finally(() => {
    if (a.pendingId === id) a.pendingId = undefined;
  }).catch(() => { /* Keep the last visible frame on a missing page. */ });
}

function showFrame(a, id, tex) {
  a.sprite.texture = tex;
  if (a.sprite._uoWaterOverlay) a.sprite._uoWaterOverlay.texture = tex;
  a.frameId = id;
}
