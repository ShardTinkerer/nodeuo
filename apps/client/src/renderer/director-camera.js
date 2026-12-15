import { bus } from '../core/event-bus.js';
import { camera } from './camera.js';
import { profile } from '../managers/profile-manager.js';
import { world } from '../world/world.js';
import { worldToScreenX, worldToScreenY } from './iso.js';

const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
const still = () => reduced?.matches || profile.get('ui.reducedMotion') === true;
const clamp = (x, bound) => Math.min(bound, Math.max(-bound, x));

// Pan in screen space, keeping the player in the loaded area. A transition
// always lands on a supported zoom step. Snap intermediate samples to whole
// pixels per half tile so neighbouring diamonds share edges.
export function shotCurve(from, to, elapsed) {
  const t = Math.max(0, Math.min(1, elapsed / 3400));
  const ease = t * t * (3 - 2 * t);
  const arc = Math.sin(Math.PI * t) ** 2;
  return {
    zoom: t === 1 ? to : Math.round((from + (to - from) * ease) * 22) / 22,
    x: (to > from ? -1 : 1) * 90 * arc,
    y: -34 * arc,
    done: t === 1,
  };
}

export function subjectOffset(player, subject, lens) {
  if (!subject || subject === player) return [0, 0];
  const dx = subject.x - player.x,
    dy = subject.y - player.y;
  const x = worldToScreenX(dx, dy) + (subject.offsetX || 0) - (player.offsetX || 0);
  const y = worldToScreenY(dx, dy, subject.z - player.z) + (subject.offsetY || 0) - (player.offsetY || 0);
  return [clamp(x, (0.38 * lens.viewW) / lens.zoom), clamp(y, (0.38 * lens.viewH) / lens.zoom)];
}

export class DirectorCamera {
  constructor(scene) {
    this.scene = scene;
    this.generation = 0;
    this.subs = [
      bus.on('cinema:open', (opts) => void this.open(opts)),
      bus.on('net:session-reset', () => this.close()),
      bus.on('profile:bound', () => this.close()),
      bus.on('player:map', () => this.home()),
    ];
  }
  async open(opts) {
    if (this.panel) {
      this.panel.show(opts);
      return;
    }
    const id = ++this.generation;
    try {
      const { DirectorPanel } = await import('../ui/director-panel.js');
      if (id !== this.generation || !world.player) return;
      this.scene._voyage.closePanel?.();
      this.original = camera.zoom;
      this.home();
      this.panel = new DirectorPanel(this);
      this.panel.show(opts);
    } catch {
      this.close();
      this.scene._appendJournal?.('Director camera could not load. Please try again.');
    }
  }
  home() {
    this.serial = this.dx = this.dy = this.last = 0;
    this.shot = null;
    this.position = null;
    if (this.original) camera.setZoom(this.original);
  }
  frame(zoom) {
    if (still()) camera.setZoom(zoom);
    else this.shot = { start: performance.now(), from: camera.zoom, to: zoom };
  }
  subject(serial, p) {
    if (!serial) return null;
    const mob = world.mobiles.get(serial);
    if (
      !mob ||
      mob === p ||
      mob.hidden ||
      (mob.map != null && mob.map !== world.mapId) ||
      Math.max(Math.abs(mob.x - p.x), Math.abs(mob.y - p.y)) > 18
    )
      return null;
    return this.scene._mobiles?.sprites.get(serial)?.container?.visible ? mob : null;
  }
  tick(p, now) {
    if (!this.panel || !p) return;
    const dt = Math.max(0, Math.min(100, now - this.last));
    this.last = now;
    if (this.position && (Math.abs(this.position.x - p.x) > 5 || Math.abs(this.position.y - p.y) > 5))
      this.home();
    this.position = { x: p.x, y: p.y };
    const target = this.subject(this.serial, p);
    if (!target) this.serial = 0;
    const [x, y] = subjectOffset(p, target, camera);
    const smooth = still() ? 1 : 1 - Math.exp(-dt / 145);
    this.dx += (x - this.dx) * smooth;
    this.dy += (y - this.dy) * smooth;
    camera.offsetX += this.dx;
    camera.offsetY += this.dy;
    if (this.shot) {
      const curve = shotCurve(this.shot.from, this.shot.to, still() ? 3400 : now - this.shot.start);
      camera.zoom = curve.zoom;
      camera.offsetX += curve.x / camera.zoom;
      camera.offsetY += curve.y / camera.zoom;
      if (curve.done) this.shot = null;
    }
    this.panel.tick(now, p);
  }
  close() {
    this.generation++;
    this.home();
    this.original = null;
    this.panel?.destroy();
    this.panel = null;
  }
  destroy() {
    this.close();
    for (const off of this.subs) off();
  }
}
