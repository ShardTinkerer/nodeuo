// The short death notification and the persistent ghost view have
// independent lifetimes. Keep the HUD and menus in colour throughout.
import { world } from '../world/world.js';
import { Graphics, ColorMatrixFilter } from 'pixi.js';
import { bus } from '../core/event-bus.js';
import { profile } from '../managers/profile-manager.js';

// Audit #35 F5 — CUO `Constants.cs:86 DEATH_SCREEN_TIMER = 1500`. Was
// 4000 (2.67× canonical). Banner lingered way past CUO's intent.
const SHOW_MS = 1500;

export class DeathScreen {
  constructor({ stage, layers = [] }) {
    this.layers = layers;
    this.stage = stage;
    this._active = false;
    this._endsAt = 0;
    this._dimmer = new Graphics();
    this._banner = new Graphics();
    this._dimmer.eventMode = 'none';
    this._banner.eventMode = 'none';
    stage.addChild(this._dimmer);
    stage.addChild(this._banner);
    this._dimmer.visible = false;
    this._banner.visible = false;
    this._filter = new ColorMatrixFilter();
    this._filter.desaturate();
    this._tickSub = null;
    this._unsubs = [
      bus.on('player:ghost', ({ dead }) => dead ? this.show() : this.hide()),
      bus.on('net:session-reset', () => this.hide()),
      bus.on('profile:changed', ({ path }) => {
        if (path === 'graphics.blackWhiteOnDeath') this._syncFilter();
      }),
    ];
    // A login as a ghost often completes before GameScene.load().
    if (world.playerGhost || world.player?.isDead) this.show(false);
  }

  _syncFilter() {
    const enabled = this._active && profile.get('graphics.blackWhiteOnDeath') !== false;
    for (const layer of this.layers) {
      if (!layer || layer.destroyed) continue;
      const filters = layer.filters ?? [];
      if (enabled === filters.includes(this._filter)) continue;
      layer.filters = enabled ? [...filters, this._filter] : filters.filter(f => f !== this._filter);
    }
  }

  show(banner = true) {
    if (this._active) return;
    this._active = true;
    this._syncFilter();
    if (!banner || profile.get('graphics.enableDeathScreen') === false) return;
    this._endsAt = performance.now() + SHOW_MS;
    this._tickSub = bus.on('frame:tick', (now) => this._tick(now));
    this._draw();
  }

  _dismissBanner() {
    this._dimmer.visible = false;
    this._banner.visible = false;
    if (this._dom) this._dom.style.display = 'none';
    this._tickSub?.();
    this._tickSub = null;
  }

  hide() {
    this._active = false;
    this._dismissBanner();
    this._syncFilter();
  }

  _draw() {
    const w = window.innerWidth, h = window.innerHeight;
    this._dimmer.clear();
    this._dimmer.rect(0, 0, w, h).fill({ color: 0x000000, alpha: 0.55 });
    this._dimmer.visible = true;
    this._banner.clear();
    const bw = 380, bh = 72;
    const bx = (w - bw) >> 1, by = (h - bh) >> 1;
    this._banner.rect(bx, by, bw, bh)
      .fill({ color: 0x1a0c08, alpha: 0.9 })
      .stroke({ width: 2, color: 0xa83030, alpha: 0.9 });
    this._banner.visible = true;
    // Pixi Graphics has no text; draw "YOU ARE DEAD" as a DOM overlay.
    if (!this._dom) {
      const el = document.createElement('div');
      el.textContent = 'YOU ARE DEAD';
      el.style.cssText = `
        position:fixed; left:50%; top:50%;
        transform:translate(-50%,-50%);
        font: bold 28px 'Times New Roman', serif;
        color:#ffd2b0; letter-spacing:6px;
        pointer-events:none; z-index:9999;
        text-shadow: 0 0 16px #4a0a08;
      `;
      document.body.appendChild(el);
      this._dom = el;
    }
    this._dom.style.display = '';
  }

  _tick(now) {
    if (!this._active) return;
    if (now >= this._endsAt) this._dismissBanner();
  }

  destroy() {
    this.hide();
    for (const u of this._unsubs) u();
    this._unsubs.length = 0;
    this._filter.destroy();
    if (this._dom) { this._dom.remove(); this._dom = null; }
    try { this._dimmer.destroy(); } catch { /* noop */ }
    try { this._banner.destroy(); } catch { /* noop */ }
  }
}
