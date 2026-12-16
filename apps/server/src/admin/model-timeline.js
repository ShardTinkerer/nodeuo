import { RIG_ACTIONS, RIG_LICENCES, rigCost } from '../../../client/src/shared/model-rig.js';
import { defaultMotion } from '../../../client/src/renderer/diorama-rig.js';
import { attachMotionGraph } from './model-motion-graph.js';

const $ = (id) => document.getElementById(id);
const option = (text, value) => new window.Option(text, String(value));
const attributes = {
  speed: ['Speed', 0.25, 2, 1],
  blend: ['Blend · s', 0, 0.5, 0.13],
  roughness: ['Roughness', 0, 1, 0.66],
  metallic: ['Metallic', 0, 1, 0],
  emissive: ['Emission', 0, 1, 0],
};
function slider(host, key, name, min, max, edit) {
  const label = document.createElement('label');
  label.className = 'rig-slider';
  const output = document.createElement('output');
  const input = document.createElement('input');
  Object.assign(input, { id: key, type: 'range', min, max, step: 0.01 });
  input.oninput = () => edit(Number(input.value));
  label.append(name, input, output);
  $(host).append(label);
  return (value) => {
    input.value = value;
    output.value = Number(value).toFixed(2);
  };
}
// Decode each selected 2D action once. Repeating the timeline must never
// issue new HTTP requests for every displayed frame.
function compare() {
  let source,
    frames = [],
    ticket = 0,
    progress = 0;
  function display() {
    const img = frames[Math.min(frames.length - 1, Math.floor(frames.length * progress))];
    if (img && img !== $('sprite')) {
      img.id = 'sprite';
      img.alt = '2D animation';
      $('sprite').replaceWith(img);
    }
  }
  async function load(id, action) {
    const key = id + '/' + action;
    if (source === key) return;
    const token = ++ticket;
    frames = [];
    source = key;
    $('sprite').hidden = true;
    $('sprite-label').textContent = 'Loading 2D…';
    try {
      const data = await fetch('/api/animations/body/' + id).then((res) => res.json());
      if (ticket !== token) return;
      const chosen =
        data.actions.find((row) => row.action === data.resolvedActions?.[action]) ?? data.actions[0];
      const dir = chosen.directions[0];
      if (!dir?.frames) throw Error();
      const urls = Array.from(
        { length: Math.min(dir.frames, 20) },
        (_, i) => `/api/animations/frame/${id}/${chosen.action}/${dir.direction}/${i}`,
      );
      for (const url of urls) {
        const image = new Image();
        image.src = url;
        await image.decode();
        if (ticket !== token) return;
        frames.push(image);
        if (frames.length === 1) $('sprite-label').textContent = '2D · Action ' + chosen.action;
        display();
      }
    } catch {
      if (ticket === token && !frames.length) $('sprite-label').textContent = '2D unavailable';
    }
  }
  return (visible, id, action, u) => {
    $('compare').hidden = !visible;
    if (!visible) {
      if (source) {
        source = null;
        frames = [];
        ticket++;
      }
      return;
    }
    progress = u;
    if (source !== id + '/' + action) void load(id, action);
    display();
  };
}
export function attachTimeline({ edit, redraw, live, reset }) {
  let record,
    current,
    geometry,
    elapsed = 0,
    last = 0,
    frame,
    playing = false,
    visible = false,
    show2D = false,
    automatic;
  const sprite = compare(),
    settings = {},
    offsets = {};
  const socket = () => record?.sockets?.[$('socket').value];
  const graph = attachMotionGraph({ edit, redraw, slider, option });
  const setSocket = (value) => edit({ sockets: { ...record.sockets, [$('socket').value]: value } });
  for (const [name, [label, min, max]] of Object.entries(attributes)) {
    settings[name] = slider(
      ['speed', 'blend'].includes(name) ? 'motion-settings' : 'finish',
      name,
      label,
      min,
      max,
      (value) => edit({ [name]: value }),
    );
  }
  for (const key of ['x', 'y', 'z']) {
    offsets[key] = slider('offsets', 'offset-' + key, key.toUpperCase(), -1, 1, (value) =>
      setSocket({ ...socket(), [key]: value }),
    );
  }
  for (const license of RIG_LICENCES) $('license').add(option(license, license));
  $('license').onchange = () => edit({ license: $('license').value });
  $('pack').onchange = () => edit({ pack: $('pack').value.trim() });
  function updateSocket() {
    $('joint').value = socket()?.joint ?? '';
    $('offsets').hidden = !socket();
    if (socket()) for (const key of Object.keys(offsets)) offsets[key](socket()[key]);
  }
  $('socket').onchange = () => {
    updateSocket();
    redraw();
  };
  $('joint').onchange = () =>
    setSocket($('joint').value === '' ? null : { joint: Number($('joint').value), x: 0, y: 0, z: 0 });
  $('attachment').ontoggle = () => redraw();
  function mark() {
    if (!current) return;
    const u = elapsed / current.seconds;
    $('seek').value = String(u);
    $('clock').value = elapsed.toFixed(2) + ' / ' + current.seconds.toFixed(2) + ' s';
    let action = 'idle';
    if (visible && show2D) action = graph.action(Number($('clip').value)) ?? 'idle';
    sprite(visible && show2D, record.id, action, u);
  }
  function tick(time) {
    if (!playing || !visible) return;
    frame = requestAnimationFrame(tick);
    if (time - last < 1000 / 25 || document.hidden) return;
    elapsed = (elapsed + Math.min(100, time - last) * 0.001 * (record.speed ?? 1)) % current.seconds;
    last = time;
    mark();
    live();
  }
  function play(value) {
    cancelAnimationFrame(frame);
    playing = value;
    $('play').setAttribute('aria-pressed', String(value));
    $('play').textContent = value ? 'Pause' : 'Play';
    if (playing) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }
  $('play').onclick = () => play(!playing);
  $('seek').oninput = () => {
    play(false);
    elapsed = Number($('seek').value) * current.seconds;
    mark();
    live();
  };
  $('clip').onchange = () => {
    current = geometry.rig.clips[Number($('clip').value)];
    elapsed = 0;
    mark();
    redraw();
  };
  $('compare-toggle').onclick = () => {
    show2D = !show2D;
    $('compare-toggle').setAttribute('aria-pressed', String(show2D));
    mark();
  };
  function load(mesh) {
    geometry = mesh;
    elapsed = 0;
    const rig = mesh.rig;
    automatic = defaultMotion(rig.clips);
    const entries = () => rig.clips.map((clip, i) => option(clip.name, i));
    $('clip').replaceChildren(...entries());
    $('clip').value = String(record.motion?.idle ?? automatic.idle ?? 0);
    current = rig.clips[Number($('clip').value)];
    $('clip-map').replaceChildren();
    for (const action of RIG_ACTIONS) {
      const label = document.createElement('label'),
        select = document.createElement('select');
      select.id = 'map-' + action;
      select.add(option('Auto · ' + (rig.clips[automatic[action]]?.name ?? 'fallback'), ''));
      for (const item of entries()) select.add(item);
      select.onchange = () => {
        const motion = { ...record.motion };
        if (select.value === '') delete motion[action];
        else motion[action] = Number(select.value);
        const choreography = { ...record.choreography };
        delete choreography[action];
        edit({ motion, choreography });
        if (select.value !== '') {
          $('clip').value = select.value;
          $('clip').onchange();
        }
      };
      label.append(action, select);
      $('clip-map').append(label);
    }
    $('joint').replaceChildren(option('No attachment', ''), ...rig.bones.map((name, i) => option(name, i)));
    const texture = rig.texture ? `${rig.texture.width}×${rig.texture.height} atlas` : 'Vertex color';
    $('summary').textContent =
      `${rig.bones.length} joints · ${rig.clips.length} clips · ${texture} · ${Math.ceil(rigCost(mesh) / 1024)} KiB`;
    reset();
  }
  return {
    sync(model) {
      record = model;
      $('license').value = model.license ?? '';
      if (document.activeElement !== $('pack')) $('pack').value = model.pack ?? '';
      const enabled = model.shape === 'glb' && model.mesh?.rig;
      $('rigging').hidden = $('finish').hidden = !enabled;
      if (!enabled) return;
      if (geometry !== model.mesh) load(model.mesh);
      graph.sync(model);
      for (const [name, update] of Object.entries(settings)) update(model[name] ?? attributes[name][3]);
      for (const action of RIG_ACTIONS) $('map-' + action).value = model.motion?.[action] ?? '';
      updateSocket();
    },
    show(enabled) {
      const prior = visible;
      visible = !!(enabled && current);
      $('timeline').hidden = !visible;
      if (!visible) {
        play(false);
        sprite(false);
        return;
      }
      if (!prior) play(!window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      mark();
    },
    pose() {
      return visible
        ? {
            previewClip: Number($('clip').value),
            previewU: elapsed / current.seconds,
            ...graph.pose($('attachment').open ? socket() : null),
          }
        : {};
    },
    report(result) {
      if (!visible) return;
      graph.report(result);
      $('gpu').textContent =
        `${result.joints ? 'Joint cloud' : result.accelerated ? 'GPU skinning' : 'CPU fallback'} · ${result.cost} KiB geometry & texture`;
      $('clipping').textContent =
        result.depth > 0.035 ? 'Below floor by ' + result.depth.toFixed(2) + ' tiles' : '';
    },
    stop() {
      play(false);
      sprite(false);
    },
  };
}
