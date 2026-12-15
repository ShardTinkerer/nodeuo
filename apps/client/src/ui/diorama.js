import { world } from '../world/world.js';
import { assets } from '../assets/asset-manager.js';
import { bus } from '../core/event-bus.js';
import { buildDiorama, sampleNeighbourhood } from '../renderer/diorama-model.js';
import { mountMesh } from '../renderer/diorama-gl.js';
import './styles/diorama.css';

let current;
export function openDiorama(scene) {
  current?.();
  if (!world.player) return;
  const root = document.createElement('section');
  root.className = 'uo-diorama';
  root.tabIndex = -1;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', '3D scene preview');
  root.innerHTML = `<canvas aria-label="Drag to orbit. Scroll to zoom."></canvas>
 <header><div><small>NODEUO  /  FIELD STUDIES</small><h2>World in miniature</h2><span></span></div>
 <button data-close aria-label="Close preview">×</button></header>
 <aside><svg viewBox="-35 -35 70 70" width="70" height="70" aria-hidden="true">
 <circle r="26" fill="none" stroke="#bea774"/><path d="M0 -21 L5 4 L0 0 L-5 4 Z" fill="#ffd987"/>
 <path d="M0 19 L-4 0 L0 3 L4 0 Z" fill="#8eb8b6"/><text x="0" y="-26" fill="#fff3cd" text-anchor="middle" font-size="10">N</text></svg></aside>
 <footer><output>Preparing terrain…</output>
 <div><button data-night>Night</button><button data-minus aria-label="Zoom out">−</button>
 <button data-plus aria-label="Zoom in">+</button><button data-reset>Reset view</button>
 <button data-refresh>Refresh snapshot</button></div>
 <span>Drag to orbit · Scroll to zoom · Esc to leave · Game stays live</span></footer>`;
  document.body.appendChild(root);
  const $ = (q) => root.querySelector(q),
    canvas = $('canvas'),
    out = $('output');
  let gpu,
    yaw = 0.71,
    pitch = 0.67,
    zoom = 1,
    dark = false,
    frame = 0,
    grab,
    closed = false;
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  function render() {
    frame = 0;
    if (!gpu || closed) return;
    gpu.render(yaw, pitch, zoom, dark);
    root.classList.toggle('night', dark);
    $('svg').style.transform = 'rotate(' + -yaw + 'rad)';
    $('[data-night]').textContent = dark ? 'Daylight' : 'Night';
  }
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(render);
  };
  function close() {
    if (closed) return;
    closed = true;
    current = null;
    off();
    window.removeEventListener('keydown', keys, true);
    window.removeEventListener('resize', schedule);
    cancelAnimationFrame(frame);
    gpu?.release();
    root.remove();
  }
  function keys(e) {
    e.stopImmediatePropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      return close();
    }
    if (e.key === 'Tab') {
      const buttons = [...root.querySelectorAll('button')];
      const i = buttons.indexOf(document.activeElement);
      buttons[(i + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus();
      e.preventDefault();
      return;
    }
    if (e.key === 'ArrowLeft') yaw -= 0.15;
    if (e.key === 'ArrowRight') yaw += 0.15;
    if (e.key === 'ArrowUp') pitch += 0.1;
    if (e.key === 'ArrowDown') pitch -= 0.1;
    pitch = clamp(pitch, 0.22, 1.5);
    if (e.key.startsWith('Arrow')) {
      e.preventDefault();
      schedule();
    }
  }
  const off = bus.on('net:session-reset', close);
  current = close;
  window.addEventListener('keydown', keys, true);
  window.addEventListener('resize', schedule);
  root.focus({ preventScroll: true });
  for (const type of [
    'pointerdown',
    'pointerup',
    'pointermove',
    'click',
    'dblclick',
    'contextmenu',
    'wheel',
  ]) {
    root.addEventListener(type, (e) => e.stopPropagation());
  }
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    grab = { id: e.pointerId, x: e.clientX, y: e.clientY, yaw, pitch };
  };
  canvas.onpointermove = (e) => {
    if (!grab || e.pointerId !== grab.id) return;
    yaw = grab.yaw - (e.clientX - grab.x) * 0.009;
    pitch = clamp(grab.pitch + (e.clientY - grab.y) * 0.005, 0.22, 1.5);
    schedule();
  };
  canvas.onlostpointercapture = () => {
    grab = null;
  };
  const scale = (v) => {
    zoom = clamp(zoom * v, 0.65, 3);
    schedule();
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    scale(Math.exp(-clamp(e.deltaY, -150, 150) * 0.002));
  };
  $('[data-plus]').onclick = () => scale(1.2);
  $('[data-minus]').onclick = () => scale(1 / 1.2);
  $('[data-night]').onclick = () => {
    dark = !dark;
    schedule();
  };
  $('[data-reset]').onclick = () => {
    yaw = 0.71;
    pitch = 0.67;
    zoom = 1;
    schedule();
  };
  $('[data-refresh]').onclick = () => openDiorama(scene);
  $('[data-close]').onclick = close;
  canvas.addEventListener('webglcontextlost', () => {
    if (!closed) out.textContent = 'Graphics context lost. Refresh the snapshot.';
  });
  try {
    const time = performance.now();
    const model = sampleNeighbourhood(scene, world, assets);
    const mesh = buildDiorama(model);
    const ms = Math.round(performance.now() - time);
    dark = model.night;
    gpu = mountMesh(canvas, mesh.data);
    $('header span').textContent =
      'Facet ' + model.map + '   /   ' + model.ox + ', ' + model.oz + '   ·   Local snapshot';
    render();
    out.textContent = [
      mesh.count.toLocaleString('en-US') + ' triangles',
      model.houses.length + ' structures',
      model.people.length === 1 ? '1 figure' : model.people.length + ' figures',
      mesh.lights + ' lights',
      ms + ' ms mesh',
      mesh.missing ? mesh.missing + ' terrain samples pending' : '',
      mesh.limited ? 'Scene budget reached' : '',
    ]
      .filter(Boolean)
      .join('   ·   ');
    root.dataset.ready = 'true';
  } catch (error) {
    out.textContent = error.message;
    root.dataset.ready = 'false';
  }
}
