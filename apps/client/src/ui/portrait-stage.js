import { profile } from '../managers/profile-manager.js';
import { world } from '../world/world.js';
import { portraitCamera } from '../renderer/portrait-camera.js';

// Stage art is part of the ordinary client. Never depend on a private set.
export function studioLocation({ player: p, mapId, lightLevel, playerIndoors, localWeather }) {
  if (playerIndoors) return 'gallery-at-dusk';
  const dark = lightLevel >= 12 || localWeather?.kind === 1;
  if (mapId === 0 || mapId === 1) {
    if (p?.x >= 5600 && p.x < 6100 && p.y >= 900 && p.y < 1500)
      return dark ? 'arcane-academy' : 'green-acres';
    if (
      (p?.x > 2720 && p.x < 3100 && p.y > 580 && p.y < 1040) ||
      (p?.x >= 1380 && p.x <= 1560 && p.y > 1710 && p.y <= 1850)
    )
      return dark ? 'vesper-night' : 'vesper-dawn';
  }
  return dark ? 'vesper-night' : 'valley-at-dawn';
}

export function zoomTarget(type, layer) {
  if (type === 'face') return { zoom: 3.62, focus: 0.916 };
  if (type === 'detail') {
    if ([6, 11, 16, 18].includes(layer)) return { zoom: 3.2, focus: 0.895 };
    if ([3, 4, 23, 24].includes(layer)) return { zoom: 2.08, focus: layer === 3 ? 0.17 : 0.315 };
    if ([1, 2, 7, 8, 12, 14].includes(layer)) return { zoom: 1.55, focus: 0.493 };
    return { zoom: 1.84, focus: 0.667 };
  }
  return { zoom: 1, focus: 0.5 };
}

function paintStage(ctx, art) {
  const { width: w, height: h } = ctx.canvas;
  const sky = ctx.createRadialGradient(w * 0.49, h * 0.24, 0, w * 0.5, h * 0.4, h * 0.74);
  sky.addColorStop(0, '#677f7d');
  sky.addColorStop(0.58, '#273b3a');
  sky.addColorStop(1, '#0e1719');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  if (art?.naturalWidth) {
    const ratio = Math.max(w / art.naturalWidth, h / art.naturalHeight) * 1.06;
    const cw = art.naturalWidth * ratio,
      ch = art.naturalHeight * ratio;
    ctx.save();
    ctx.globalAlpha = 0.54;
    ctx.filter = 'blur(' + Math.max(1, w / 195) + 'px) saturate(.73)';
    ctx.drawImage(art, (w - cw) / 2, (h - ch) / 2, cw, ch);
    ctx.restore();
  }
  const v = ctx.createRadialGradient(w * 0.42, h * 0.32, h * 0.08, w * 0.49, h * 0.48, h * 0.65);
  v.addColorStop(0, '#e1ba7521');
  v.addColorStop(0.43, '#09171d33');
  v.addColorStop(0.88, '#061315ac');
  v.addColorStop(1, '#080e10f2');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
  const ground = ctx.createLinearGradient(0, h * 0.68, 0, h);
  ground.addColorStop(0, '#040c0d00');
  ground.addColorStop(0.72, '#0d1618d0');
  ground.addColorStop(1, '#04090b');
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  // Gilded fillets and brass corner studs sit behind the subject.
  ctx.lineWidth = w / 450;
  for (const d of [0.014, 0.023]) {
    ctx.beginPath();
    ctx.moveTo(w * d, h * 0.98);
    ctx.lineTo(w * d, h * 0.29);
    ctx.bezierCurveTo(w * d, h * -0.072, w * (1 - d), h * -0.072, w * (1 - d), h * 0.29);
    ctx.lineTo(w * (1 - d), h * 0.98);
    ctx.strokeStyle = d < 0.02 ? '#ffe2a198' : '#b28b536b';
    ctx.stroke();
  }
  for (const i of [1, -1]) {
    ctx.save();
    if (i < 0) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }
    ctx.fillStyle = '#ffda91d9';
    ctx.translate(w * 0.019, h * 0.314);
    ctx.scale(w * 0.009, w * 0.018);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-0.72, -0.72, 1.44, 1.44);
    ctx.restore();
  }
  ctx.restore();
}

