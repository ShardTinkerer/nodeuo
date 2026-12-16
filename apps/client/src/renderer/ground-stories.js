import { groundTrace } from '../world/ground-traces.js';
import { regionalScene } from '../world/regional-scene.js';
import { world } from '../world/world.js';
import { walkedSurface } from './field-tracks.js';
import { worldToScreenX, worldToScreenY, LAYER_STATIC, depthKey, TILE_HALF_H } from './iso.js';

export function groundStories(pass, p, tier, field) {
  if (!world.nodeUORegional) return;
  const { scars } = regionalScene(world);
  const limit = tier.id === 'cinematic' ? 8 : 4;
  let count = 0;
  for (const s of scars) {
    if (Math.max(Math.abs(s.x - p.x), Math.abs(s.y - p.y)) > tier.radius + 2) continue;
    if (count++ >= limit) break;
    // Resolve each distinct walked tile once per mark, including elevated decks.
    const cells = new Map();
    groundTrace(s, (dx, dy, w, h, angle, color) => {
      const x = s.x + dx,
        y = s.y + dy,
        tx = Math.round(x),
        ty = Math.round(y),
        k = (ty << 16) | (tx & 65535);
      if (!cells.has(k)) {
        const floor = !field?.covered(tx, ty, s.z) && walkedSurface(pass.tiles, tx, ty, s.z);
        const depth = floor?.depth ?? depthKey(tx, ty, s.z, LAYER_STATIC) + 1.4;
        cells.set(k, !floor || /water|lava|acid|void/i.test(floor.name) ? null : pass.row({ depth }));
      }
      const g = cells.get(k);
      if (!g) return;
      const cx = worldToScreenX(x, y),
        cy = worldToScreenY(x, y, s.z);
      const u = Math.cos(angle) * TILE_HALF_H,
        v = Math.sin(angle) * TILE_HALF_H;
      const a = (u - v) * w,
        b = (u + v) * w;
      g.moveTo(cx - a, cy - b)
        .lineTo(cx + a, cy + b)
        .stroke({ color, width: Math.max(0.5, h * 40), cap: 'round', alpha: 0.72 * s.intensity });
      if (s.kind === 'bloom') g.circle(cx, cy, 1.3).fill({ color: 0xffe6da, alpha: s.intensity * 0.9 });
    });
  }
}
