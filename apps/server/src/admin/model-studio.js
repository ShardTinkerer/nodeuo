import {
  MODEL_KINDS,
  MODEL_SHAPES,
  MODEL_CREATURES,
  MODEL_MATERIALS,
  MODEL_RANGE,
  normalizeCatalogue,
  normalizeModel,
  MAX_MODEL_BYTES,
  MAX_ENTRIES,
} from '../../../client/src/shared/model-catalogue.js';
import { importGlb, MAX_GLB_BYTES } from './model-glb.js';
import { createPreview } from './model-preview.js';

const $ = (id) => document.getElementById(id);
const endpoint = '/api/studio/client-models';
const hex = (id) => '0x' + id.toString(16).padStart(4, '0').toUpperCase();
const examples = [
  ['Lamp post', 'art', 0xb20, 'beacon'],
  ['Moongate', 'art', 0xf6c, 'shrine'],
  ['Dragon', 'body', 0xc, 'wyrm'],
  ['Small house', 'multi', 0x64, 'tower'],
];
const defaults = {
  beacon: ['iron', '#9b754b'],
  shrine: ['masonry', '#9caaa8'],
  arch: ['brick', '#985b42'],
  tower: ['masonry', '#9c9587'],
  sentinel: ['iron', '#60958e'],
  glb: ['plain', '#ffffff'],
  ...Object.fromEntries(Object.entries(MODEL_CREATURES).map(([key, [, , color]]) => [key, ['plain', color]])),
};
const samples = {
  plain: '#a98164',
  oak: 'repeating-linear-gradient(5deg,#916240,#70492b 4px,#51351e 5px)',
  masonry: 'repeating-linear-gradient(#99968b,#6b6c66 5px,#3e4748 6px)',
  plaster: 'linear-gradient(125deg,#d9caab,#a49d83)',
  shingle: 'repeating-linear-gradient(135deg,#909aab,#58657a 4px,#2e3549 5px)',
  brick: 'repeating-linear-gradient(#ad6e52,#914530 4px,#ce9675 5px)',
  iron: 'linear-gradient(120deg,#374550,#d3d9d9,#556473,#96a4a8)',
  glow: 'radial-gradient(#d5ffdc,#5fbfb2,#276a6c)',
};
let preview,
  data,
  revision,
  readOnly = false,
  busy = false,
  model,
  stock = false,
  dirty = false,
  uploadTicket = 0;
