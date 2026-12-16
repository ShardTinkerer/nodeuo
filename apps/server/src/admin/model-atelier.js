import { createPreview } from './model-preview.js';
import { bendClip, paintFaces, dragSocket, projectPoint } from './model-brush.js';
import { socketPoint } from '../../../client/src/renderer/diorama-rig.js';
import { jointLinks } from '../../../client/src/renderer/diorama-rig-motion.js';
import { STRIDE } from '../../../client/src/renderer/diorama-geometry.js';
import { normalizeRigMesh } from '../../../client/src/shared/model-rig.js';

export function openAtelier(record, apply) {
  const dialog = document.createElement('dialog');
  dialog.className = 'atelier';
  dialog.innerHTML = `<div class="atelier-bar"><strong>Surface & motion</strong><span>3D STUDIO</span>
      <button data-undo>Undo</button><button data-close>Cancel</button><button data-save>Use draft</button></div>
    <div class="atelier-layout">
    <div class="atelier-views">
      <div><canvas></canvas><b>Original</b></div>
      <div><canvas></canvas><canvas data-overlay></canvas><b>Draft</b></div>
    </div>
    <aside><small>01 &nbsp; LIGHT & MATERIAL</small>
      <select aria-label="Studio lighting" data-light><option value="0">Daylight</option><option value="1">Moonlight</option><option value="rain">Rain</option><option value="combat">Combat</option></select>
      ${['roughness', 'metallic', 'emissive'].map((name, i) => `<label>${name}<input data-${name} type="range" min="0" max="1" step=".01" value="${record[name] ?? [0.66, 0, 0][i]}"></label>`).join('')}
      <label>Test hue<input data-color type="color" value="#27999b"></label>
      <label>Apply hue<input type="checkbox" data-show checked></label>
      <small>02 &nbsp; EDIT ON DRAFT</small>
      <select data-mode aria-label="Tool"><option value="orbit">Orbit camera</option><option value="1">Brush · take hue</option><option value="2">Brush · protect</option><option value="0">Brush · restore</option><option value="pose">Pose joint</option><option value="socket">Move attachment</option></select>
      <div data-paint hidden><label>Brush size<input data-radius type="range" min="1" max="42" value="14"></label></div>
      <div data-bones hidden><select data-joint aria-label="Joint"></select>
      <div data-tools><select aria-label="Joint axis" data-axis><option value="2">Roll · Z</option><option value="0">Pitch · X</option><option value="1">Yaw · Y</option></select>
      <label>Falloff frames<input data-width type="range" min="0" max="8" value="2"></label>
      <button data-turn="-6">−6°</button><button data-turn="6">+6°</button></div>
      <select aria-label="Attachment" data-placement><option value="right">Right hand</option><option value="left">Left hand</option><option value="head">Head</option></select></div>
      <p data-hint></p><output data-cost></output>
    </aside></div>
    <div class="atelier-bar"><button data-play>Play</button><select data-clip aria-label="Animation"></select><input type="range" data-seek min="0" max="1" step=".001" value="0" aria-label="Animation phase"><span data-time></span></div>
    <output role="status" data-info></output>`;
  document.body.append(dialog);
  dialog.showModal();
  const el = (k) => dialog.querySelector('[data-' + k + ']');
  const [left, right, over] = dialog.querySelectorAll('canvas');
  const ctx = over.getContext('2d');
  const warn = (message) => (el('info').textContent = message);
  let draft = record,
    reference,
    preview,
    result,
    cam,
    points = [],
    triangles = [],
    drag,
    playing = false,
    stamp,
    frame,
    rev = 0;
  let yaw = -0.48,
    pitch = -0.235,
    scale = 1;
  const stack = [];
  const selected = () => +el('joint').value;
  const tool = () => el('mode').value;
  const socket = () => ({ joint: selected(), x: 0, y: 0, z: 0, ...draft.sockets?.[el('placement').value] });
  const clip = () => +el('clip').value;
  const current = () => draft.mesh.rig.clips[clip()];
  const pose = () => ({
    editing: true,
    previewClip: clip(),
    previewU: +el('seek').value,
    hue: el('show').checked ? 1 : 0,
    color: parseInt(el('color').value.slice(1), 16),
  });
  function paintOverlay() {
    if (!result?.inspect || !dialog.open) return;
    cam = preview.camera();
    if (!cam?.width) return;
    over.width = cam.width;
    over.height = cam.height;
    const { prepared, data } = result.inspect;
    const project = (p) =>
      projectPoint(
        cam,
        p.map((v) => v * result.fit),
      );
    if (['pose', 'socket'].includes(tool())) {
      const joints = prepared.mesh.rig;
      points = joints.bones.map((_, joint) => project(socketPoint(prepared, { joint, x: 0, y: 0, z: 0 })));
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#9cfdeaaf';
      jointLinks(joints).forEach((parent, i) => {
        if (parent < 0 || !points[parent]) return;
        ctx.beginPath();
        ctx.moveTo(...points[parent].slice(0, 2));
        ctx.lineTo(...points[i].slice(0, 2));
        ctx.stroke();
      });
      points.forEach(([x, y], i) => {
        ctx.fillStyle = i === selected() ? '#ffd180' : '#83ead8';
        ctx.beginPath();
        ctx.arc(x, y, i === selected() ? 6 : 3, 0, 2 * Math.PI);
        ctx.fill();
      });
      if (tool() === 'socket') {
        const [x, y] = project(socketPoint(prepared, socket()));
        ctx.strokeStyle = '#ffd385';
        ctx.strokeRect(x - 7, y - 7, 14, 14);
      }
    } else if (tool() !== 'orbit') {
      triangles = [];
      for (let i = 0; i < data.length; i += STRIDE * 3)
        triangles.push(
          [0, 1, 2].map((j) => projectPoint(cam, data.subarray(i + j * STRIDE, i + j * STRIDE + 3))),
        );
    }
  }
  async function render() {
    const token = ++rev;
    const state = pose();
    const [_, next] = await Promise.all([
      reference.show(record, false, 'idle', false, null, state),
      preview.show(draft, false, 'idle', false, null, state),
    ]);
    if (!next || token !== rev || !dialog.open) return;
    result = next;
    el('time').textContent = (state.previewU * current().seconds).toFixed(2) + ' s';
    el('cost').textContent =
      next.count +
      ' tris · ' +
      next.cost +
      ' KiB · ' +
      (next.accelerated ? 'GPU' : 'CPU') +
      (next.cost > 950 || next.count > 3000 ? ' · Consider a lighter crowd mesh' : '');
    el('undo').disabled = !stack.length;
    requestAnimationFrame(paintOverlay);
  }
  function checkpoint() {
    if (stack.at(-1) !== draft) stack.push(draft);
    if (stack.length > 24) stack.shift();
  }
  function changeRig(next) {
    const mesh = { ...draft.mesh, rig: next };
    draft = { ...draft, mesh };
    delete draft.asset;
    delete draft.faceCount;
    delete draft.nativeSkin;
  }
  function pause() {
    playing = false;
    cancelAnimationFrame(frame);
    el('play').textContent = 'Play';
  }
  function tick(now) {
    if (!playing) return;
    if (now - stamp >= 33) {
      el('seek').value = (+el('seek').value + (now - stamp) / (1000 * current().seconds)) % 1;
      stamp = now;
      void render();
    }
    frame = requestAnimationFrame(tick);
  }
  function bend(n) {
    pause();
    try {
      const changed = bendClip(
        draft.mesh.rig,
        clip(),
        +el('seek').value,
        selected(),
        +el('axis').value,
        n,
        +el('width').value,
      );
      checkpoint();
      changeRig(changed);
      void render();
    } catch (error) {
      warn(error.message);
    }
  }
  function orient() {
    for (const v of [reference, preview]) v.orient(yaw, pitch, scale);
    requestAnimationFrame(paintOverlay);
  }
  function toolChanged() {
    const m = tool(),
      pose = m === 'pose',
      attach = m === 'socket';
    el('bones').hidden = !pose && !attach;
    el('tools').hidden = !pose;
    el('placement').hidden = !attach;
    el('paint').hidden = !['0', '1', '2'].includes(m);
    el('hint').textContent = pose
      ? 'Click a joint and drag horizontally. Falloff blends adjacent frames.'
      : attach
        ? 'Choose a socket, then drag the gold square. Click another joint to rebind.'
        : m === 'orbit'
          ? 'Drag the draft to orbit both views. Wheel to zoom.'
          : 'Paint visible faces on the draft. Shift-drag to rotate.';
    if (attach) el('joint').value = socket().joint;
    paintOverlay();
  }
  function bindSocket(s) {
    checkpoint();
    draft = { ...draft, sockets: { ...draft.sockets, [el('placement').value]: s } };
    void render();
  }
  function brush(x, y) {
    for (const id of paintFaces(triangles, x, y, +el('radius').value)) drag.touched.add(id);
    ctx.strokeStyle = tool() === '1' ? '#65ffe3' : '#ffd491';
    ctx.beginPath();
    ctx.arc(x, y, +el('radius').value, 0, Math.PI * 2);
    ctx.stroke();
  }
  over.onpointerdown = (e) => {
    if (!cam) return;
    pause();
    over.setPointerCapture(e.pointerId);
    const mode = e.shiftKey ? 'orbit' : tool();
    drag = { x: e.offsetX, y: e.offsetY, mode, yaw, pitch, touched: new Set() };
    if (mode === 'orbit') return;
    if (mode === 'pose' || mode === 'socket') {
      const nearest = points
        .map(([x, y], i) => ({ i, d: Math.hypot(x - drag.x, y - drag.y) }))
        .sort((a, b) => a.d - b.d)[0];
      if (nearest?.d < 12) el('joint').value = nearest.i;
      paintOverlay();
    } else brush(drag.x, drag.y);
  };
  over.onpointermove = (e) => {
    if (!drag) return;
    if (drag.mode === 'orbit') {
      yaw = drag.yaw + (e.offsetX - drag.x) * 0.009;
      pitch = Math.max(-1.43, Math.min(0.5, drag.pitch + (e.offsetY - drag.y) * 0.007));
      orient();
    } else if (!['pose', 'socket'].includes(drag.mode)) brush(e.offsetX, e.offsetY);
    else {
      paintOverlay();
      ctx.strokeStyle = '#ffd289';
      ctx.beginPath();
      ctx.moveTo(drag.x, drag.y);
      ctx.lineTo(e.offsetX, e.offsetY);
      ctx.stroke();
    }
  };
  over.onpointerup = (e) => {
    if (!drag) return;
    const { mode, x, y, touched } = drag;
    drag = null;
    const dx = e.offsetX - x,
      dy = e.offsetY - y;
    if (mode === 'pose' && Math.abs(dx) > 2) bend(Math.max(-90, Math.min(90, dx * 0.32)));
    if (mode === 'socket') {
      const old = socket(),
        s = old.joint === selected() ? old : { joint: selected(), x: 0, y: 0, z: 0 };
      bindSocket(
        dragSocket(s, result.inspect.prepared.palette, result.fit, cam, points[selected()][2], dx, dy),
      );
    }
    if (touched.size) {
      const rig = draft.mesh.rig,
        mask = rig.dyeMask?.slice() ?? new Array(draft.mesh.faces.length / 4).fill(0);
      for (const i of touched) if (i < mask.length) mask[i] = +mode;
      checkpoint();
      changeRig({ ...rig, dyeMask: mask });
      warn(touched.size + ' faces in stroke · ' + mask.filter(Boolean).length + ' manually assigned');
      void render();
    }
  };
  over.onpointercancel = () => {
    drag = null;
    paintOverlay();
  };
  over.onwheel = (e) => {
    e.preventDefault();
    scale = Math.max(0.4, Math.min(2.4, scale * Math.exp(-e.deltaY * 0.001)));
    orient();
  };
  el('mode').onchange = el('placement').onchange = toolChanged;
  el('joint').onchange = () => {
    if (tool() === 'socket') bindSocket({ joint: selected(), x: 0, y: 0, z: 0 });
    paintOverlay();
  };
  el('clip').onchange = () => {
    el('seek').value = 0;
    void render();
  };
  el('seek').oninput = () => {
    pause();
    void render();
  };
  el('play').onclick = () => {
    if (playing) return pause();
    playing = true;
    stamp = performance.now();
    el('play').textContent = 'Pause';
    frame = requestAnimationFrame(tick);
  };
  el('color').oninput = el('show').onchange = () => void render();
  for (const name of ['roughness', 'metallic', 'emissive']) {
    const slider = el(name);
    slider.onpointerdown = checkpoint;
    slider.onkeydown = checkpoint;
    slider.oninput = () => {
      draft = { ...draft, [name]: +slider.value };
      void render();
    };
  }
  el('light').onchange = () => {
    for (const v of [reference, preview]) v.light(el('light').value);
  };
  for (const button of dialog.querySelectorAll('[data-turn]'))
    button.onclick = () => bend(+button.dataset.turn);
  el('undo').onclick = () => {
    if (!stack.length) return;
    draft = stack.pop();
    for (const name of ['roughness', 'metallic', 'emissive'])
      el(name).value = draft[name] ?? el(name).defaultValue;
    void render();
  };
  el('save').onclick = () => {
    try {
      if (record.mesh !== draft.mesh) draft.mesh = normalizeRigMesh(draft.mesh);
      apply(draft);
      dialog.close();
    } catch (error) {
      warn(error.message);
    }
  };
  el('close').onclick = () => dialog.close();
  const resize = new ResizeObserver(() => requestAnimationFrame(paintOverlay));
  dialog.onclose = () => {
    pause();
    resize.disconnect();
    reference?.destroy();
    preview?.destroy();
    dialog.remove();
  };
  try {
    reference = createPreview(left, warn);
    preview = createPreview(right, warn);
    resize.observe(right);
    el('light').onchange();
    record.mesh.rig.clips.forEach((c, i) => el('clip').add(new window.Option(c.name, i)));
    record.mesh.rig.bones.forEach((b, i) => el('joint').add(new window.Option(b, i)));
    toolChanged();
    void render();
    warn(
      record.variant === 'hue'
        ? 'This hue-specific override keeps its source colours.'
        : 'Test hue and lighting stay local. Use draft returns to the publication review.',
    );
  } catch (error) {
    warn(error.message);
  }
}
