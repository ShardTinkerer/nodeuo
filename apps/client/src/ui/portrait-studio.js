import { PortraitStage } from './portrait-stage.js';
import { EQUIPMENT_RACKS } from './controls/paperdoll-symbols.js';
import './styles/portrait-studio.css';

const presets = {
  window: { side: -0.66, warmth: 0, exposure: 1 },
  hearth: { side: 0.84, warmth: 0.96, exposure: 1.03 },
  moon: { side: -1.12, warmth: -0.97, exposure: 0.88 },
};
const steps = ['full', 'detail', 'face'];
const slots = [...EQUIPMENT_RACKS.flat(), [11, 'Hair'], [16, 'Beard']];

// The larger plate borrows the exact preview mesh and WebGL renderer.
// No inventory operations, camera changes in the world or extra GL context.
export function openPortraitStudio(source, name, equipment) {
  if (source.disposed || !source.mesh || source.expanded) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'uo-portrait-studio';
  dialog.setAttribute('aria-label', 'Portrait studio');
  dialog.innerHTML = `
    <figure><canvas tabindex="0" aria-label="Drag to turn. Scroll to zoom."></canvas></figure>
    <section>
      <header><span>Portrait studio</span><button data-close title="Close (Esc)" aria-label="Close">×</button></header>
      <h2></h2>
      <fieldset><legend>Framing</legend>
        <div><button data-view="full">Figure</button><button data-view="detail">Gear</button><button data-view="face">Face</button></div>
        <select aria-label="Focus on equipment"></select>
      </fieldset>
      <fieldset><legend>Light</legend>
        <div><button data-key="window">Window</button><button data-key="hearth">Hearth</button><button data-key="moon">Moon</button></div>
        <label>Direction<input type="range" min="-140" max="140" data-side></label>
        <label>Exposure<input type="range" min="65" max="135" data-exposure></label>
      </fieldset>
      <fieldset><legend>Finish</legend>
        <div><button data-art="1">Painted</button><button data-art="0">Natural</button></div>
      </fieldset>
      <footer><button data-left aria-label="Turn left">↶</button><button data-centre>Face front</button><button data-right aria-label="Turn right">↷</button></footer>
      <small>Drag to turn · Scroll to zoom · Esc to return</small>
    </section>`;
  const $ = (s) => dialog.querySelector(s);
  document.body.append(dialog);
  const canvas = $('canvas');
  canvas.height = Math.min(
    1344,
    Math.max(720, Math.round(window.innerHeight * Math.min(2, window.devicePixelRatio || 1.4))),
  );
  canvas.width = Math.round(canvas.height * 0.775);
  const stage = new PortraitStage(
    canvas,
    source.render,
    () => {
      canvas.dataset.renderer = stage.engine;
    },
    () => dialog.open,
  );
  source.expanded = stage;
  stage.focus = source.focus;
  stage.angle = source.angle;
  stage.illustrated = source.illustrated;
  stage.light = { ...(source.light ?? presets.window) };
  $('h2').textContent = name || 'Adventurer';
  const select = $('select');
  for (const [layer, label] of slots) {
    if (equipment?.has(layer)) select.add(new window.Option(label, String(layer)));
  }
  select.hidden = !select.length;
  if (source.layer && equipment?.has(source.layer)) select.value = String(source.layer);
  stage.layer = Number(select.value) || source.layer || 13;
  function show() {
    for (const b of dialog.querySelectorAll('button[data-view],button[data-art],button[data-key]')) {
      const { view, art, key } = b.dataset;
      const active = view
        ? stage.focus === view
        : key
          ? stage.light.warmth === presets[key].warmth
          : Number(art) === Number(stage.illustrated);
      b.setAttribute('aria-pressed', String(active));
    }
    $('[data-side]').value = String(Math.round(stage.light.side * 100));
    $('[data-exposure]').value = String(Math.round(stage.light.exposure * 100));
    stage.draw();
  }
  function focus(view) {
    stage.focus = view;
    show();
  }
  function zoom(step) {
    focus(steps[Math.min(2, Math.max(0, steps.indexOf(stage.focus) + step))]);
  }
  select.onchange = () => {
    stage.layer = Number(select.value);
    focus('detail');
  };
  for (const property of ['side', 'exposure']) {
    $('[data-' + property + ']').oninput = (e) => {
      stage.light[property] = e.target.valueAsNumber / 100;
      stage.draw();
    };
  }
  dialog.onclick = (e) => {
    const { view, key, art } = e.target.dataset;
    if (view) return focus(view);
    if (key) stage.light = { ...presets[key] };
    else if (art) stage.illustrated = art === '1';
    else return;
    show();
  };
  const turn = (step) => stage.turn((step * Math.PI) / 12);
  $('[data-left]').onclick = () => turn(-1);
  $('[data-right]').onclick = () => turn(1);
  $('[data-centre]').onclick = () => stage.turn(-stage.angle);
  dialog.onkeydown = (e) => {
    e.stopPropagation();
    if (e.target !== canvas || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') turn(e.key === 'ArrowLeft' ? -1 : 1);
    else if (['+', '=', '-'].includes(e.key)) zoom(e.key === '-' ? -1 : 1);
    else return;
    e.preventDefault();
  };
  dialog.onkeyup = (e) => e.stopPropagation();
  canvas.onwheel = (e) => {
    if (e.ctrlKey) return;
    e.preventDefault();
    zoom(-Math.sign(e.deltaY));
  };
  let last;
  canvas.onpointerdown = (e) => {
    if (e.button || !e.isPrimary) return;
    canvas.setPointerCapture(e.pointerId);
    last = e.clientX;
  };
  canvas.onpointermove = (e) => {
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    stage.turn(((e.clientX - last) * Math.PI * 2) / canvas.clientWidth);
    last = e.clientX;
  };
  function close() {
    if (stage.disposed) return;
    source.expanded = null;
    stage.dispose();
    dialog.close();
    dialog.remove();
    if (!source.disposed) {
      source.angle = stage.angle;
      source.light = stage.light;
      source.draw();
    }
  }
  stage.close = dialog.onclose = $('[data-close]').onclick = close;
  dialog.showModal();
  stage.set(source.mesh);
  show();
  canvas.focus();
}
