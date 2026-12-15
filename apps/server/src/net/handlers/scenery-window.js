import { clientUpdateRange, nearbyItems } from '../../world/visibility.js';

// 0xBF/5 describes the unscaled game viewport for a negotiated NodeUO
// client. Ordinary clients keep their 0xC8 window. No interaction distances
// or mobile visibility rules depend on this larger rendering window.
export function updateSceneryWindow(state, width, height, refresh) {
  state.screenW = width;
  state.screenH = height;
  if (!state.nodeUOProtocol?.json || !state.mobile || width < 100 || height < 100) return;
  const across = Math.min(128, Math.ceil(width / 44) + 2);
  const down = Math.min(128, Math.ceil(height / 44) + 2);
  const previous = state.sceneryWindow;
  if (previous?.across === across && previous.down === down) return;
  state.sceneryWindow = { across, down };
  refresh(state, state.mobile, state.mobile.x, state.mobile.y, 0);
}

export function* sceneryItems(state, budget) {
  const { world, laboratory } = state.ctx;
  const center = state.mobile;
  const window = state.nodeUOProtocol?.json && state.sceneryWindow;
  const base = clientUpdateRange(state);
  // An edge of a multi can be visible long before its anchor. Exact
  // isometric bounds below keep the candidate square off the wire.
  const radius = window
    ? Math.min(64, Math.max(base, Math.ceil((window.across + window.down) / 2) + 20))
    : base;
  for (const item of nearbyItems(world, center, radius)) {
    const dx = item.x - center.x,
      dy = item.y - center.y;
    const distance = Math.max(Math.abs(dx), Math.abs(dy));
    const anchor = item._multiAnchor || item.multiId != null;
    const publicScenery = !item.lockedDown && !item.secure && !item.corpse && !item.gumpId;
    const decor =
      anchor ||
      (publicScenery &&
        (item.static ||
          item.kind === 'static' ||
          (item.movable === false &&
            (laboratory || item._multiInstance != null || item.door || item.sign || item.light))));
    if (distance <= base) {
      // Under load defer new loose items, never discard an already visible one.
      if (decor || distance <= budget || state._visibleItems?.has(item.serial >>> 0)) yield item;
    } else if (decor && window) {
      const pad = anchor ? 34 : 2;
      const vertical = dx + dy - (((item.z ?? 0) - (center.z ?? 0)) * 4) / 22;
      if (Math.abs(dx - dy) <= window.across + pad && Math.abs(vertical) <= window.down + pad + 8) yield item;
    }
  }
}
