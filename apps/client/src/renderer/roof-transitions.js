import { projectedCoverage } from './occlusion-coverage.js';

// Fade only pieces projected across the player's silhouette. Keep floors,
// bridges and background walls intact. In cutaway mode an upper wall must
// belong to the same connected footprint as the ceiling over the player.
export function fieldOcclusion(t, px, py, pz, mode, footprint, base, foliage=false, roofAssist=true) {
  if (!mode) return base;
  if (mode === 'cutaway' && t.isWall && footprint && t.z >= pz + 15 &&
      t.x >= footprint.x0 && t.x <= footprint.x1 && t.y >= footprint.y0 && t.y <= footprint.y1) {
    return Math.min(base, .11);
  }
  const overhead = roofAssist && (t.isRoof || t.isCeilingSurface) && t.z >= pz + 15;
  const prop = !t.isSurface && !t.isRoof && !t.isWall && !t.isCeilingSurface &&
    !t.isOpenDoor && t.height >= 10;
  if (t.isOpenDoor || (!foliage && !t.isWall && !overhead && !prop)) return base;
  const dx = t.x - px, dy = t.y - py;
  // The roof eaves at Britain's bank are six tiles away in *both* axes.
  // Cull by projection, not a short radius around the player.
  if (dx + dy <= 0 || dx + dy > 22 || Math.abs(dx - dy) > 4) return base;
  const sp = t.sprite;
  const lateral = (dx - dy) * 22;
  const foot = (dx + dy) * 22 - (t.z - pz) * 4 + 22;
  // Feather the fringe across neighbouring tiles instead of carving a
  // rectangular opening. Keep the centre clear when multiple levels overlap.
  const rx = Math.max(0, Math.abs(lateral) - sp.width * .5 - 8);
  const ry = Math.max(0, -foot - 76, foot - sp.height - 4);
  if (rx >= 40 || ry >= 40) return base;
  const core = overhead ? .09 : foliage ? .24 : prop ? .33 : .28;
  let edge = Math.min(1, (rx * rx + ry * ry) / 1600);
  if (!overhead) {
    const coverage = projectedCoverage(sp, lateral, foot);
    if (coverage !== null) edge = Math.max(edge, 1 - Math.min(1, coverage * 2.5));
    else if (prop && !foliage && (rx > 0 || ry > 0)) return base;
  }
  return Math.min(base, core + (1 - core) * edge);
}

// Only changing pieces are revisited between the existing roof passes.
// A pooled sprite can be released and reissued during a fade.
export class RoofTransitions {
  constructor() { this.pending = new Map(); }

  set(entry, hidden, alpha, now, duration, floorCut=Infinity, soften=false) {
    const sp = entry.sprite;
    const lease = sp._uoPoolGeneration;
    const old = this.pending.get(sp);
    if (old && old.lease !== lease) this.pending.delete(sp);
    else if (old && old.hidden === hidden && duration > 0) {
      old.to = hidden ? 0 : alpha;
      return;
    }
    const current = sp.visible ? sp.alpha : 0;
    this.pending.delete(sp);
    const fadeAlpha = soften && !hidden && Math.abs(current - alpha) > .005;
    if (!duration || (!fadeAlpha && (!(entry.isRoof || entry.isCeilingSurface || entry.z>=floorCut) || (!old && sp.visible !== hidden)))) {
      sp.visible = !hidden;
      sp.alpha = alpha;
      return;
    }
    const to = hidden ? 0 : alpha;
    sp.visible = true;
    sp.alpha = current;
    this.pending.set(sp,{lease, hidden, from:current, to, start:now, duration});
  }

  tick(now, animate = true) {
    for (const [sp, f] of this.pending) {
      if (sp.destroyed || sp._uoPoolGeneration !== f.lease) {
        this.pending.delete(sp);
        continue;
      }
      const t = animate ? Math.max(0, Math.min(1, (now-f.start)/f.duration)) : 1;
      if (t >= 1) {
        sp.visible = !f.hidden;
        sp.alpha = f.hidden ? 1 : f.to;
        this.pending.delete(sp);
      } else {
        sp.alpha = f.from + (f.to - f.from) * t * t * (3 - 2*t);
      }
    }
  }
}
