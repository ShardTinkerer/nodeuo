import { Graphics } from 'pixi.js';
import { activeCombatCues } from '../world/combat-cues.js';
import { bus } from '../core/event-bus.js';

const TAU = Math.PI * 2;
const colours = { focus: 0xff9a38, target: 0x5cdfdb, cast: 0xbba0ff, swing: 0xf3cb84 };
const limit = 12;
export function directionTo(source, dest) {
  const dx = dest.x - source.x,
    dy = dest.y - source.y;
  return Math.atan2(dx + dy, dx - dy);
}

// Draw in the mobile's own depth band. Four inset arcs with an open centre
// keep the silhouette readable. Only a confirmed focus gets a direction.
export function paintSigil(g, kind, angle, fraction, still) {
  const color = colours[kind];
  const u = still ? 0.45 : fraction;
  const fade = still ? 0.9 : Math.min(1, (1 - u) * 4);
  const axis = angle + Math.PI * 0.25;
  const r = (kind === 'cast' ? 18 : 23) + (still ? 0 : 3 * Math.sin(u * Math.PI));
  for (let k = 0; k < 4; k++) {
    const mid = axis + k * TAU * 0.25;
    for (const [width, ink, a] of [
      [6, 0x231527, 0.65],
      [4, color, 0.45],
      [1.6, color, 1],
    ]) {
      for (let i = 0; i < 10; i++) {
        const t = mid + (i - 4.5) * 0.136;
        const x = Math.cos(t) * r,
          y = Math.sin(t) * r * 0.52;
        if (!i) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke({ color: ink, width, alpha: a * fade });
    }
    const t = mid - Math.PI * 0.25;
    g.circle(Math.cos(t) * r, Math.sin(t) * r * 0.52, 1.8).fill({ color: 0xfff1bc, alpha: fade });
  }
  if (kind === 'focus' || kind === 'target') {
    const c = Math.cos(angle),
      s = Math.sin(angle);
    const a = r + 4;
    g.poly(
      [
        c * a - s * 5,
        (s * a + c * 5) * 0.52,
        c * (r + 15),
        s * (r + 15) * 0.52,
        c * a + s * 5,
        (s * a - c * 5) * 0.52,
        c * r,
        s * r * 0.52,
      ],
      true,
    )
      .fill({ color, alpha: fade })
      .stroke({ color: 0xffe6af, alpha: fade, width: 1.2 });
  }
  if (!still)
    for (let i = 0; i < 9; i++) {
      const a = (TAU * i) / 9 + u * 0.85;
      const lift = (u * 1.6 + i * 0.38) % 1;
      g.circle(
        Math.cos(a) * r,
        Math.sin(a) * r * 0.5 - lift * (kind === 'cast' ? 40 : 17),
        1 + (i % 3) * 0.35,
      ).fill({ color, alpha: fade * Math.sin(lift * Math.PI) });
    }
}

export class CombatSigils {
  constructor(parent, mobiles, w, events = bus) {
    this.parent = parent;
    this.mobiles = mobiles;
    this.w = w;
    this.local = new Map();
    this.pool = [];
    const mark = (serial, kind, ms) => {
      if (!serial || !w.player || serial === w.player.serial || !w.mobiles.has(serial)) return;
      const now = Date.now();
      if (this.local.size >= limit) this.local.delete(this.local.keys().next().value);
      this.local.set(serial, {
        sourceSerial: serial,
        shape: kind,
        startsAt: now,
        expiresAt: now + ms,
        map: w.mapId,
      });
    };
    this.off = [
      events.on('combat:swing', (e) => {
        if (e.defender === w.player?.serial) mark(e.attacker, 'swing', 420);
      }),
      events.on('anim:custom', (e) => {
        const body = w.mobiles.get(e.serial)?.body;
        const creatureSpell = e.action === 12 && body > 0 && body < 200;
        if ((e.action === 16 || e.action === 17 || creatureSpell) && e.staticFrame == null)
          mark(e.serial, 'cast', 760);
      }),
      events.on('player:teleported', () => this.local.clear()),
      events.on('facet:changed', () => this.local.clear()),
    ];
    this.used = 0;
  }
  tick(still, enabled, now = Date.now()) {
    const w = this.w;
    if (!w.combatTelegraphs?.length && !this.local.size && !this.used) return;
    const rows = activeCombatCues(w, now);
    let used = 0;
    if (enabled && w.player)
      for (const r of rows) {
        if (used === limit) break;
        if (this.draw(used, r, still, now)) used++;
      }
    for (const [id, r] of this.local) {
      if (!w.player || r.expiresAt <= now || r.map !== w.mapId) {
        this.local.delete(id);
        continue;
      }
      if (!enabled || used === limit || rows.some((e) => e.sourceSerial === id)) continue;
      if (this.draw(used, r, still, now)) used++;
    }
    for (let i = used; i < this.used; i++) this.pool[i].visible = false;
    this.used = used;
  }
  draw(i, row, still, now) {
    const w = this.w,
      id = row.shape === 'target' ? row.targetSerial : row.sourceSerial;
    const actor = w.mobiles.get(id);
    const p = this.mobiles.sprites.get(id)?.container;
    if (
      !p?.visible ||
      p.destroyed ||
      p.parent !== this.parent ||
      !p.alpha ||
      !actor ||
      actor.hidden ||
      actor.flags & 0x80 ||
      actor.visible === false ||
      actor.isDead ||
      actor.dead ||
      actor.ghost ||
      actor.hp === 0 ||
      (actor.map ?? w.mapId) !== w.mapId
    )
      return false;
    const dest = w.mobiles.get(row.shape === 'target' ? row.sourceSerial : row.targetSerial) || w.player;
    const g = (this.pool[i] ??= this.parent.addChild(new Graphics()));
    g.eventMode = 'none';
    g.visible = true;
    g.position.set(p.x, p.y + 2);
    g.zIndex = p.zIndex - 0.06;
    const angle = directionTo(actor, dest);
    const t = (now - row.startsAt) / (row.expiresAt - row.startsAt);
    if (!still || g.cue !== row || g.angleTo !== angle || !g.still) {
      paintSigil(g.clear(), row.shape, angle, Math.min(1, Math.max(0, t)), still);
      g.still = still;
      g.angleTo = angle;
      g.cue = row;
    }
    return true;
  }
  destroy() {
    for (const off of this.off) off();
    for (const g of this.pool) g.destroy();
    this.local.clear();
    this.pool.length = 0;
  }
}