function plinth(ctx, mesh, options) {
  const { width: w, height: h } = ctx.canvas;
  const { centre, scale } = portraitCamera(mesh, w, h, options);
  const y = h / 2 + (centre - mesh.low) * scale;
  if (y > h * 1.08) return;
  ctx.save();
  ctx.translate(w / 2, y);
  ctx.scale(w * 0.43, h * 0.055);
  const halo = ctx.createRadialGradient(-0.26, -0.3, 0, 0, 0, 1.05);
  halo.addColorStop(0, '#676151');
  halo.addColorStop(0.75, '#292929');
  halo.addColorStop(1, '#101416');
  ctx.fillStyle = halo;
  for (const r of [1, 0.96, 0.78]) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    if (r === 1) ctx.fill();
    ctx.lineWidth = 0.004;
    ctx.strokeStyle = r > 0.8 ? '#d9b670bd' : '#d9b67061';
    ctx.stroke();
  }
  ctx.scale(0.8, 0.68);
  const shade = ctx.createRadialGradient(0, 0, 0.03, 0, 0, 0.91);
  shade.addColorStop(0, '#030201ed');
  shade.addColorStop(0.46, '#0505069f');
  shade.addColorStop(1, '#03020300');
  ctx.fillStyle = shade;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

// Rebase on the last rendered framing when the user changes slots mid-turn.
export function portraitFraming(stage, now, animate) {
  const target = zoomTarget(stage.focus, stage.layer);
  const old = stage.target;
  if (old?.zoom !== target.zoom || old.focus !== target.focus) {
    stage.target = target;
    stage.travel = stage.framing && { from: stage.framing, start: now };
  }
  if (!animate || !stage.travel || now - stage.travel.start >= 220) {
    stage.travel = null;
    return (stage.framing = target);
  }
  const { from, start } = stage.travel;
  const t = Math.max(0, (now - start) / 220);
  const k = t * t * (3 - 2 * t);
  return (stage.framing = {
    zoom: from.zoom + (target.zoom - from.zoom) * k,
    focus: from.focus + (target.focus - from.focus) * k,
  });
}

// Keep the scene plate, pose and rendered colour separate. A turn or an
// idle breath should never recompile clothing or reload the background.
export class PortraitStage {
  constructor(canvas, render, changed, visible = () => true) {
    this.canvas = canvas;
    this.render = render;
    this.changed = changed;
    this.visible = visible;
    this.context = canvas.getContext('2d');
    this.figure = document.createElement('canvas');
    this.back = document.createElement('canvas');
    for (const c of [this.back, this.figure]) {
      c.width = canvas.width;
      c.height = canvas.height;
    }
    this.figureCtx = this.figure.getContext('2d');
    this.backCtx = this.back.getContext('2d');
    this.illustrated = true;
    this.angle = -0.29;
    this.focus = 'full';
    this.reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    this.location();
  }
  location() {
    const place = this.illustrated ? studioLocation(world) : 'gallery-at-dusk';
    if (this.place === place) return;
    this.place = place;
    const art = new window.Image();
    this.art = art;
    paintStage(this.backCtx, null);
    art.onload = () => {
      if (this.disposed || this.art !== art) return;
      paintStage(this.backCtx, art);
      this.draw();
    };
    art.src = '/custom/ui/' + place + '.webp';
  }
  set(mesh) {
    this.location();
    if (this.mesh !== mesh) {
      this.mesh = mesh;
      this.expanded?.set(mesh);
      this.slow = 0;
    }
    this.draw();
  }
  turn(delta) {
    this.angle = (this.angle + delta) % (Math.PI * 2);
    this.draw();
  }
  draw() {
    this.location();
    if (this.frame || !this.mesh || this.disposed) return;
    clearTimeout(this.idle);
    this.frame = requestAnimationFrame((now) => {
      this.frame = 0;
      if (!this.mesh || this.disposed) return;
      if (this.expanded) return;
      const animate = !this.reduced?.matches && !profile.get('ui.reducedMotion');
      const moving = this.mesh.humanoid && animate;
      const options = {
        illustrated: this.illustrated,
        light: this.light,
        ...portraitFraming(this, now, animate && this.engine === 'webgl2'),
        time: moving ? now * 0.001 : 0,
      };
      const start = performance.now();
      this.engine = this.render(this.figureCtx, this.mesh, this.angle, options);
      const ctx = this.context;
      ctx.drawImage(this.back, 0, 0);
      plinth(ctx, this.mesh, options);
      ctx.drawImage(this.figure, 0, 0);
      this.changed?.();
      if (this.travel) this.draw();
      else if (this.engine === 'webgl2' && moving) {
        if (performance.now() - start > 25) this.slow++;
        this.sleep();
      }
    });
  }
  sleep() {
    if (this.disposed || this.slow >= 3) return;
    const paused = document.hidden || !this.visible();
    this.idle = setTimeout(
      () => {
        if (document.hidden || !this.visible()) this.sleep();
        else this.draw();
      },
      paused ? 900 : 83,
    );
  }
  dispose() {
    this.disposed = true;
    this.expanded?.close();
    this.art.onload = null;
    this.mesh = null;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.idle);
    this.figure.width = this.back.width = 1;
  }
}
