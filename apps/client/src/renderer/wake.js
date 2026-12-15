import { bus } from '../core/event-bus.js';
import { world } from '../world/world.js';
import { assets } from '../assets/asset-manager.js';
import { FLAG_WET } from '../shared/tiledata-flags.js';
import { landEntry } from '../shared/tiledata.js';
import { spriteLeaseValid } from './sprite-pool.js';

const key = (x, y) => (y << 16) | (x & 0xffff);
const valid = (t) =>
  t && !t.puddle && (!t.sprite || (t.sprite.visible && spriteLeaseValid(t.sprite, t.lease)));
const directions = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

export function wakeSegment(info, born) {
  const { serial, fromX, fromY, x, y, z } = info;
  const dx = x - fromX,
    dy = y - fromY,
    d = Math.hypot(dx, dy);
  if (!serial || ![x, y, z, fromX, fromY].every(Number.isFinite) || d < 1 || d > 7) return null;
  return { serial, x, y, z, dx: dx / d, dy: dy / d, born };
}

// A stern splits the wake down either side of the hull. Speed is supplied
// by the cadence and spacing of real 0xF6 packets, never simulated movement.
export function wakePoint(seg, t, side) {
  const { x, y, dx, dy } = seg;
  const spread = side * (1.7 + t * 2.35),
    drag = 2.8 + t * 1.6;
  return { x: x - dx * drag - dy * spread, y: y - dy * drag + dx * spread };
}

export class Wake {
  constructor() {
    this.segments = [];
    this.shore = [];
    this.off = bus.on('boat:moving', (info) => {
      if (!this.water || !world.items.has(info.serial)) return;
      const segment = wakeSegment(info, performance.now());
      if (segment) this.segments.push(segment);
      if (this.segments.length > 24) this.segments.shift();
    });
  }
  clear() {
    this.water = false;
    this.segments.length = this.shore.length = 0;
    this.scan = null;
  }
  destroy() {
    this.off();
    this.clear();
  }
  coast(pass, cap, p) {
    this.scan = pass.nextScan;
    this.shore.length = 0;
    for (const t of pass.surfaces.values()) {
      if (!valid(t) || Math.max(Math.abs(t.x - p.x), Math.abs(t.y - p.y)) >= pass.tier.radius) continue;
      for (const [dx, dy] of directions) {
        const x = t.x + dx,
          y = t.y + dy;
        if (valid(pass.surfaces.get(key(x, y)))) continue;
        const land = assets.landAt(x, y);
        if (!land || land.id === 0 || Math.abs(land.z - t.z) > 8 || (land.id >= 0xa8 && land.id <= 0xab))
          continue;
        const meta = landEntry(assets.tiledata, land.id);
        if (!meta || meta.flags & FLAG_WET || /water|lava|marsh|void|swamp/i.test(meta.name)) continue;
        this.shore.push({ t, u: dx - dy, v: dx + dy, d: (t.x - p.x) ** 2 + (t.y - p.y) ** 2 });
      }
    }
    this.shore.sort((a, b) => a.d - b.d);
    if (this.shore.length > cap) this.shore.length = cap;
  }
  tick(pass, now, p, amount) {
    if (!pass.water || !amount) return this.clear();
    this.water = true;
    if (this.scan !== pass.nextScan) this.coast(pass, pass.tier.id === 'cinematic' ? 26 : 12, p);
    for (const { t, u, v } of this.shore) {
      if (!valid(t)) continue;
      const phase = t.x * 0.53 + t.y * 0.43 + now * 0.002;
      const a = 0.5 + 0.5 * Math.sin(phase),
        offset = 7.8 + 2 * a;
      const x = t.cx + u * offset,
        y = t.cy + v * offset;
      const g = pass.row(t);
      g.moveTo(x - v * 9, y + u * 9)
        .quadraticCurveTo(x - u * (5 - a * 2), y - v * (5 - a * 2), x + v * 9, y - u * 9)
        .stroke({ color: 0xc2e4df, width: 1.55, alpha: amount * (0.1 + 0.23 * a) });
      for (let i = 0; i < 3; i++) {
        const along = 7 * Math.cos(phase * 0.5 + 2 * i);
        g.circle(x - v * along - u * (1 + i), y + u * along - v * (1 + i), 0.64 + a * 0.45).fill({
          color: 0xe1ffff,
          alpha: amount * (0.22 + 0.15 * a),
        });
      }
    }
    const limit = pass.tier.id === 'cinematic' ? 16 : 7;
    while (this.segments.length && (now - this.segments[0].born > 2400 || this.segments.length > limit))
      this.segments.shift();
    for (const s of this.segments) {
      const boat = world.items.get(s.serial);
      if (!boat || (boat.map != null && boat.map !== world.mapId)) continue;
      const t = Math.max(0, (now - s.born) / 2400);
      for (const side of [-1, 1]) {
        const point = wakePoint(s, t, side);
        const tile = pass.surfaces.get(key(Math.round(point.x), Math.round(point.y)));
        if (!valid(tile) || Math.abs(tile.z - s.z) > 10) continue;
        const x = point.x - tile.x,
          y = point.y - tile.y;
        const cx = tile.cx + (x - y) * 22,
          cy = tile.cy + (x + y) * 22;
        const u = (s.dx - s.dy) * 0.7,
          v = (s.dx + s.dy) * 0.7;
        const r = 6 + 3 * t;
        const g = pass.row(tile),
          power = Math.min(1, amount) * (1 - t);
        g.moveTo(cx - u * r, cy - v * r)
          .quadraticCurveTo(cx - v * side * 6, cy + u * side * 6, cx + u * r, cy + v * r)
          .stroke({ width: 2.9, color: 0x9be2e9, alpha: 0.44 * power });
        for (let i = 0; i < 4; i++) {
          const a = Math.sin(i * 9 + s.x + t * 2) * 8,
            b = Math.cos(i * 13 + t * 3) * 6;
          g.circle(cx + u * a - v * b, cy + v * a + u * b, 1 + (i % 3) * 0.52).fill({
            color: 0xedfffd,
            alpha: 0.64 * power,
          });
        }
      }
    }
  }
}
