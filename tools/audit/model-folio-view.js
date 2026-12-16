import { mountMesh } from '../../apps/client/src/renderer/diorama-gl.js';
import { createGeometry } from '../../apps/client/src/renderer/diorama-geometry.js';
import { contactField, drawTerrain, terrainField } from '../../apps/client/src/renderer/diorama-ground.js';
import { drawLife } from '../../apps/client/src/renderer/diorama-life.js';
import { drawRig, prepareRig } from '../../apps/client/src/renderer/diorama-rig.js';
import { makeRigPacket, unpackRig } from '../../apps/client/src/renderer/diorama-rig-packet.js';
import { decodeBytes, matchesRigReference } from '../../apps/client/src/shared/model-rig.js';
const $ = (id) => document.getElementById(id);
const canvas = document.querySelector('canvas'),
  rows = window.folioEntries;
let gpu;
function stage() {
  gpu = mountMesh(canvas, undefined, null);
  gpu.setQuality('high');
  const model = { ox: 1349, oz: 1717, height: 0, half: 16, people: [], houses: [], objects: [], ground: [] };
  for (let x = -16; x <= 17; x++)
    for (let z = -16; z <= 17; z++) {
      // Give small creatures clear footing on the stone pedestal.
      const name = Math.hypot(x, z) < 4.5 ? 'stone' : 'grass';
      model.ground.push({ x, y: 0, z, id: 3, name, known: true });
    }
  for (let i = 0; i < 38; i++) {
    const a = (2 * Math.PI * i) / 38,
      d = 9 + ((i * 7) % 5);
    model.objects.push({
      id: 0xcda,
      name: ['oak tree', 'cedar tree', 'cypress tree'][i % 3],
      x: Math.round(d * Math.sin(a)),
      z: Math.round(d * Math.cos(a)),
      y: 0,
      height: 23,
    });
  }
  const g = createGeometry(180000);
  drawTerrain(g, model);
  drawLife(g, model);
  const lamps = [];
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) * Math.PI) / 6,
      x = 8 * Math.sin(a),
      z = 8 * Math.cos(a);
    const h = (i % 3 === 0 ? 2.75 : 1.75) + Math.sin(a) * 0.35;
    g.box(x, 0, z, 0.74, h, 0.74, 0x897d6c, 1, 4);
    for (const y of [0, h]) g.box(x, y, z, 0.95, 0.16, 0.95, 0xb7996c, 1, 4);
    g.cone(x, h + 0.16, z, 0.21, 0.38, 0.26, 0x514330, 8, 1, 16);
    g.cone(x, h + 0.42, z, 0.22, 0, 0.49, 0xffc465, 8, 1.4, 18);
    lamps.push({ x, y: h + 0.55, z, magic: false });
  }
  for (const [r, h, c, m] of [
    [4, 0.025, 0x9d815c, 4],
    [3.86, 0.034, 0x393631, 4],
    [3.52, 0.045, 0xe5b770, 5],
    [3.483, 0.052, 0x645c52, 4],
  ])
    g.cone(0, -0.055, 0, r, r, h + 0.055, c, 80, 1, m);
  gpu.setScene(model, { ...g.finish(), field: terrainField(model), contact: contactField(model), lamps });
  new ResizeObserver(() => {
    gpu.resize();
    changed = true;
  }).observe(canvas);
}
// Loading a single adjacent script also works on file:// with no local web
// server. The renderer still validates the unpacked content by its digest.
const waiting = new Map();
window.folioModel = (id, data) => waiting.get(id)?.receive(data);
function load(id) {
  if (!/^[a-f0-9]{64}$/.test(id)) throw Error('Invalid asset.');
  if (waiting.has(id)) return waiting.get(id).promise;
  const job = {};
  waiting.set(id, job);
  job.promise = new Promise((resolve, reject) => {
    const el = document.createElement('script');
    const end = () => {
      waiting.delete(id);
      el.remove();
    };
    job.receive = (data) => {
      resolve(data);
      end();
    };
    el.onload = () => {
      if (waiting.get(id) === job) {
        end();
        reject(Error('Unexpected model ID.'));
      }
    };
    el.onerror = () => {
      end();
      reject(Error('Missing local model. Extract the models directory with this page.'));
    };
    el.src = './models/' + id + '.js';
    document.head.append(el);
  });
  return job.promise;
}
let current,
  visible = [],
  serial = 0,
  record,
  phase = 0,
  angle = -0.67,
  tilt = 0.12,
  zoom = 1,
  spin = false,
  drag;
