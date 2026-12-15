import { fitHud, hudViewport, watchHudLayout } from './hud-frame.js';

// DOM panels always paint above the Pixi stage. A saved radar position may
// be perfectly on screen yet completely hidden by the expanded command list.
export function watchMinimapLayout(gump) {
  const panels = Array.from(document.querySelectorAll('#uo-cmd-panel, .uo-hud-panel, #uo-journal'));
  function layout() {
    const viewport = hudViewport(gump);
    const obstacles = [];
    for (const panel of panels) {
      const { left, top, width, height } = panel.getBoundingClientRect();
      if (!width || !height) continue;
      const s = viewport.scale;
      obstacles.push({ left: left / s, top: top / s, right: (left + width) / s, bottom: (top + height) / s });
    }
    for (const other of gump._uiManager?.gumps ?? []) {
      if (!other.node.visible || !['topbar', 'actionbar'].includes(other.type)) continue;
      const s = other.contentScale || 1;
      obstacles.push({ left: other.x, top: other.y, right: other.x + other.width * s, bottom: other.y + other.height * s });
    }
    const { x, y, scale } = minimapPosition(gump, viewport, obstacles);
    gump.setPosition(x, y);
    fitHud(gump, viewport, scale);
  }
  const unwatch = watchHudLayout(gump, layout);
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(layout) : null;
  for (const panel of panels) observer?.observe(panel);
  return () => { observer?.disconnect(); unwatch(); };
}

// Try the nearest clear edge at full size first. On a narrow viewport,
// shrink only if there is no clear position between the existing panels.
export function minimapPosition(gump, viewport, obstacles) {
  const gap = 6;
  let best = { overlap: Infinity };
  for (const scale of [1, .9, .8, .7, .6, .5]) {
    const w = Math.ceil(gump.width * scale), h = Math.ceil(gump.height * scale);
    const maxX = Math.floor(viewport.width - w - 4), maxY = Math.floor(viewport.height - h - 4);
    if (maxX < 0 || maxY < 0) continue;
    const xs = [Math.max(0, Math.min(gump.x, maxX)), 0, maxX];
    const ys = [Math.max(0, Math.min(gump.y, maxY)), 0, maxY];
    for (const r of obstacles) {
      xs.push(Math.floor(r.left - w - gap), Math.ceil(r.right + gap));
      ys.push(Math.floor(r.top - h - gap), Math.ceil(r.bottom + gap));
    }
    for (const x of xs) for (const y of ys) {
      if (x < 0 || y < 0 || x > maxX || y > maxY) continue;
      let overlap = 0;
      for (const r of obstacles) {
        overlap += Math.max(0, Math.min(x + w, r.right + gap) - Math.max(x, r.left - gap))
          * Math.max(0, Math.min(y + h, r.bottom + gap) - Math.max(y, r.top - gap));
      }
      overlap /= w * h;
      const distance = (x - gump.x) ** 2 + (y - gump.y) ** 2;
      if (overlap < best.overlap || (overlap === best.overlap && distance < best.distance)) {
        best = { x, y, scale, overlap, distance };
      }
    }
    if (!best.overlap) break;
  }
  return best.scale ? best : { x: 0, y: 0, scale: 1 };
}
