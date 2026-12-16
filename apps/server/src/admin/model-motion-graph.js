import {
  RIG_ACTIONS,
  MAX_CLIPS,
  MAX_RIG_BYTES,
  rigCost,
  decodeBytes,
  encodeBytes,
  normalizeRigMesh,
  simplifyRigMesh,
} from '../../../client/src/shared/model-rig.js';
import { jointCode, skinOrigin, supportCount } from '../../../client/src/renderer/diorama-rig-motion.js';
import {
  clipVariants,
  prepareRig,
  drawRig,
  automaticStride,
} from '../../../client/src/renderer/diorama-rig.js';
import { createGeometry, STRIDE } from '../../../client/src/renderer/diorama-geometry.js';
import { availableRigClips, importRigGlb, MAX_RIG_GLB_BYTES } from './model-rig-glb.js';

const $ = (id) => document.getElementById(id);
const present = (n) => Number(n).toFixed(2);

// Match by joint identity rather than array position. Packed palettes are
// already in normalized bind space. Refuse mismatched proportions and
// ambiguous names instead of guessing at a foreign rig's bone hierarchy.
export function transferClip(mesh, donor) {
  const dst = mesh.rig,
    src = donor.rig;
  if (dst.clips.length >= MAX_CLIPS) throw Error('Remove a source clip first. The limit is 12.');
  const codes = src.bones.map(jointCode),
    keys = dst.bones.map(jointCode);
  if (
    !src.origins ||
    !dst.origins ||
    new Set(codes).size !== codes.length ||
    new Set(keys).size !== keys.length
  )
    throw Error('Transfer requires unambiguous joints with bind positions.');
  const order = keys.map((code, i) => {
    const at = codes.indexOf(code);
    if (at < 0 || [0, 1, 2].some((k) => Math.abs(src.origins[at * 3 + k] - dst.origins[i * 3 + k]) > 40))
      throw Error('Incompatible joint or bind pose at ' + dst.bones[i] + '.');
    return at;
  });
  const clip = src.clips[0],
    input = decodeBytes(clip.data);
  const bytes = new Uint8Array(clip.frames * 24 * order.length);
  for (let f = 0; f < clip.frames; f++)
    for (let j = 0; j < order.length; j++) {
      const offset = (f * codes.length + order[j]) * 24;
      bytes.set(input.subarray(offset, offset + 24), (f * order.length + j) * 24);
    }
  const data = encodeBytes(bytes);
  if (dst.clips.some((c) => c.data === data && c.peak === clip.peak && c.seconds === clip.seconds))
    throw Error('This motion is already present.');
  const name = dst.clips.some((c) => c.name === clip.name)
    ? clip.name.slice(0, 63) + ' · ' + (dst.clips.length + 1)
    : clip.name;
  const combined = normalizeRigMesh({
    ...mesh,
    rig: { ...dst, clips: [...dst.clips, { ...clip, name, data }] },
  });
  if (rigCost(combined) > MAX_RIG_BYTES) throw Error('Remove another clip to stay within the 3 MiB limit.');
  return combined;
}

// Scan every stored pose, including the wrap of loops. The lowest vertex
// uses the CPU skin pass to agree with the in-game picking silhouette.
export function scanPose(model, index, rigLod = 0) {
  const rig = model.mesh.rig,
    clip = rig.clips[index];
  const g = createGeometry(6000);
  let min = Infinity,
    max = -Infinity,
    first,
    wrap = 0,
    worst = 0;
  let previous;
  for (let i = 0; i < clip.frames; i++) {
    const pose = prepareRig(model, {
      x: 0,
      y: 0,
      z: 0,
      dir: 4,
      previewClip: index,
      previewU: i / (clip.frames - 1),
      rigLod,
    });
    g.reset();
    drawRig(g, pose);
    const data = g.finish().data;
    if (!data.every(Number.isFinite)) throw Error('Invalid pose.');
    for (let k = 1; k < data.length; k += STRIDE) {
      min = Math.min(min, data[k]);
      max = Math.max(max, data[k]);
    }
    const joints = [];
    if (rig.origins)
      for (let j = 0; j < rig.bones.length; j++) {
        const current = skinOrigin(rig, pose.palette, j);
        joints.push(current);
        const delta = (frame) =>
          Math.hypot(current[0] - frame[j][0], current[1] - frame[j][1], current[2] - frame[j][2]);
        if (i === clip.frames - 1) wrap = Math.max(wrap, delta(first));
        if (previous) worst = Math.max(worst, delta(previous));
      }
    previous = joints;
    first ??= joints;
  }
  return { frames: clip.frames, depth: Math.max(0, -min), height: max - min, wrap, worst };
}