let playing = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let targetY = 1,
  radius = 1,
  last = 0,
  changed = false;
const g = createGeometry(6000);
function reset() {
  angle = -0.67;
  tilt = 0.12;
  zoom = 1;
  changed = true;
}
function toggle() {
  playing = !playing;
  $('play').textContent = playing ? 'Pause' : 'Play';
  changed = true;
}
$('play').textContent = playing ? 'Pause' : 'Play';
function render(now) {
  const n = Number($('clip').value);
  const a = {
    x: 0,
    y: 0.055,
    z: 0,
    dir: 4,
    body: record.id,
    species: current.kind,
    hue: $('dye').value ? 1 : 0,
    color: $('dye').value ? parseInt($('dye').value, 16) : undefined,
    previewClip: n,
    previewU: phase,
  };
  const rig = prepareRig(record, a, now);
  g.reset();
  drawRig(g, rig);
  const mesh = g.finish();
  mesh.rigs = [{ ...rig, start: 0, end: mesh.count }];
  gpu.setActors(mesh, [a]);
  const frame = (2.03 * radius) / Math.min(1, canvas.clientWidth / canvas.clientHeight);
  const d = Math.min(6.6, frame),
    yaw = angle;
  const eye = {
    x: -Math.sin(yaw) * d * Math.cos(tilt),
    y: Math.max(0.09, targetY + d * Math.sin(tilt)),
    z: Math.cos(yaw) * d * Math.cos(tilt),
  };
  const light = $('light').selectedIndex;
  gpu.render({
    first: true,
    eye,
    yaw,
    pitch: -tilt,
    zoom: (zoom * d) / frame,
    night: [0.17, 0.08, 0.72][light],
    time: now,
    climate: { haze: 0.27, sunset: light === 0 ? 0.84 : 0 },
  });
  $('seek').value = Math.round(phase * 1000);
}
function tick(t) {
  if (record && !document.hidden && (changed || ((playing || spin) && t - last > 31))) {
    const dt = Math.min(0.09, (t - last) / 1000);
    if (playing) phase = (phase + dt / record.mesh.rig.clips[Number($('clip').value)].seconds) % 1;
    if (spin && !drag) angle += dt * 0.42;
    last = t;
    changed = false;
    render(t);
  }
  requestAnimationFrame(tick);
}
function highlight() {
  for (const b of $('list').querySelectorAll('button'))
    b.setAttribute('aria-pressed', String(visible[Number(b.value)] === current));
}
async function choose(row, native = false) {
  if (!row) return;
  const ticket = ++serial;
  record = null;
  current = row;
  phase = 0;
  reset();
  highlight();
  $('notice').textContent = 'Loading…';
  $('name').textContent = row.name;
  $('kind').textContent = row.kind + '  /  Body ' + row.active.id + '  /  ' + row.category;
  $('native').disabled = !row.base;
  $('native').setAttribute('aria-pressed', String(!row.base || native));
  $('native').textContent = row.base
    ? native
      ? 'Show imported model'
      : 'Show native model'
    : 'Native model';
  const src = native && row.base ? row.base : row.active;
  try {
    const data = await load(src.asset);
    if (ticket !== serial) return;
    const { mesh } = unpackRig((await makeRigPacket(decodeBytes(data), src.asset)).packet);
    if (ticket !== serial) return;
    matchesRigReference(src, mesh);
    record = { ...src, mesh };
    const clips = mesh.rig.clips;
    $('clip').replaceChildren(...clips.map((c, i) => new window.Option(c.name.split('|').at(-1), i)));
    $('clip').selectedIndex =
      src.motion?.idle ??
      Math.max(
        0,
        clips.findIndex((c) => /idle|stand/i.test(c.name)),
      );
    const a = { x: 0, y: 0, z: 0, dir: 4, previewClip: Number($('clip').value), previewU: 0 };
    g.reset();
    drawRig(g, prepareRig(record, a, 0));
    const { data: v } = g.finish();
    let top = 0.1,
      extent = 0.05;
    for (let i = 0; i < v.length; i += 9) {
      top = Math.max(top, v[i + 1]);
      extent = Math.max(extent, Math.hypot(v[i], v[i + 2]));
    }
    targetY = top * 0.5 + 0.055;
    radius = Math.max(top * 0.59, extent * 0.94, 0.2);
    $('stats').textContent =
      mesh.rig.bones.length +
      ' joints  ·  ' +
      clips.length +
      ' clips  ·  ' +
      src.faceCount.toLocaleString('en-US') +
      ' triangles';
    $('info').textContent =
      (src.credit ?? '') +
      '  ·  ' +
      src.license +
      '  ·  ' +
      (row.aliases.slice(0, 6).join(', ') || row.category) +
      (row.aliases.length > 6 ? '  +' + (row.aliases.length - 6) : '');
    $('notice').textContent = '';
    changed = true;
  } catch (e) {
    if (ticket === serial) {
      record = null;
      $('notice').textContent = e.message;
    }
  }
}
const variants = [...new Set(rows.map((r) => r.kind))].sort();
for (const k of variants) $('family').add(new window.Option(k[0].toUpperCase() + k.slice(1), k));
function filter() {
  const q = $('search').value.trim().toLowerCase().replaceAll(' ', '-'),
    kind = $('family').value,
    group = $('group').value;
  visible = rows.filter(
    (r) =>
      (!kind || r.kind === kind) &&
      (!group ||
        r.category === group ||
        (group === 'stock' && r.category === 'registry' && !r.active.nativeSkin) ||
        (group === 'other' && r.category !== 'registry')) &&
      (!q ||
        r.aliases.some((a) => a.includes(q)) ||
        r.kind.includes(q) ||
        String(r.active.id) === q ||
        '0x' + r.active.id.toString(16) === q),
  );
  $('list').replaceChildren(
    ...visible.map((row, i) => {
      const b = document.createElement('button'),
        code = document.createElement('code');
      b.value = i;
      b.textContent = row.name;
      code.textContent = row.active.id;
      b.append(code);
      b.onclick = () => choose(row);
      return b;
    }),
  );
  $('numbers').textContent =
    visible.length + ' / ' + rows.length + ' profiles    ·    ' + variants.length + ' families';
  if (!visible.length) $('list').textContent = 'No matches. Try another name or ID.';
  const hit = q && visible.find((r) => r.aliases.includes(q));
  if (hit && hit !== current) choose(hit);
  else if (visible.length && !visible.includes(current)) choose(visible[0]);
  else highlight();
}
function move(n) {
  if (!visible.length) return;
  const i = (visible.indexOf(current) + n + visible.length) % visible.length;
  choose(visible[i]);
  $('list').children[i].scrollIntoView({ block: 'nearest' });
}
$('search').oninput = $('group').onchange = $('family').onchange = filter;
$('forward').onclick = () => move(1);
$('back').onclick = () => move(-1);
$('native').onclick = () => choose(current, !record?.nativeSkin);
$('play').onclick = toggle;
$('reset').onclick = reset;
$('rotate').onclick = () => {
  spin = !spin;
  $('rotate').setAttribute('aria-pressed', String(spin));
};
$('clip').onchange = () => {
  phase = 0;
  changed = true;
};
$('dye').onchange = $('light').onchange = () => {
  changed = true;
};
$('seek').oninput = () => {
  if (playing) toggle();
  phase = Number($('seek').value) / 1000;
  changed = true;
};
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  drag = [e.clientX, e.clientY, angle, tilt];
};
canvas.onpointermove = (e) => {
  if (!drag) return;
  angle = drag[2] + (e.clientX - drag[0]) * 0.012;
  tilt = Math.min(0.7, Math.max(-0.04, drag[3] + (e.clientY - drag[1]) * 0.004));
  changed = true;
};
canvas.onlostpointercapture = () => {
  drag = undefined;
};
canvas.ondblclick = reset;
canvas.onwheel = (e) => {
  e.preventDefault();
  zoom = Math.max(0.56, Math.min(3.2, zoom * Math.exp(-e.deltaY * 0.001)));
  changed = true;
};
try {
  stage();
  current = rows.find((r) => r.aliases.includes('crimson-dragon'));
  filter();
  choose(current);
  requestAnimationFrame(tick);
} catch (error) {
  $('notice').textContent = error.message;
}
