import { MODEL_MATERIALS } from '../shared/model-catalogue.js';
import { runningLegs, lockFeet, groundRig, proceduralResponse, travelLength } from './diorama-rig-motion.js';
import { decodeBytes, simplifyRigMesh } from '../shared/model-rig.js';
import { packNormal } from './diorama-normal.js';
import { drawHandOverride } from './diorama-hand-model.js';
import { bodyFinish, dyePaint, liveDye } from './diorama-dye.js';

const hints = {
  idle: /^idle$|^stand$/i,
  walk: /^walk/i,
  run: /^run/i,
  attack: /attack|slash|bite|claw|punch/i,
  archery: /shoot|archery|ranged.*attack/i,
  cast: /spellcast|^cast|magic/i,
  hit: /^hit|hurt|injured|damage/i,
  death: /^death|^die/i,
  block: /block|guard|parry/i,
  dodge: /dodge|evade|sidestep/i,
};
const groups = new WeakMap(),
  streams = new WeakMap(),
  transitions = new WeakMap(),
  poses = new WeakMap();
function classify(clips) {
  if (groups.has(clips)) return groups.get(clips);
  const actions = {};
  for (const [action, rx] of Object.entries(hints)) {
    const list = [];
    clips.forEach((clip, i) => {
      const name = clip.name
        .split('|')
        .at(-1)
        .replace(/^.+?[_ ](?=(?:idle|walk|run|death|cast|hit)\b)/i, '');
      if (action === 'attack' && hints.archery.test(name)) return;
      if (rx.test(name)) list.push(i);
    });
    if (list.length) actions[action] = list;
  }
  if (!actions.idle && clips.length)
    actions.idle = [
      Math.max(
        0,
        clips.findIndex((c) => /idle|stand|survey|rest/i.test(c.name)),
      ),
    ];
  groups.set(clips, actions);
  return actions;
}
export function defaultMotion(clips) {
  return Object.fromEntries(Object.entries(classify(clips)).map(([k, v]) => [k, v[0]]));
}
export function clipVariants(record, action) {
  if (record.choreography?.[action]?.clips) return record.choreography[action].clips;
  if (record.motion?.[action] != null) return [record.motion[action]];
  return classify(record.mesh.rig.clips)[action] ?? [];
}
export function deathClip(record) {
  return clipVariants(record, 'death')[0];
}
export function automaticStride(record, running = false) {
  const index = (running ? clipVariants(record, 'run')[0] : null) ?? clipVariants(record, 'walk')[0];
  const rig = record.mesh.rig;
  return travelLength(rig, rig.clips[index], sample, record.scale, running);
}
function stateFor(record, actor, now) {
  if (actor.previewClip != null || !actor.serial) return { sequence: 0, walk: 0, travel: 0 };
  let states = transitions.get(record);
  if (!states) {
    states = new Map();
    transitions.set(record, states);
  }
  let state = states.get(actor.serial);
  const x = actor.trackX ?? actor.x,
    z = actor.trackZ ?? actor.z;
  if (!state || now < state.time || now - state.time > 500) {
    if (states.size >= 96) states.delete(states.keys().next().value);
    states.set(actor.serial, (state = { sequence: 0, walk: 0, x, z, travel: 0 }));
  }
  const moving = actor.stride || actor.lift;
  // The native walk and run cycles both span two tile steps, including diagonals.
  const dx = x - state.x,
    dz = z - state.z;
  state.travel = record.nativeSkin ? Math.max(Math.abs(dx), Math.abs(dz)) : Math.hypot(dx, dz);
  // Origin rebases and teleports are not steps. Keep the cycle through turns.
  if (moving && state.travel <= 1.5) {
    const running = actor.running || actor.run;
    const length =
      record.strideLength == null
        ? automaticStride(record, running)
        : record.strideLength * (running && !record.nativeSkin ? 1.38 : 1);
    state.walk = (state.walk + ((record.speed ?? 1) * state.travel) / length) % 1;
    if (state.walk > 1 - 1e-10) state.walk = 0;
  }
  if (!actor.action) state.action = null;
  else if (state.action !== actor.action || actor.frame < state.frame) {
    state.action = actor.action;
    state.sequence = state.next?.[actor.action] ?? actor.serial >>> 0;
    (state.next ??= {})[actor.action] = state.sequence + 1;
  }
  state.frame = actor.frame;
  state.x = x;
  state.z = z;
  state.time = now;
  return state;
}
function selectMotion(record, actor, state) {
  const locomotion = actor.run || actor.running ? 'run' : 'walk';
  const moving = !!(actor.stride || actor.lift);
  const action = actor.action || (moving ? locomotion : 'idle');
  const list = clipVariants(record, action);
  const at = (key) => clipVariants(record, key)[0];
  const gait = at(locomotion) ?? at('walk');
  const missing = !list.length && !!actor.action;
  const index =
    actor.previewClip ??
    (list.length ? list[state.sequence % list.length] : null) ??
    (action === 'archery' ? at('attack') : null) ??
    (moving ? gait : null) ??
    at('idle') ??
    0;
  return { action, moving, gait, index, missing };
}
function sample(clip, u, palette) {
  let stream = streams.get(clip);
  if (!stream) {
    stream = new Int16Array(decodeBytes(clip.data).buffer);
    streams.set(clip, stream);
  }
  const position = Math.max(0, Math.min(1, u)) * (clip.frames - 1),
    frame = Math.floor(position),
    t = position - frame;
  const from = frame * palette.length,
    to = Math.min(frame + 1, clip.frames - 1) * palette.length,
    k = clip.peak / 32767;
  for (let i = 0; i < palette.length; i++) palette[i] = (stream[from + i] * (1 - t) + stream[to + i] * t) * k;
}
// A crowd of the same creature needs only eight idle phases per clock
// tick. Share local-space samples, never blends, contact IK or transforms.
// One bounded cache per presentation clock. No retention of old actors.
let sharedClock;
const idlePoses = new Map();
function sampleIdle(clip, phase, palette, nowMs) {
  if (nowMs !== sharedClock) {
    idlePoses.clear();
    sharedClock = nowMs;
  }
  let phases = idlePoses.get(clip);
  if (!phases) {
    if (idlePoses.size >= 12) return sample(clip, phase, palette);
    idlePoses.set(clip, (phases = new Map()));
  }
  const cached = phases.get(phase);
  if (cached) return palette.set(cached);
  sample(clip, phase, palette);
  if (phases.size < 8) phases.set(phase, palette.slice());
}

