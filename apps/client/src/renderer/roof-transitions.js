// Only changing pieces are revisited between the existing roof passes.
// A pooled sprite can be released and reissued during a fade.
export class RoofTransitions {
  constructor() { this.pending = new Map(); }

  set(entry, hidden, alpha, now, duration, floorCut=Infinity) {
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
    if (!duration || !(entry.isRoof || entry.isCeilingSurface || entry.z>=floorCut) || (!old && sp.visible !== hidden)) {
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
