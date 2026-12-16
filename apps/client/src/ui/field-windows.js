import { profile } from '../managers/profile-manager.js';
import { panelStyle } from './field-panel.js';

// All coordinates here are logical UI pixels, including native container
// contentScale. Do not mix camera coordinates and the UI's scaled units.
const fixed = new Set(['topbar', 'actionbar', 'chat', 'infobar', 'counterbar', 'buffs', 'command-panel']);
const gap = 6;
const clamp = (v, n) => Math.max(0, Math.min(v, Math.max(0, n)));
const kind = (g) => String(g._toggleKey || g.type || '').split(':')[0];
const rect = (g) => ({
  x: g.x || 0,
  y: g.y || 0,
  w: Math.ceil(g.width * (g.contentScale || 1)),
  h: Math.ceil(g.height * (g.contentScale || 1)),
});
const visible = (g) => g?.node?.visible && g.width > 0 && g.height > 0;
const overlap = (a, b) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const layouts = new Set(['explore', 'combat', 'workshop']);

export function windowRegion(g, mode) {
  const name = kind(g);
  if (name === 'minimap' || name === 'worldmap') return mode === 'explore' ? 'ne' : 'se';
  if (name === 'journal') return 'sw';
  if (name === 'container' || name === 'trade' || name === 'shop') return mode === 'workshop' ? 'nw' : 'se';
  if (name === 'paperdoll' || name === 'status' || name === 'health-bar')
    return mode === 'workshop' ? 'ne' : 'nw';
  if (name === 'spellbook' || name === 'skills') return mode === 'combat' ? 'ne' : 'sw';
  return mode === 'combat' ? 'se' : 'ne';
}

// Consider corners and the nearest free edges of existing windows. The
// solver is deliberately bounded, deterministic and only runs on layout
// changes. Preserve readable title bars even if the screen is overfull.
export function windowPlace(box, region, screen, obstacles) {
  const { w, h } = box,
    maxX = screen.w - w,
    maxY = screen.h - h;
  const left = gap,
    right = maxX - gap,
    top = gap,
    bottom = maxY - gap;
  const goalX = region.endsWith('e') ? right : left;
  const goalY = region.startsWith('s') ? bottom : top;
  let best,
    cost = Infinity;
  const trial = (u, v) => {
    const x = clamp(Math.round(u), maxX),
      y = clamp(Math.round(v), maxY);
    const r = { x, y, w, h };
    const title = { x, y, w, h: Math.min(24, h) };
    let score = Math.abs(x - goalX) + Math.abs(y - goalY);
    for (const o of obstacles) {
      score += overlap(r, o) * 8 + overlap(title, o) * 14;
      if (score >= cost) return;
    }
    if (screen.view) score += overlap(r, screen.view) * 0.004;
    if (screen.actor) score += overlap(r, screen.actor) * 2.5;
    if (score < cost) {
      best = r;
      cost = score;
    }
  };
  trial(goalX, goalY);
  for (const x of [left, right]) for (const y of [top, bottom]) trial(x, y);
  for (const o of obstacles.slice(-24)) {
    for (const y of [o.y - gap - h, o.y + o.h + gap]) {
      trial(left, y);
      trial(right, y);
      trial(o.x, y);
      trial(o.x + o.w - w, y);
    }
    for (const x of [o.x - gap - w, o.x + o.w + gap]) {
      trial(x, top);
      trial(x, bottom);
      trial(x, o.y);
      trial(x, o.y + o.h - h);
    }
  }
  return best;
}

export function canArrange(g, ui, anchors = globalThis.__anchorManager) {
  if (
    !visible(g) ||
    !g.canMove ||
    g.isServerLayout ||
    g.isModal ||
    g.pinned ||
    g.locked ||
    fixed.has(kind(g))
  )
    return false;
  if (ui?._isGumpLocked?.(g) || ui?._dragging?.gump === g || ui?._modalGump === g) return false;
  if (anchors?._parent?.has(g) || anchors?._children?.get(g)?.size) return false;
  return !!g.positionKey && g.positionKey !== 'generic' && typeof g.setPosition === 'function';
}

export function relativePoint(g, screen) {
  const { x, y, w, h } = rect(g);
  return {
    key: g.positionKey,
    x: clamp(x / Math.max(1, screen.w - w), 1),
    y: clamp(y / Math.max(1, screen.h - h), 1),
  };
}

export function restoredPoint(g, screen, point) {
  const { w, h } = rect(g);
  if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return null;
  return {
    x: Math.round(clamp(point.x, 1) * Math.max(0, screen.w - w)),
    y: Math.round(clamp(point.y, 1) * Math.max(0, screen.h - h)),
  };
}

