import { mountMesh } from '../renderer/diorama-gl.js';
import { actorStream } from '../renderer/diorama-mesh.js';
import { bindEquipment } from '../renderer/diorama-hand-model.js';
import { createGeometry } from '../renderer/diorama-geometry.js';
import { drawGesture, drawHeld } from '../renderer/diorama-gesture.js';
import { drawHorseView } from '../renderer/diorama-figures.js';
import './styles/diorama-playback.css';

const mix = (a, b, t) => a + (b - a) * t;
const angle = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
export function framePair(frames, at) {
  let low = 0,
    high = frames.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) * 0.5);
    if (frames[mid].at <= at) low = mid;
    else high = mid - 1;
  }
  const a = frames[low],
    b = frames[low + 1] ?? a;
  const t = b.at === a.at ? 0 : Math.min(1, Math.max(0, (at - a.at) / (b.at - a.at)));
  return { a, b, t };
}

export function openPlayback({ frames, assets, pack, root, done }) {
  const modal = document.createElement('dialog');
  modal.className = 'nodeuo-reel';
  modal.innerHTML = `<header><strong>Director</strong><span>LOCAL REPLAY &nbsp; / &nbsp; WORLD STILL LIVE</span>
      <button data-export>Export WebM</button><button data-close>Return to game</button></header>
    <canvas tabindex="0" aria-label="Replay camera"></canvas>
    <div><button data-play>Play</button><input data-scrub type="range" min="0" step=".001" value="0" aria-label="Seek"><output data-clock></output></div>
    <div><select aria-label="View" data-view><option value="follow">Follow</option><option value="original">Recorded lens</option><option value="free">Free camera</option><option value="path">Keyframes</option></select>
    <select aria-label="Actor" data-actor></select><select aria-label="Speed" data-speed><option value=".25">¼×</option><option value=".5">½×</option><option value="1" selected>1×</option><option value="2">2×</option></select>
    <button data-mark>Set keyframe</button><button data-clear>Clear path</button><small data-help>Drag to orbit · Wheel to zoom · Fly with WASD and Q/E</small></div>`;
  document.body.append(modal);
  modal.showModal();
  const el = (k) => modal.querySelector('[data-' + k + ']'),
    canvas = modal.querySelector('canvas'),
    seek = el('scrub');
  const start = frames[0].at,
    length = (frames.at(-1).at - start) / 1000;
  seek.max = length;
  const stream = actorStream(),
    keys = new Set(),
    actors = new Set(),
    path = [];
  const hands = createGeometry(2600),
    mount = createGeometry(5000);
  for (const frame of frames) for (const m of frame.people) actors.add(m.serial);
  for (const id of actors)
    el('actor').add(
      new window.Option(id === frames[0].people[0]?.serial ? 'Player' : 'Actor ' + actorsLabel(id), id),
    );
  function actorsLabel(id) {
    return Number(id).toString(16).toUpperCase();
  }
  let dirty = true,
    gpu,
    scene,
    doors,
    frame,
    last = performance.now(),
    playing = false,
    drag;
  let yaw = frames[0].yaw,
    pitch = -0.29,
    zoom = 4,
    free,
    previous,
    recorder,
    capture,
    at = 0;
  try {
    gpu = mountMesh(
      canvas,
      () => {
        dirty = true;
      },
      assets.texmapAtlas,
      pack,
    );
    gpu.setQuality('high');
  } catch (e) {
    modal.remove();
    throw e;
  }
  const observer = new ResizeObserver(() => {
    gpu.resize();
    dirty = true;
  });
  observer.observe(canvas);
  function toggle(value) {
    playing = value;
    el('play').textContent = value ? 'Pause' : 'Play';
    dirty = true;
  }
  function stopVideo() {
    if (recorder && recorder.state !== 'inactive') recorder.stop();
  }
  function place(eye, model) {
    return { x: eye.x + model.ox, y: eye.y + model.height / 7, z: eye.z + model.oz };
  }
  function local(world, model) {
    return { x: world.x - model.ox, y: world.y - model.height / 7, z: world.z - model.oz };
  }
  function render(dt) {
    const { a, b, t } = framePair(frames, start + at * 1000);
    const { model, mesh } = a.scene;
    if (scene !== a.scene) {
      scene = a.scene;
      gpu.setScene(model, mesh);
      doors = undefined;
    }
    if (doors !== a.doors) {
      doors = a.doors;
      gpu.setDoors(doors ?? { data: new Float32Array(0) });
    }
    const next = new Map(b.people.map((m) => [m.serial, m]));
    const move = (point, target) => {
      if (!target || !point) return point;
      const goal = local(place(target, b.scene.model), model);
      if (Math.hypot(goal.x - point.x, goal.y - point.y, goal.z - point.z) > 3) return point;
      return { x: mix(point.x, goal.x, t), y: mix(point.y, goal.y, t), z: mix(point.z, goal.z, t) };
    };
    const people = a.people.map((m) => {
      const actor = { ...m, ...move(m, next.get(m.serial)) };
      if (model.overrides?.equipment || model.overrides?.outfit) bindEquipment(actor, model.overrides);
      return actor;
    });
    const target = people.find((m) => m.serial === +el('actor').value) ?? people[0];
    const mode = el('view').value;
    let cam = { first: true, yaw, pitch, zoom: 1 };
    if (mode === 'original') {
      cam = {
        first: a.first,
        eye: move(a.eye, b.eye),
        zoom: a.zoom,
        yaw: angle(a.yaw, b.yaw, t),
        pitch: mix(a.pitch, b.pitch, t),
      };
    } else if (mode === 'path' && path.length) {
      const segment = framePair(path, at);
      const l = segment.a,
        r = segment.b,
        f = segment.t ** 2 * (3 - 2 * segment.t);
      cam.eye = local({ x: mix(l.x, r.x, f), y: mix(l.y, r.y, f), z: mix(l.z, r.z, f) }, model);
      cam.yaw = angle(l.yaw, r.yaw, f);
      cam.pitch = mix(l.pitch, r.pitch, f);
    } else if (mode === 'free' && free) {
      const stride = dt * (keys.has('ShiftLeft') ? 8 : 3);
      const axis = (a, b) => (Number(keys.has(a)) - Number(keys.has(b))) * stride;
      const side = axis('KeyD', 'KeyA'),
        forward = axis('KeyW', 'KeyS');
      free.x += side * Math.cos(yaw) + forward * Math.sin(yaw);
      free.z += side * Math.sin(yaw) - forward * Math.cos(yaw);
      free.y += axis('KeyE', 'KeyQ');
      cam.eye = local(free, model);
    } else {
      const subject = target ?? { x: 0, y: 0, z: 0 };
      cam.eye = {
        x: subject.x - zoom * Math.sin(yaw) * Math.cos(pitch),
        y: subject.y + 1.02 - zoom * Math.sin(pitch),
        z: subject.z + zoom * Math.cos(yaw) * Math.cos(pitch),
      };
    }
    const personal = mode === 'original' && a.first && a.hidePlayer;
    const visible = personal ? people.slice(1) : people;
    const hero = people[0];
    if (personal && hero && !a.dead) {
      hands.reset();
      cam.gesture = a.motion ? drawGesture(hands, hero, a.motion) : drawHeld(hands, hero);
      if (a.mounted) {
        mount.reset();
        const saddle = hero.gear?.[25];
        drawHorseView(mount, hero.stride ? a.at : 0, saddle?.color, saddle, hero, !!a.motion);
        cam.horse = mount.finish();
      }
    }
    previous = cam.eye ? { ...place(cam.eye, model), yaw: cam.yaw, pitch: cam.pitch } : null;
    gpu.setActors(stream(visible, false, model.overrides, true), visible);
    gpu.render({
      ...a,
      ...cam,
      cutawayY: a.cutawayY ?? undefined,
      time: start + at * 1000,
      playerFigure: people[0],
      travellers: people.slice(1),
    });
    el('clock').value = at.toFixed(2) + ' / ' + length.toFixed(2) + ' s';
    dirty = false;
  }
  function tick(now) {
    const dt = Math.max(0, Math.min(0.2, (now - last) / 1000));
    last = now;
    if (playing) {
      at = Math.min(length, at + dt * Number(el('speed').value));
      seek.value = at;
    }
    try {
      if (dirty || playing || keys.size) render(dt);
      if (at >= length && playing) {
        toggle(false);
        stopVideo();
      }
      frame = requestAnimationFrame(tick);
    } catch (error) {
      toggle(false);
      stopVideo();
      el('help').textContent = error.message;
    }
  }
  el('play').onclick = () => {
    if (at >= length) at = 0;
    toggle(!playing);
  };
  seek.oninput = () => {
    at = +seek.value;
    toggle(false);
  };
  el('actor').onchange = () => {
    dirty = true;
  };
  el('view').onchange = () => {
    if (previous) {
      free = { ...previous };
      yaw = previous.yaw;
      pitch = previous.pitch;
    }
    dirty = true;
    canvas.focus();
  };
  function pathLabel() {
    el('clear').textContent = 'Clear path (' + path.length + ')';
    dirty = true;
  }
  el('mark').onclick = () => {
    if (!previous) return;
    const slot = path.findIndex((k) => Math.abs(k.at - at) < 0.02);
    if (slot >= 0) path.splice(slot, 1);
    if (path.length < 64) path.push({ ...previous, at });
    path.sort((a, b) => a.at - b.at);
    pathLabel();
  };
  el('clear').onclick = () => {
    path.length = 0;
    pathLabel();
  };
  canvas.onpointerdown = (e) => {
    canvas.focus();
    canvas.setPointerCapture(e.pointerId);
    drag = [e.clientX, e.clientY, yaw, pitch];
  };
  canvas.onpointermove = (e) => {
    if (!drag) return;
    yaw = drag[2] + (e.clientX - drag[0]) * 0.008;
    pitch = Math.max(-1.38, Math.min(1.38, drag[3] - (e.clientY - drag[1]) * 0.007));
    dirty = true;
  };
  canvas.onlostpointercapture = () => {
    drag = null;
  };
  canvas.onwheel = (e) => {
    e.preventDefault();
    zoom = Math.max(1.25, Math.min(15, zoom * Math.exp(e.deltaY * 0.001)));
    dirty = true;
  };
  modal.onkeydown = (e) => {
    e.stopPropagation();
    if (e.target === canvas) {
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) el('play').click();
      }
      if (/^(Key[WASDQE]|ShiftLeft)$/.test(e.code)) {
        keys.add(e.code);
        e.preventDefault();
      }
    }
  };
  modal.onkeyup = (e) => {
    keys.delete(e.code);
    e.stopPropagation();
  };
  canvas.onblur = () => keys.clear();
  el('export').disabled = !canvas.captureStream || !window.MediaRecorder?.isTypeSupported('video/webm');
  el('export').onclick = () => {
    if (recorder) {
      stopVideo();
      return;
    }
    try {
      const chunks = [];
      at = 0;
      render(0);
      capture = canvas.captureStream(30);
      recorder = new window.MediaRecorder(capture, { mimeType: 'video/webm', videoBitsPerSecond: 6500000 });
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      recorder.onstop = () => {
        capture.getTracks().forEach((t) => t.stop());
        recorder = capture = null;
        if (!modal.open) return;
        el('export').textContent = 'Export WebM';
        if (!chunks.length) {
          el('help').textContent = 'No video frames recorded.';
          return;
        }
        const a = document.createElement('a');
        a.download = 'nodeuo-replay.webm';
        a.href = URL.createObjectURL(new Blob(chunks, { type: 'video/webm' }));
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      };
      recorder.start();
      toggle(true);
      el('export').textContent = 'Finish export';
    } catch (error) {
      capture?.getTracks().forEach((t) => t.stop());
      recorder = capture = null;
      el('help').textContent = error.message;
    }
  };
  el('close').onclick = () => modal.close();
  modal.onclose = () => {
    stopVideo();
    capture?.getTracks().forEach((t) => t.stop());
    cancelAnimationFrame(frame);
    observer.disconnect();
    gpu.release();
    modal.remove();
    if (root.isConnected) done();
  };
  canvas.focus();
  frame = requestAnimationFrame(tick);
  return modal;
}