const key = ({ kind, id }) => kind + '/' + id;
const saved = () => data.entries.find((row) => key(row) === key(model));
function feedback(text, error = false) {
  $('feedback').textContent = text;
  $('feedback').dataset.error = String(error);
}
function displayError(message) {
  $('preview-error').textContent = message;
  $('preview-error').hidden = false;
  $('triangles').textContent = '';
  $('extent').textContent = '';
  document.querySelector('canvas').style.visibility = 'hidden';
}
function parseId() {
  const value = $('id').value.trim();
  return /^(0x[0-9a-f]{1,4}|\d{1,5})$/i.test(value) && Number(value) <= 65535 ? Number(value) : null;
}
function updateButtons() {
  const different = model.id !== parseId() || model.kind !== $('kind').value;
  $('state').textContent = readOnly
    ? 'GM Land · Read only'
    : busy
      ? 'Publishing…'
      : different
        ? 'Open the new ID to edit'
        : dirty
          ? 'Unpublished changes'
          : saved()
            ? 'Published mapping'
            : 'Preview only';
  $('publish').disabled = busy || readOnly || different || stock || (!dirty && !!saved());
  $('restore').disabled = busy || readOnly || different || !saved();
  $('import').disabled = busy;
  $('shape').querySelector('[value="glb"]').disabled = !model.mesh;
}
function renderList() {
  const filter = $('search').value.toLowerCase().trim();
  $('total').textContent = data.entries.length + ' / ' + MAX_ENTRIES;
  $('list').replaceChildren();
  for (const entry of data.entries) {
    const text = entry.kind + ' ' + hex(entry.id) + ' ' + entry.id + ' ' + MODEL_SHAPES[entry.shape];
    if (!text.toLowerCase().includes(filter)) continue;
    const button = row($('list'), MODEL_SHAPES[entry.shape], hex(entry.id), () => open(entry.kind, entry.id));
    button.title = MODEL_KINDS[entry.kind] + ' · ' + hex(entry.id);
    button.setAttribute('aria-current', key(entry) === key(model));
  }
  if (!$('list').childElementCount) {
    const info = document.createElement('small');
    info.textContent = data.entries.length
      ? 'No matching models.'
      : 'No overrides yet. Default models are active.';
    $('list').append(info);
  }
  for (const button of $('examples').children)
    button.setAttribute('aria-current', button.dataset.key === key(model));
}
let renderToken = 0;
async function draw() {
  const token = ++renderToken;
  $('stock').setAttribute('aria-pressed', stock);
  $('custom').setAttribute('aria-pressed', !stock);
  $('mode').textContent =
    (stock ? 'Default' : 'Override') + '  ·  ' + MODEL_KINDS[model.kind] + '  ·  ' + hex(model.id);
  $('title').textContent = stock ? 'Automatic geometry' : MODEL_SHAPES[model.shape];
  $('triangles').textContent = '';
  $('extent').textContent = '';
  updateButtons();
  if (!preview) return;
  $('pose').hidden =
    model.kind !== 'body' || (!stock && !MODEL_CREATURES[model.shape] && model.shape !== 'sentinel');
  const result = await preview.show(model, stock, $('pose').hidden ? 'idle' : $('pose').value);
  if (!result || renderToken !== token) return;
  $('preview-error').hidden = true;
  document.querySelector('canvas').style.visibility = '';
  $('triangles').textContent = result.count.toLocaleString('en-US') + ' triangles';
  $('extent').textContent = result.size.map((n) => n.toFixed(2)).join(' × ') + ' tiles';
}
function sync() {
  $('shape').value = model.shape;
  $('color').value = model.color;
  for (const button of $('materials').children)
    button.setAttribute('aria-pressed', model.material === button.dataset.material);
  for (const name of Object.keys(MODEL_RANGE)) {
    $(name).value = model[name];
    $(name + '-value').value = model[name];
  }
  void draw();
}
function edit(changes) {
  if (!model || busy) return;
  model = { ...model, ...changes };
  dirty = Object.keys(baseline).some((name) => model[name] !== baseline[name]);
  stock = false;
  sync();
}
function newModel(kind, id, shape) {
  const [material, color] = defaults[shape];
  return { kind, id, shape, material, color, scale: 1, yaw: 0, lift: 0 };
}
let baseline;
function open(kind, id, shape, force = false) {
  if (!data || busy) return;
  if (!force && dirty && !window.confirm('Discard changes to ' + hex(model.id) + '?')) return;
  uploadTicket++;
  const active = data.entries.find((m) => m.id === id && m.kind === kind);
  shape ??=
    examples.find((row) => row[1] === kind && row[2] === id)?.[3] ??
    { art: 'shrine', multi: 'tower', body: 'sentinel' }[kind];
  model = active ?? newModel(kind, id, shape);
  baseline = model;
  stock = false;
  dirty = false;
  $('kind').value = kind;
  $('id').value = hex(id);
  $('pose').value = 'idle';
  $('category').textContent = MODEL_KINDS[kind];
  $('reference').textContent = hex(id) + ' / ' + id;
  $('art').hidden = true;
  $('art').removeAttribute('src');
  if (kind !== 'multi') $('art').src = '/api/studio/' + (kind === 'art' ? 'art' : 'body-art') + '/' + id;
  preview?.reset();
  renderList();
  sync();
  feedback(
    active
      ? 'Showing the saved override. Choose Default to compare.'
      : 'This is a draft preview. The standard model stays active until you publish.',
  );
}
function row(parent, label, code, click) {
  const button = document.createElement('button');
  button.textContent = label;
  const value = document.createElement('code');
  value.textContent = code;
  button.append(value);
  button.onclick = click;
  parent.append(button);
  return button;
}
function slider(name, min, max) {
  const label = document.createElement('label');
  const title = document.createElement('span');
  title.textContent = { scale: 'Scale', yaw: 'Yaw °', lift: 'Lift' }[name];
  label.append(title);
  for (const type of ['range', 'number']) {
    const el = document.createElement('input');
    Object.assign(el, {
      id: type === 'range' ? name : name + '-value',
      type,
      min,
      max,
      step: name === 'yaw' ? 1 : 0.01,
    });
    el.setAttribute('aria-label', title.textContent + (type === 'number' ? ' value' : ''));
    el.addEventListener(type === 'range' ? 'input' : 'change', () => {
      if (el.value === '' || !el.validity.valid) el.value = model[name];
      else edit({ [name]: Number(el.value) });
    });
    label.append(el);
  }
  $('sliders').append(label);
}
function confirmPublish(restore) {
  const dialog = $('confirm');
  $('question').textContent = restore ? 'Restore the default?' : 'Publish 3D override?';
  const descriptor = MODEL_KINDS[model.kind] + ' ' + hex(model.id);
  $('detail').textContent = restore
    ? 'Remove the published override for ' + descriptor + ' across all maps?'
    : 'Use ' +
      MODEL_SHAPES[model.shape] +
      ' on every ' +
      descriptor +
      ' in this web client? The public catalogue is shared with every user.';
  $('accept').textContent = restore ? 'Restore' : 'Publish';
  dialog.returnValue = 'cancel';
  return new Promise((resolve) => {
    dialog.onclose = () => resolve(dialog.returnValue === 'accept');
    dialog.showModal();
  });
}
async function request(method = 'GET', body) {
  const res = await fetch(endpoint, {
    method,
    headers: { 'content-type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify(body),
  });
  if (res.status === 401) {
    location.href = '/login';
    throw Error('Sign in to continue.');
  }
  const payload = await res.json();
  if (!res.ok || payload.error) throw Error(payload.error || 'Could not load catalogue.');
  return payload;
}
async function publish(restore) {
  if (!data || busy || readOnly || !(await confirmPublish(restore))) return;
  busy = true;
  uploadTicket++;
  document.querySelector('main').inert = true;
  updateButtons();
  try {
    const entries = data.entries.filter((row) => key(row) !== key(model));
    if (!restore) entries.push(model);
    const next = normalizeCatalogue({ schema: 1, entries });
    if (JSON.stringify(next).length >= MAX_MODEL_BYTES) throw Error('This catalogue exceeds 1 MiB.');
    const result = await request('PUT', { data: next, revision });
    data = next;
    revision = result.revision;
    busy = false;
    open(model.kind, model.id, null, true);
    if (restore) {
      stock = true;
      void draw();
    }
    const detail = result.dist?.updated
      ? 'Local build updated.'
      : 'Rebuild the client for a static deployment.';
    feedback(
      (restore ? 'Default restored. ' : 'Override published. ') + detail + ' Use Refresh in the 3D view.',
    );
  } catch (error) {
    feedback(error.message, true);
  } finally {
    busy = false;
    document.querySelector('main').inert = false;
    updateButtons();
  }
}
async function importFile(file) {
  if (!file || !data) return;
  const ticket = ++uploadTicket;
  try {
    if (file.size > MAX_GLB_BYTES) throw Error('Choose a GLB up to 2 MiB.');
    const mesh = importGlb(await file.arrayBuffer());
    if (ticket !== uploadTicket) return;
    const imported = normalizeModel({ ...model, shape: 'glb', color: '#ffffff', material: 'plain', mesh });
    edit(imported);
    feedback('Imported ' + file.name + ' locally. Only the normalised mesh and base colours will be public.');
  } catch (error) {
    if (ticket === uploadTicket) feedback(error.message, true);
  } finally {
    $('upload').value = '';
  }
}
function bind() {
  for (const [code, name] of Object.entries(MODEL_KINDS)) $('kind').add(new window.Option(name, code));
  for (const [code, name] of Object.entries(MODEL_SHAPES)) $('shape').add(new window.Option(name, code));
  for (const [name, kind, id, shape] of examples) {
    row($('examples'), name, hex(id), () => open(kind, id, shape)).dataset.key = key({ kind, id });
  }
  for (const [material, [, name]] of Object.entries(MODEL_MATERIALS)) {
    const button = document.createElement('button');
    button.dataset.material = material;
    button.style.setProperty('--sample', samples[material]);
    button.textContent = name;
    button.onclick = () => edit({ material });
    $('materials').append(button);
  }
  for (const color of ['#ffffff', '#c89c69', '#9b573d', '#7c9a92', '#527586', '#655577']) {
    const button = document.createElement('button');
    button.title = 'Tint ' + color;
    button.setAttribute('aria-label', button.title);
    button.style.setProperty('--sample', color);
    button.onclick = () => edit({ color });
    $('palette').append(button);
  }
  for (const [name, range] of Object.entries(MODEL_RANGE)) slider(name, ...range);
  $('art').onload = () => {
    $('art').hidden = false;
  };
  $('kind').onchange = $('id').oninput = updateButtons;
  $('lookup').onsubmit = (e) => {
    e.preventDefault();
    const id = parseId();
    if (id === null) return feedback('Enter a decimal number or 0x0000–0xFFFF.', true);
    open($('kind').value, id);
  };
  $('shape').onchange = () => {
    const shape = $('shape').value;
    const [material, color] = defaults[shape];
    edit({ shape, material, color });
  };
  $('color').oninput = () => edit({ color: $('color').value });
  $('import').onclick = () => $('upload').click();
  $('upload').onchange = () => importFile($('upload').files[0]);
  $('light').onchange = () => preview?.light(Number($('light').value));
  $('pose').onchange = () => void draw();
  $('reset').onclick = () => preview?.reset();
  $('stock').onclick = () => {
    stock = true;
    void draw();
  };
  $('custom').onclick = () => {
    stock = false;
    void draw();
  };
  $('publish').onclick = () => publish(false);
  $('restore').onclick = () => publish(true);
  $('search').oninput = renderList;
  window.addEventListener('beforeunload', (event) => {
    if (dirty) {
      event.preventDefault();
      event.returnValue = true;
    }
  });
  window.addEventListener('pagehide', (e) => {
    if (!e.persisted) preview?.destroy();
  });
}
async function boot() {
  document.querySelector('main').inert = true;
  try {
    const response = await request();
    data = normalizeCatalogue(response.data);
    revision = response.revision;
    readOnly = response.readOnly;
    bind();
    try {
      preview = createPreview(document.querySelector('canvas'), displayError);
    } catch (e) {
      displayError(e.message);
    }
    open('art', 0xb20);
    document.querySelector('main').inert = false;
  } catch (e) {
    feedback(e.message, true);
  }
}
void boot();