function blend(state, index, now, palette, duration, change = false) {
  if (!duration) {
    state.index = index;
    state.previous = null;
    if (!state.current) state.current = palette.slice();
    else state.current.set(palette);
    return;
  }
  if (state.current && (index !== state.index || change)) {
    state.previous = state.current.slice();
    state.changed = now;
  }
  if (state.previous) {
    const t = Math.min(1, (now - state.changed) / (duration * 1000));
    const k = t * t * (3 - 2 * t);
    for (let i = 0; i < palette.length; i++) palette[i] = palette[i] * k + state.previous[i] * (1 - k);
    if (k === 1) state.previous = null;
  }
  state.index = index;
  if (state.current) state.current.set(palette);
  else state.current = palette.slice();
}
export function prepareRig(record, actor, nowMs = actor.rigTime ?? 0) {
  const mesh = actor.rigLod ? simplifyRigMesh(record.mesh) : record.mesh,
    rig = mesh.rig;
  const state = stateFor(record, actor, nowMs);
  const death = actor.fall != null ? deathClip(record) : undefined;
  const selected = selectMotion(record, actor, state);
  const graph = record.choreography?.[selected.action];
  const index = death ?? selected.index,
    clip = rig.clips[index] ?? rig.clips[0];
  // Keep the baseline clip running when an imported animal has no
  // corresponding action. A short lean follows only confirmed poses.
  const progress = Math.min(1, Math.max(0, (actor.frame ?? 0) / Math.max(1, (actor.frames ?? 1) - 1)));
  let lean =
    death == null && selected.missing && progress > 0 && progress < 1
      ? Math.sin(progress * Math.PI) *
        ({ hit: -0.14, attack: 0.165, dodge: -0.09, block: 0.09 }[actor.action] ?? 0)
      : 0;
  // A contact marker shifts the peak of an imported clip to the fixed
  // midpoint of a received action. It cannot emit hit or damage events.
  const contact = graph?.contact ?? 0.5;
  const strike = progress <= 0.5 ? progress * 2 * contact : contact + (progress - 0.5) * 2 * (1 - contact);
  const action =
    !!actor.action &&
    !selected.missing &&
    actor.frames > 1 &&
    !['walk', 'run', 'idle'].includes(actor.action);
  const shared =
    actor.detailTier === 0 &&
    !actor.self &&
    !actor.focused &&
    !actor.action &&
    actor.fall == null &&
    actor.previewClip == null &&
    actor.previewU == null &&
    !selected.moving &&
    actor.rigTime > 0;
  const offset = (actor.serial ?? 0) * 0.073;
  const base = shared ? (Math.round(offset * 8) % 8) / 8 : offset;
  const phase =
    death != null
      ? actor.fall
      : (actor.previewU ??
        (action
          ? strike
          : selected.moving
            ? state.walk
            : ((nowMs * 0.001 * (record.speed ?? 1)) / clip.seconds + base) % 1));
  const prior = poses.get(actor);
  if (
    prior?.record === record &&
    prior.mesh === mesh &&
    prior.time === nowMs &&
    prior.index === index &&
    prior.progress === progress &&
    prior.action === actor.action &&
    prior.dye === liveDye(record, actor) &&
    prior.phase === phase &&
    prior.x === actor.x &&
    prior.y === actor.y &&
    prior.z === actor.z &&
    prior.footing === actor.footing &&
    prior.dir === actor.dir &&
    prior.turn === actor.turn
  )
    return prior;
  const palette = new Float32Array(rig.bones.length * 12);
  if (shared) sampleIdle(clip, phase, palette, nowMs);
  else sample(clip, phase, palette);
  const generated =
    death == null &&
    selected.missing &&
    proceduralResponse(rig, palette, actor.action, progress, actor.serial);
  if (generated) lean = 0;

  const a = Math.PI - ((actor.dir ?? 4) * Math.PI) / 4 + (record.yaw * Math.PI) / 180 + (actor.turn ?? 0);
  if (death == null && actor.previewClip == null && actor.serial) {
    const gait = rig.clips[selected.gait];
    if (selected.moving && action) runningLegs(rig, sample, palette, gait, state.walk);
    if (state.node !== selected.action || index !== state.index) {
      state.crossfade = graph?.from?.[state.node] ?? graph?.blend ?? record.blend ?? 0.13;
      state.node = selected.action;
    }
    blend(state, index, nowMs, palette, state.crossfade, state.shared != null && state.shared !== shared);
    state.shared = shared;
    if (selected.moving && record.footLock !== false && gait && !actor.rigLod)
      lockFeet(rig, gait, actor, state, palette, sample, record.scale, a);
    else {
      state.groundClip = null;
      if (actor.footing) groundRig(rig, actor, record, palette, a);
    }
  }
  const c = Math.cos(a) * record.scale,
    s = Math.sin(a) * record.scale;
  const x = actor.x - (record.anchorX ?? 0) * c - (record.anchorZ ?? 0) * s;
  const y = actor.y + record.lift - (record.anchorY ?? 0) * record.scale;
  const z = actor.z + (record.anchorX ?? 0) * s - (record.anchorZ ?? 0) * c;
  for (let i = 0; i < palette.length; i += 12) {
    for (let j = i; j < i + 4; j++) {
      const u = palette[j],
        v = palette[j + 8] + lean * palette[j + 4];
      palette[j] = c * u + s * v;
      palette[j + 8] = c * v - s * u;
      palette[j + 4] *= record.scale;
    }
    palette[i + 3] += x;
    palette[i + 7] += y;
    palette[i + 11] += z;
  }
  const value = {
    lean,
    mesh,
    palette,
    actor,
    record,
    progress,
    action: actor.action,
    generated,
    index,
    phase,
    x: actor.x,
    y: actor.y,
    z: actor.z,
    footing: actor.footing,
    dir: actor.dir,
    turn: actor.turn,
    time: nowMs,
    key: record.asset ?? String(record.id),
    clip: clip.name,
    dye: liveDye(record, actor),
    dyeSurface: bodyFinish(record.mesh),
    color: parseInt(record.color.slice(1), 16),
    material: MODEL_MATERIALS[record.material][0],
    roughness: record.roughness ?? 0.66,
    metallic: record.metallic ?? 0,
    emissive: record.emissive ?? 0,
  };
  poses.set(actor, value);
  return value;
}
export function socketPoint(prepared, socket) {
  if (!socket) return;
  const { mesh, palette } = prepared,
    k = socket.joint * 3,
    m = socket.joint * 12;
  const origin = mesh.rig.origins;
  const x = (origin?.[k] ?? 0) / 10000 + socket.x,
    y = (origin?.[k + 1] ?? 0) / 10000 + socket.y,
    z = (origin?.[k + 2] ?? 0) / 10000 + socket.z;
  return [m, m + 4, m + 8].map(
    (i) => palette[i] * x + palette[i + 1] * y + palette[i + 2] * z + palette[i + 3],
  );
}
const cpuStreams = new WeakMap();
function drawAttachments(g, prepared) {
  const { actor, record, palette } = prepared;
  if (!actor.gear || !record.sockets) return;
  for (const [key, layer] of [
    ['right', 1],
    ['left', 2],
    ['head', 6],
  ]) {
    const item = actor.gear[layer],
      socket = record.sockets[key];
    if (!item?.custom || !socket) continue;
    const pivot = socketPoint(prepared, socket),
      joint = socket.joint * 12;
    const point = ([x, y, z]) =>
      pivot.map((value, axis) => {
        const m = joint + axis * 4;
        return value + (x * palette[m] + y * palette[m + 1] + z * palette[m + 2]) / record.scale;
      });
    const tri = (a, b, c, color, material) => g.face(point(a), point(b), point(c), color, 1, material);
    drawHandOverride({ tri }, [0, 0, 0], item);
  }
}
// The CPU shadow / fallback pass writes to interleaved geometry immediately.
// Reuse point storage and a face-color table for every pose of this skin.
function cpuData(mesh, color, dye, main) {
  const {
    vertices,
    faces,
    rig: { texture, uv },
  } = mesh;
  let state = cpuStreams.get(mesh);
  if (!state) {
    state = {
      points: Array.from({ length: vertices.length / 3 }, () => [0, 0, 0, 0, 0, 0]),
      colors: new Uint32Array(faces.length / 4),
      rgba: texture ? decodeBytes(texture.rgba) : null,
    };
    cpuStreams.set(mesh, state);
  }
  if (state.color === color && state.dye === dye) return state;
  state.color = color;
  state.dye = dye;
  if (dye != null) color = 0xffffff;
  const { rgba } = state;
  for (let i = 0; i < faces.length; i += 4) {
    const a = faces[i],
      b = faces[i + 1],
      c = faces[i + 2],
      base = faces[i + 3];
    let pixel = -1;
    if (rgba && uv[a * 2] >= 0) {
      const U = (uv[a * 2] + uv[b * 2] + uv[c * 2]) / 196605,
        V = (uv[a * 2 + 1] + uv[b * 2 + 1] + uv[c * 2 + 1]) / 196605;
      pixel =
        4 * (Math.round(U * (texture.width - 1)) + Math.round(V * (texture.height - 1)) * texture.width);
    }
    const occlusion = mesh.rig.occlusion;
    const access = occlusion ? (occlusion[a] + occlusion[b] + occlusion[c]) / 765 : 1;
    const ch = (k, j) =>
      Math.round(
        ((((base >> k) & 255) * ((color >> k) & 255)) / 255) *
          (pixel < 0 ? 1 : rgba[pixel + j] / 255) *
          access,
      );
    const rgb = (ch(16, 0) << 16) | (ch(8, 1) << 8) | ch(0, 2);
    const mask = mesh.rig.dyeMask?.[i / 4];
    state.colors[i / 4] =
      mask === 2
        ? rgb
        : mask === 1
          ? dyePaint(rgb, dye)
          : dyePaint(rgb, dye, false, mesh.rig.surfaces?.[i / 4], main);
  }
  return state;
}
export function drawRig(g, prepared) {
  const { mesh, palette, color, material } = prepared;
  const { vertices, faces, rig } = mesh;
  const { joints, weights, normals } = rig;
  const { points, colors } = cpuData(mesh, color, prepared.dye, prepared.dyeSurface);
  const n = [0, 0, 0];
  for (let k = 0; k < vertices.length; k += 3) {
    const i = k / 3,
      p = points[i],
      x = vertices[k] / 10000,
      y = vertices[k + 1] / 10000,
      z = vertices[k + 2] / 10000;
    p[0] = p[1] = p[2] = n[0] = n[1] = n[2] = 0;
    for (let slot = i * 4; slot < i * 4 + 4; slot++) {
      if (!weights[slot]) continue;
      const weight = weights[slot] / 255;
      for (let j = 0; j < 3; j++) {
        const m = joints[slot] * 12 + j * 4;
        p[j] += weight * (x * palette[m] + y * palette[m + 1] + z * palette[m + 2] + palette[m + 3]);
        n[j] +=
          weight *
          (normals[k] * palette[m] + normals[k + 1] * palette[m + 1] + normals[k + 2] * palette[m + 2]);
      }
    }
    if (rig.surfaces || material === 26 || material === 27) {
      p[3] = (x + z * 0.67) * prepared.record.scale;
      p[4] = y * prepared.record.scale;
    }
    p[5] = packNormal(n[0], n[1], n[2]);
  }
  for (let i = 0; i < faces.length; i += 4)
    g.face(
      points[faces[i]],
      points[faces[i + 1]],
      points[faces[i + 2]],
      colors[i / 4],
      1,
      rig.surfaces?.[i / 4] ?? material,
    );
  drawAttachments(g, prepared);
}
