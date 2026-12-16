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

export class FieldLabels {
  entries = [];
  restore() {
    for (const e of this.entries) {
      if (e.node.destroyed) continue;
      e.node.y = e.origin;
      e.node.renderable = true;
    }
    this.entries.length = 0;
  }
  layout(scene, camera, player, selected, photo, names, floating) {
    const items = this.entries;
    const add = (node, x, y, priority, serial) => {
      if (!node?.visible || !node.renderable || !node.text || !node.parent) return;
      items.push({ node, x, y, priority, serial, w: node.width, h: node.height, origin: node.y });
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
    if (!photo) {
      const w = camera.viewW / (2 * camera.zoom),
        h = camera.viewH / (2 * camera.zoom);
      arrangeLabels(
        items.filter((e) => !e.duplicate),
        { left: camera.cx - w, right: camera.cx + w, top: camera.cy - h, bottom: camera.cy + h },
        scene._healthLines,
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
  step(direction, animate, now) {
    const c = this.camera;
    const start = c.zoom;
    c.zoom = this.target ?? start;
    if (direction > 0) c.zoomIn();
    else c.zoomOut();
    this.target = null;
    if (animate && start !== c.zoom) {
      this.start = start;
      this.time = now;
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
    const t = animate ? Math.min(1, Math.max(0, (now - this.time) / 190)) : 1;
    // Keep the 22px half-diamond on the same integral grid as Camera.
    const z = this.target + (this.start - this.target) * (1 - t) ** 3;
    this.camera.zoom = this.last = Math.round(z * 22) / 22;
    if (t === 1 || this.last === this.target) this.target = null;
  }
}
