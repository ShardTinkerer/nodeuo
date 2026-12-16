// Coordinates are in unscaled iso pixels, so zooming never changes which
// speaker owns a message. Limit vertical displacement to keep it attributable.
export function arrangeLabels(entries, bounds, healthLines) {
  const lanes = new Map();
  const reserve = (left, right, top, bottom) => {
    const rect = { left, right, top, bottom };
    for (let lane = Math.floor(left / 96); lane <= Math.floor(right / 96); lane++) {
      if (!lanes.has(lane)) lanes.set(lane, []);
      lanes.get(lane).push(rect);
    }
  };
  healthLines?.forEachVisibleBar?.((x, y, w, h) => reserve(x - 1, x + w + 1, y - 1, y + h + 1));
  entries.sort((a, b) => a.priority - b.priority || b.y - a.y || a.serial - b.serial);
  for (const e of entries) {
    const top = Math.max(e.y - 72, bounds.top + e.h);
    const left = e.x - e.w / 2 - 2,
      right = e.x + e.w / 2 + 2;
    if (right < bounds.left || left > bounds.right || top > e.y) {
      e.placed = null;
      continue;
    }
    let y = Math.min(e.y, bounds.bottom);
    const first = Math.floor(left / 96),
      last = Math.floor(right / 96);
    for (let i = 0; i < 8; i++) {
      const before = y;
      for (let lane = first; lane <= last; lane++) {
        for (const box of lanes.get(lane) || []) {
          if (box.left < right && box.right > left && box.bottom > y - e.h && box.top < y) y = box.top;
        }
      }
      if (y < top || y === before) break;
      if (i === 7) y = -Infinity;
    }
    if (y < top) {
      e.placed = null;
      continue;
    }
    e.placed = y;
    reserve(left, right, y - e.h - 2, y + 2);
  }
}

// Give the existing high-resolution glyphs an integral screen-space font
// size. At survey zoom they remain legible. At 4x they no longer cover the
// entire actor. Never mutate the shared Pixi styles or rebuild a glyph atlas.
export function labelScale(mode, zoom, fontSize) {
  if (mode === 'world' || !(fontSize > 0) || !(zoom > 0)) return 1;
  const scale = mode === 'large' ? 1.28 : 1;
  const target = Math.max(13, fontSize) * scale * Math.min(1.3, Math.max(1, zoom));
  return Math.round(target) / (zoom * fontSize);
}

export class FieldLabels {
  entries = [];
  restore() {
    for (const e of this.entries) {
      if (e.node.destroyed) continue;
      e.node.y = e.origin;
      if (e.scaleX != null) e.node.scale.set(e.scaleX, e.scaleY);
      e.node.renderable = true;
    }
    this.entries.length = 0;
  }
  layout(scene, camera, player, selected, photo, names, floating, mode = 'world') {
    const items = this.entries;
    const add = (node, x, y, priority, serial) => {
      if (!node?.visible || !node.renderable || !node.text || !node.parent) return;
      const factor = photo ? 1 : labelScale(mode, camera.zoom, node.style?.fontSize);
      let scaleX, scaleY;
      if (factor !== 1 && node.scale?.set) {
        scaleX = node.scale.x;
        scaleY = node.scale.y;
        node.scale.set(scaleX * factor, scaleY * factor);
      }
      items.push({
        node,
        x,
        y,
        priority,
        serial,
        w: node.width,
        h: node.height,
        origin: node.y,
        scaleX,
        scaleY,
      });
    };
    for (const [serial, vis] of scene._mobiles.sprites) {
      if (!vis.container?.visible || !vis._label) continue;
      const priority = selected === serial ? 0 : player === serial ? 1 : 4;
      if (names?.has(serial)) {
        items.push({ node: vis._label, origin: vis._label.y, duplicate: true });
        continue;
      }
      add(vis._label, vis.container.x, vis.container.y + vis._label.y, priority, serial);
    }
    for (const [serial, e] of names ?? []) add(e.text, e.text.x, e.text.y, 1, serial);
    for (const e of floating ?? []) add(e.text, e.text?.x, e.text?.y, 2, e._serial || 0);
    for (const e of scene._worldText.entries) {
      add(e.node, e.node?.x, e.node?.y, e.kind === 'popup' ? 2 : 3, e.serial);
    }
    if (!photo && items.length) {
      const w = camera.viewW / (2 * camera.zoom),
        h = camera.viewH / (2 * camera.zoom);
      arrangeLabels(
        items.filter((e) => !e.duplicate),
        { left: camera.cx - w, right: camera.cx + w, top: camera.cy - h, bottom: camera.cy + h },
        {
          forEachVisibleBar(visit) {
            scene._healthLines?.forEachVisibleBar?.(visit);
            // Text in the world is rendered before the UI. Reserve the
            // logical bounds of window surfaces to avoid clipped names.
            const ui = scene._ui;
            if (!ui?.gumps) return;
            const ratio = ui.scale / camera.zoom;
            const left = camera.cx - w - camera.viewX / camera.zoom;
            const top = camera.cy - h - camera.viewY / camera.zoom;
            for (const g of ui.gumps) {
              if (!g.node?.visible || g.width < 72 || g.height < 20) continue;
              const x = left + g.x * ratio,
                y = top + g.y * ratio;
              const scale = ratio * (g.contentScale || 1);
              const width = g.width * scale,
                height = g.height * scale;
              if (
                x > camera.cx + w ||
                x + width < camera.cx - w ||
                y > camera.cy + h ||
                y + height < camera.cy - h
              )
                continue;
              visit(x, y, width, height);
            }
          },
        },
      );
    }
    for (const e of items) {
      if (e.placed == null) e.node.renderable = false;
      else if (e.placed !== e.y) e.node.y = e.origin + (e.placed - e.y);
    }
  }
}

export class LensZoom {
  constructor(camera) {
    this.camera = camera;
  }
  setPixelMode(enabled) {
    if (enabled === this.pixel) return;
    this.pixel = enabled;
    if (enabled) {
      this.camera.zoom = Math.max(1, Math.min(4, Math.round(this.target ?? this.camera.zoom)));
      this.target = null;
    }
  }
  step(direction, animate, now) {
    const c = this.camera;
    if (this.pixel) {
      c.zoom = Math.min(4, Math.max(1, direction > 0 ? Math.floor(c.zoom) + 1 : Math.ceil(c.zoom) - 1));
      return;
    }
    // A burst of wheel events may arrive between two rendered frames.
    // Sample the previous transition before retargeting its next stop.
    if (this.target != null) this.tick(now, animate);
    const start = c.zoom;
    c.zoom = this.target ?? start;
    if (direction > 0) c.zoomIn();
    else c.zoomOut();
    this.target = null;
    if (animate && start !== c.zoom) {
      this.start = start;
      this.time = now;
      this.duration = Math.max(110, Math.min(230, 90 + Math.abs(start - c.zoom) * 132));
      this.target = c.zoom;
      c.zoom = this.last = start;
    }
  }
  tick(now, animate) {
    if (this.target == null) return;
    if (this.camera.zoom !== this.last) {
      this.target = null;
      return;
    }
    const t = animate ? Math.min(1, Math.max(0, (now - this.time) / this.duration)) : 1;
    // Keep the 22px half-diamond on the same integral grid as Camera.
    const eased = t * t * (3 - 2 * t);
    const z = this.start + (this.target - this.start) * eased;
    this.camera.zoom = this.last = Math.round(z * 22) / 22;
    if (t === 1 || this.last === this.target) this.target = null;
  }
}