export class FieldWindows {
  constructor(field) {
    this.field = field;
    this.ui = field.scene._ui;
    this.placed = new WeakSet();
    this.pending = new Set();
    this.previous = new Map();
    const scene = field.scene;
    scene._sub('gump:opened', ({ gump }) => {
      if (!this.ui?.gumps.includes(gump)) return;
      this.themeOne(gump);
      if (this.automatic) this.pending.add(gump);
    });
    scene._sub('gump:disposed', ({ gump }) => {
      this.pending.delete(gump);
      this.previous.delete(gump);
    });
    scene._sub('gump:dropped', ({ gump }) => {
      if (!gump || !this.ui.gumps.includes(gump)) return;
      this.pending.delete(gump);
      this.placed.add(gump);
      if (this.automatic && !gump.isServerLayout && gump.positionKey)
        profile.saveGumpState(gump.positionKey, { fieldPlaced: this.mode });
    });
    scene._sub('profile:changed', ({ path }) => {
      if (path === 'ui.scale') this.queue();
    });
    for (const key of ['ui:viewport-resized', 'camera:resized', 'camera:moved'])
      scene._sub(key, () => this.queue());
  }
  get automatic() {
    return layouts.has(this.mode);
  }
  get sets() {
    const saved = profile.get('video.fieldDesks');
    return Array.isArray(saved)
      ? saved.filter((s) => typeof s?.name === 'string' && Array.isArray(s.points)).slice(0, 6)
      : [];
  }
  screen() {
    const s = this.ui.scale || 1,
      c = this.field.camera;
    const view = { x: c.viewX / s, y: c.viewY / s, w: c.viewW / s, h: c.viewH / s };
    const actor = { x: view.x + view.w / 2 - 73, y: view.y + view.h / 2 - 88, w: 146, h: 143 };
    return { w: Math.floor(innerWidth / s), h: Math.floor(innerHeight / s), view, actor };
  }
  themeOne(g) {
    if (!this.theme || !g?.children) return;
    for (const c of g.children) if (c.setFieldPanel) c.setFieldPanel(panelStyle(g, c, this.theme));
  }
  sync() {
    const old = this.mode;
    this.mode = profile.get('video.fieldWindows');
    if (old !== this.mode) {
      if (this.automatic) {
        if (old) this.arrange(true);
        else this.queue();
      } else this.pending.clear();
    }
    const theme = profile.get('video.fieldTheme') || 'classic';
    if (this.theme !== theme) {
      this.theme = theme;
      for (const g of this.ui.gumps) this.themeOne(g);
    }
  }
  queue() {
    if (!this.automatic) return;
    for (const g of this.ui.gumps) if (!this.placed.has(g)) this.pending.add(g);
  }
  tick(suspended) {
    if (!this.pending.size || suspended || this.ui._dragging || this.ui._pressed) return;
    this.arrange(false);
  }
  snapshot(gumps) {
    this.previous.clear();
    for (const g of gumps) this.previous.set(g, { x: g.x, y: g.y });
  }
  arrange(all) {
    const screen = this.screen();
    const candidates = all ? this.ui.gumps : [...this.pending];
    const move = candidates
      .filter(
        (g) =>
          canArrange(g, this.ui) &&
          (all ||
            (!this.placed.has(g) && profile.loadGumpState?.(g.positionKey)?.fieldPlaced !== this.mode)),
      )
      .slice(0, 32);
    this.pending.clear();
    if (all) this.snapshot(move);
    // Keep fixed HUD controls, pinned windows and existing windows in place.
    const occupied = this.ui.gumps
      .filter((g) => visible(g) && !move.includes(g))
      .slice(-48)
      .map(rect);
    // Reserve the zoom controls, which are outside the Pixi gump manager.
    const { view } = screen;
    occupied.push({
      x: view.x + view.w - 59 / this.ui.scale,
      y: view.y,
      w: 59 / this.ui.scale,
      h: 41 / this.ui.scale,
    });
    // Chat and the journal are DOM overlays, not Pixi gumps. Sample their
    // rectangles once per arrangement and never while the pointer is held.
    for (const n of document.querySelectorAll('.uo-game-panel, .uo-field-strip, #uo-cmd-panel')) {
      const box = n.getBoundingClientRect();
      if (!box.width || !box.height || window.getComputedStyle(n).visibility === 'hidden') continue;
      const s = this.ui.scale;
      occupied.push({
        x: Math.floor(box.left / s),
        y: Math.floor(box.top / s),
        w: Math.ceil(box.width / s),
        h: Math.ceil(box.height / s),
      });
    }
    const mode = this.automatic ? this.mode : 'explore';
    move.sort((a, b) => b.width * b.height - a.width * a.height);
    for (const g of move) {
      const box = windowPlace(rect(g), windowRegion(g, mode), screen, occupied);
      g.setPosition(box.x, box.y);
      occupied.push(box);
    }
    return move.length;
  }
  undo() {
    if (!this.previous.size) return 0;
    this.free();
    let n = 0;
    for (const [g, r] of this.previous) {
      if (!canArrange(g, this.ui)) continue;
      g.setPosition(r.x, r.y);
      n++;
    }
    this.previous.clear();
    return n;
  }
  free() {
    if (this.automatic) profile.set('video.fieldWindows', 'manual');
    this.pending.clear();
  }
  save(name) {
    name = name.trim().slice(0, 26);
    if (!name) return 'Enter a name for this layout.';
    const saved = this.sets;
    if (saved.some((r) => r.name.toLowerCase() === name.toLowerCase())) return 'Choose a different name.';
    if (saved.length >= 6) return 'Forget a saved layout to make room.';
    const screen = this.screen();
    const points = this.ui.gumps
      .filter((g) => canArrange(g, this.ui))
      .slice(0, 32)
      .map((g) => relativePoint(g, screen));
    if (!points.length) return 'Open a movable window first.';
    profile.set('video.fieldDesks', [...saved, { name, points }]);
    return 'Saved ' + name + '.';
  }
  restore(set) {
    const screen = this.screen(),
      points = set.points.slice(0, 32);
    const moves = [];
    for (const g of this.ui.gumps) {
      if (!canArrange(g, this.ui)) continue;
      const i = points.findIndex((p) => p?.key === g.positionKey);
      if (i < 0) continue;
      const pos = restoredPoint(g, screen, points.splice(i, 1)[0]);
      if (pos) moves.push({ g, pos });
    }
    if (!moves.length) return 0;
    this.free();
    this.snapshot(moves.map((m) => m.g));
    for (const { g, pos } of moves) g.setPosition(pos.x, pos.y);
    return moves.length;
  }
  forget(set) {
    profile.set(
      'video.fieldDesks',
      this.sets.filter((s) => s.name !== set.name),
    );
  }
}