function takeId(clip) {
  return clip.name
    .toLowerCase()
    .split('|')
    .at(-1)
    .replace(/[^a-z0-9]/g, '');
}
export function motionProfile(model) {
  const { rig } = model.mesh;
  const graph = {};
  for (const name of RIG_ACTIONS) {
    const clips = clipVariants(model, name).map((i) => takeId(rig.clips[i]));
    if (clips.length)
      graph[name] = {
        contact: 0.5,
        blend: model.blend ?? 0.13,
        ...model.choreography?.[name],
        clips,
      };
  }
  const bones = rig.bones.map(jointCode);
  return {
    bones,
    graph,
    sockets: model.sockets,
    source: model.id,
    speed: model.speed,
    blend: model.blend,
    footLock: model.footLock,
    stride: model.strideLength == null ? undefined : model.strideLength / model.scale,
  };
}
export function applyProfile(profile, model) {
  const rig = model.mesh.rig;
  const names = rig.bones.map(jointCode),
    ids = rig.clips.map(takeId);
  const compatible = profile.bones.filter((name) => names.includes(name)).length;
  if (compatible < Math.ceil(Math.max(profile.bones.length, names.length) * 0.6))
    throw Error('Skeletons differ too much. Use a matching rig family.');
  const choreography = { ...model.choreography },
    motion = { ...model.motion },
    sockets = { ...model.sockets };
  let exact = 0,
    automatic = 0,
    skipped = 0,
    mapped = 0;
  for (const [name, state] of Object.entries(profile.graph)) {
    const matches = state.clips
      .map((code) => ids.indexOf(code))
      .filter((i) => i >= 0 && ids.lastIndexOf(ids[i]) === i);
    const clips = [...new Set(matches.length ? matches : clipVariants(model, name))];
    if (!clips.length) {
      skipped++;
      continue;
    }
    if (matches.length) exact++;
    else automatic++;
    choreography[name] = { ...state, clips };
    delete motion[name];
  }
  for (const [slot, value] of Object.entries(profile.sockets ?? {})) {
    if (!value) continue;
    const name = profile.bones[value.joint],
      joint = names.indexOf(name);
    if (joint < 0 || names.lastIndexOf(name) !== joint) {
      skipped++;
      continue;
    }
    sockets[slot] = { ...value, joint };
    mapped++;
  }
  const strideLength =
    profile.stride == null ? undefined : Math.max(0.25, Math.min(8, profile.stride * model.scale));
  return {
    patch: {
      choreography,
      motion,
      sockets,
      strideLength,
      footLock: profile.footLock,
      speed: profile.speed,
      blend: profile.blend,
    },
    note: `${exact} actions by clip · ${automatic} by role · ${mapped} sockets · ${skipped} unresolved.`,
  };
}
export function attachMotionGraph({ edit, redraw, slider, option }) {
  let model,
    action = 'attack',
    geometry,
    donor,
    serial = 0,
    response = false;
  const states = new Map();
  let profile;
  $('copy-rig').onclick = () => {
    profile = motionProfile(model);
    $('paste-rig').disabled = false;
    $('profile-status').textContent = 'Ready · body ' + model.id + ' · ' + profile.bones.length + ' joints.';
  };
  $('paste-rig').onclick = () => {
    try {
      const { patch, note } = applyProfile(profile, model);
      if (
        !window.confirm(
          'Replace matching motions and joints in this draft from body ' + profile.source + '? ' + note,
        )
      )
        return;
      edit(patch);
      $('profile-status').textContent = 'Preview only. ' + note;
    } catch (error) {
      $('profile-status').textContent = error.message;
    }
  };
  const takes = () => clipVariants(model, action);
  const current = () =>
    model.choreography?.[action] ?? { clips: takes(), contact: 0.5, blend: model.blend ?? 0.13 };
  const go = (index) => {
    if (index == null) return;
    $('clip').value = String(index);
    $('clip').onchange();
  };
  const change = (patch) => {
    const clips = takes();
    const choreography = { ...model.choreography };
    if (patch) choreography[action] = { ...current(), ...patch };
    else delete choreography[action];
    const motion = { ...model.motion };
    delete motion[action];
    edit({ choreography, motion });
    if (!takes().includes(Number($('clip').value)) || !clips.length) go(takes()[0]);
  };
  const contact = slider('motion-timing', 'motion-contact', 'Contact', 0.1, 0.9, (value) =>
    change({ contact: value }),
  );
  const origin = $('transition-from');
  origin.onchange = () => sync(model);
  const blend = slider('motion-timing', 'motion-blend', 'Blend · s', 0, 0.5, (value) =>
    change(origin.value ? { from: { ...current().from, [origin.value]: value } } : { blend: value }),
  );
  const length = slider('gait-control', 'stride-length', 'Tiles / cycle', 0.25, 8, (value) =>
    edit({ strideLength: value }),
  );
  $('plant-feet').onchange = () => edit({ footLock: $('plant-feet').checked });
  $('auto-stride').onclick = () => edit({ strideLength: undefined });
  $('next-take').onclick = () => {
    const clips = takes();
    go(clips[(clips.indexOf(Number($('clip').value)) + 1) % clips.length]);
  };
  $('auto-takes').onclick = () => change(null);
  for (const name of RIG_ACTIONS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.state = name;
    button.onclick = () => {
      response = false;
      origin.value = '';
      action = name;
      sync(model);
      go(takes()[0] ?? clipVariants(model, 'idle')[0]);
    };
    states.set(name, button);
    $(
      ['idle', 'run', 'walk'].includes(name)
        ? 'gait-states'
        : name === 'death'
          ? 'end-states'
          : 'event-states',
    ).append(button);
  }
  const details = $('motion-graph');
  $('motion-toggle').onclick = () => {
    details.open = !details.open;
    if (details.open) {
      go(takes()[0] ?? clipVariants(model, 'idle')[0]);
      details.scrollIntoView({ block: 'nearest' });
    }
  };
  details.ontoggle = () => {
    $('motion-toggle').setAttribute('aria-pressed', String(details.open));
    redraw();
  };
  $('fallback-pose').onclick = () => {
    response = !response;
    sync(model);
    go(clipVariants(model, 'idle')[0]);
  };
  $('pose-lab').ontoggle = redraw;
  for (const id of ['bone-inspector', 'show-joints', 'preview-lod']) $(id).onchange = redraw;
  $('scan-pose').onclick = () => {
    const input = model,
      index = Number($('clip').value),
      lod = $('preview-lod').checked;
    $('scan-results').textContent = 'Checking every pose…';
    window.setTimeout(() => {
      if (input !== model) return;
      try {
        const r = scanPose(input, index, lod);
        const title = geometry.rig.clips[index].name;
        $('scan-results').textContent =
          title +
          ' · ' +
          r.frames +
          ' frames · ' +
          present(r.height) +
          ' tiles tall · ' +
          present(r.depth) +
          ' below floor' +
          (geometry.rig.origins
            ? ' · ' + present(r.worst) + ' peak joint step · ' + present(r.wrap) + ' loop gap'
            : '');
      } catch (e) {
        $('scan-results').textContent = e.message;
      }
    }, 10);
  };
  $('donor-file').onchange = async () => {
    const file = $('donor-file').files[0],
      generation = ++serial;
    donor = null;
    $('add-take').disabled = true;
    $('donor-clip').replaceChildren();
    $('donor-status').textContent = '';
    if (!file) return;
    try {
      if (file.size > MAX_RIG_GLB_BYTES) throw Error('Choose a GLB up to 8 MiB.');
      const buffer = await file.arrayBuffer();
      if (serial !== generation) return;
      const { all } = availableRigClips(buffer);
      if (!all.length) throw Error('This source contains no animations.');
      $('donor-clip').replaceChildren(...all.map((c, i) => option(c.name, i)));
      donor = buffer;
      $('add-take').disabled = false;
    } catch (e) {
      if (serial === generation) $('donor-status').textContent = e.message;
    }
  };
  $('add-take').onclick = async () => {
    if (!donor) return;
    const generation = serial;
    $('add-take').disabled = true;
    try {
      const source = await importRigGlb(donor, { clipIndices: [Number($('donor-clip').value)] });
      if (serial !== generation) return;
      const mesh = transferClip(geometry, source);
      edit({ mesh, asset: undefined, faceCount: undefined, license: undefined });
      go(mesh.rig.clips.length - 1);
      $('donor-status').textContent =
        'Appended. Confirm the combined license and credit both sources before publishing.';
    } catch (e) {
      if (serial === generation) $('donor-status').textContent = e.message;
    } finally {
      if (serial === generation) $('add-take').disabled = false;
    }
  };
  function load(mesh) {
    serial++;
    donor = null;
    geometry = mesh;
    response = false;
    $('add-take').disabled = true;
    $('donor-file').value = '';
    $('donor-clip').replaceChildren();
    $('donor-status').textContent = $('scan-results').textContent = '';
    $('bone-inspector').replaceChildren(...mesh.rig.bones.map((name, i) => option(name, i)));
    const head = mesh.rig.bones.findIndex((name) => jointCode(name) === 'head');
    $('bone-inspector').value = String(Math.max(0, head));
    $('preview-lod').checked = $('show-joints').checked = false;
    $('lod-budget').textContent =
      'Near ' + mesh.faces.length / 4 + ' · Far ' + simplifyRigMesh(mesh).faces.length / 4 + ' triangles';
    const count = supportCount(mesh.rig);
    $('chain-count').textContent = count
      ? count + ' leg chains · Active on near, moving actors in game.'
      : 'No compatible leg chains. Original gait retained.';
    $('plant-feet').disabled = !count;
    $('take-options').replaceChildren(
      ...mesh.rig.clips.map((clip, i) => {
        const label = document.createElement('label'),
          box = document.createElement('input');
        box.type = 'checkbox';
        box.value = i;
        box.onchange = () => {
          const clips = box.checked ? [...takes(), i] : takes().filter((n) => n !== i);
          if (!clips.length) {
            box.checked = true;
            return;
          }
          change({ clips });
          if (box.checked) go(i);
        };
        label.append(box, clip.name);
        return label;
      }),
    );
  }
  function sync(record) {
    model = record;
    if (geometry !== record.mesh) load(record.mesh);
    let count = 0;
    for (const [name, button] of states) {
      const size = clipVariants(record, name).length;
      if (size) count++;
      button.textContent = name + (size ? ' · ' + size : ' —');
      button.toggleAttribute('data-missing', !size);
      button.setAttribute('aria-pressed', String(action === name));
    }
    $('mapped').textContent = count + ' / ' + RIG_ACTIONS.length;
    const { clips, contact: c, blend: b } = current();
    const from = origin.value;
    origin.replaceChildren(
      option('From any state → ' + action, ''),
      ...RIG_ACTIONS.filter((name) => name !== action && name !== 'death').map((name) =>
        option(name + ' → ' + action + (current().from?.[name] != null ? ' · custom' : ''), name),
      ),
    );
    if (from !== action) origin.value = from;
    $('active-motion').textContent = action;
    const loop = ['idle', 'walk', 'run', 'death'].includes(action);
    const procedural = !clips.length && ['attack', 'hit', 'block', 'dodge', 'cast'].includes(action);
    if (!procedural) response = false;
    $('fallback-pose').hidden = !procedural;
    $('fallback-pose').setAttribute('aria-pressed', String(response));
    $('state-note').textContent = procedural
      ? 'No clip. Try the procedural response.'
      : !clips.length
        ? 'No clip. Select one below.'
        : loop
          ? 'Only the first checked take is used.'
          : clips.length + ' takes · event driven';
    $('next-take').disabled = clips.length < 2;
    $('motion-timing').hidden = !clips.length || action === 'death';
    $('motion-contact').parentElement.hidden = loop;
    contact(c);
    blend(current().from?.[origin.value] ?? b);
    $('plant-feet').checked = record.footLock !== false;
    length(record.strideLength ?? automaticStride(record));
    $('auto-stride').textContent =
      record.strideLength == null
        ? 'Auto · Run ' + present(automaticStride(record, true)) + ' tiles'
        : 'Use automatic stride';
    $('auto-stride').disabled = record.strideLength == null;
    for (const box of $('take-options').querySelectorAll('input'))
      box.checked = clips.includes(Number(box.value));
  }
  return {
    sync,
    action(index) {
      if (details.open && response) return action;
      return (
        (details.open && takes().includes(index) ? action : null) ??
        RIG_ACTIONS.find((name) => clipVariants(model, name).includes(index))
      );
    },
    pose(socket) {
      const inspect = $('pose-lab').open;
      return {
        ...(details.open && response ? { action, frame: Number($('seek').value) * 100, frames: 101 } : {}),
        rigLod: inspect && $('preview-lod').checked ? 1 : 0,
        showJoints: inspect && $('show-joints').checked,
        marker: inspect ? { joint: Number($('bone-inspector').value), x: 0, y: 0, z: 0 } : socket,
      };
    },
    report(result) {
      if ($('pose-lab').open && result.inspected)
        $('bone-position').textContent = result.inspected.map(present).join('  ·  ') + ' tiles';
    },
  };
}
