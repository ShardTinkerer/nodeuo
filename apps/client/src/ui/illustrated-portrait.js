// Loaded only after a player chooses 3D. Share one override catalogue between
// the two sides of a conversation and repaint only when the actor changes.
import { portraitFigure, portraitMesh, paintPortrait } from './gumps/paperdoll-portrait.js';
import { bindEquipment } from '../renderer/diorama-hand-model.js';
import { loadDioramaOverrides } from '../renderer/diorama-overrides.js';
import { isHumanoidBody, isDeadBody } from '../shared/bodies.js';
import { profile } from '../managers/profile-manager.js';
import { clientPerformanceGovernor } from '../shared/runtime-governor.js';
import { zoomTarget } from './portrait-stage.js';
import { portraitCamera } from '../renderer/portrait-camera.js';
import { STRIDE } from '../renderer/diorama-geometry.js';

// Dialogue poses can extend an arm towards the centre of the frame. Fit
// the actual projected silhouette at this fixed angle once per outfit.
export function conversationCrop(mesh, angle, width, height) {
  const crop = { zoom: 1.53, focus: 0.705 };
  const { scale, pan } = portraitCamera(mesh, width, height, crop, angle);
  const ca = Math.cos(angle),
    sa = Math.sin(angle);
  let reach = 0;
  for (let i = 0; i < mesh.data.length; i += STRIDE) {
    const x = mesh.data[i] * ca + mesh.data[i + 2] * sa;
    reach = Math.max(reach, Math.abs(x), Math.abs(x - pan));
  }
  crop.zoom = Math.max(1, crop.zoom * Math.min(1, (width * 0.473) / (reach * scale)));
  return crop;
}

export function illustratedSession() {
  const views = new Map();
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const models = loadDioramaOverrides(() => {
    for (const view of views.values()) {
      // A broken override must not blank a working stock preview.
      try {
        view.rebuild();
      } catch {
        /* keep the previous drawing */
      }
    }
  });
  function render(slot, appearance, options = {}) {
    const { angle = -0.29, dialogue = false, close = false } = options;
    const { body, equipment = [] } = appearance;
    const creature = !isHumanoidBody(body) && !isDeadBody(body);
    const mobile = {
      ...appearance,
      serial: appearance.serial ?? appearance.visualSeed ?? 4,
      equipment: new Map(equipment.map((item) => [item.layer, item])),
    };
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.width = dialogue ? (creature ? 856 : 864) : 480;
    canvas.height = dialogue ? (creature ? 770 : 1272) : 632;
    canvas.dataset.modelPortrait = '';
    if (creature && dialogue) {
      canvas.classList.add('uo-vn-portrait--creature');
      canvas.style.setProperty('--uo-vn-creature-height', '52vh');
    }
    let mesh,
      framing,
      frame,
      idle,
      slow = 0;
    // Animate the speaker only. A single resident mesh avoids uploading
    // the two people's vertices again on each idle frame.
    const moving = () =>
      mesh.humanoid &&
      (!dialogue || mobile.npc) &&
      !reduced?.matches &&
      !profile.get('ui.reducedMotion') &&
      clientPerformanceGovernor.level !== 'critical';
    const wake = () => {
      if (!canvas.isConnected || !moving()) return;
      if (document.hidden) idle = setTimeout(wake, 900);
      else view.update(view.angle, view.close);
    };
    const view = {
      canvas,
      angle,
      close,
      creature,
      rebuild() {
        const actor = portraitFigure(mobile);
        bindEquipment(actor, models.value);
        mesh = portraitMesh(actor);
        if (dialogue && !creature)
          framing = conversationCrop(mesh, this.angle, canvas.width, canvas.height);
        this.draw();
      },
      draw() {
        clearTimeout(idle);
        const crop = framing ?? zoomTarget(this.close && !creature ? 'face' : 'body');
        const start = performance.now();
        const animate = moving() && slow < 3;
        const mode = paintPortrait(ctx, mesh, this.angle, {
          illustrated: true,
          ...crop,
          time: animate ? start * 0.001 : 0,
        });
        if (animate && mode === 'webgl2') {
          if (performance.now() - start > 24) slow++;
          if (slow < 3) idle = setTimeout(wake, 90);
        }
      },
      update(angle, close) {
        this.angle = angle;
        this.close = close;
        if (frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          this.draw();
        });
      },
      stop() {
        if (frame) cancelAnimationFrame(frame);
        clearTimeout(idle);
      },
    };
    view.rebuild();
    views.get(slot)?.stop();
    views.set(slot, view);
    return view;
  }
  return {
    render,
    dispose() {
      models.destroy();
      for (const view of views.values()) view.stop();
      views.clear();
    },
  };
}
