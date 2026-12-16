import { MODEL_MATERIALS } from '../shared/model-catalogue.js';
import { decodeBytes } from '../shared/model-rig.js';
import { packNormal } from './diorama-normal.js';
import { drawHandOverride } from './diorama-hand-model.js';

const hints = {
  idle: /^idle$|^stand$/i,
  walk: /^walk/i,
  run: /^run/i,
  attack: /attack|slash|bite|claw|punch/i,
  archery: /shoot|archery|ranged.*attack/i,
  cast: /spellcast|^cast|magic/i,
  hit: /^hit|hurt|injured|damage/i,
  death: /^death|die/i,
};
export function defaultMotion(clips) {
  const values = {};
  for (const [name, rx] of Object.entries(hints)) {
    const index = clips.findIndex((clip) => rx.test(clip.name));
    if (index >= 0) values[name] = index;
  }
  if (values.idle == null && clips.length)
    values.idle = Math.max(
      0,
      clips.findIndex((c) => /idle|stand|survey|rest/i.test(c.name)),
    );
  return values;
}
const motions = new WeakMap(),
  streams = new WeakMap(),
  transitions = new WeakMap(),
  poses = new WeakMap();
function matchingClips(record) {
  const rig = record.mesh.rig;
  let motion = motions.get(rig);
  if (!motion) {
    motion = defaultMotion(rig.clips);
    motions.set(rig, motion);
  }
  return motion;
}
export function deathClip(record) {
  return record.motion?.death ?? matchingClips(record).death;
}
function selectMotion(record, actor) {
  const motion = matchingClips(record);
  const action =
    actor.action || (actor.stride || actor.lift ? (actor.run || actor.running ? 'run' : 'walk') : 'idle');
  const at = (name) => record.motion?.[name] ?? motion[name];
  const clip =
    actor.previewClip ??
    at(action) ??
    (action === 'run' ? at('walk') : action === 'archery' ? at('attack') : null);
  return { index: clip ?? at('idle') ?? 0, missing: clip == null && !!actor.action };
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
function blend(record, actor, index, now, palette) {
  if (!actor.serial || actor.previewClip != null || record.blend === 0) return;
  let states = transitions.get(record);
  if (!states) {
    states = new Map();
    transitions.set(record, states);
  }
  let state = states.get(actor.serial);
  if (!state || now < state.time || now - state.time > 500) {
    if (states.size >= 96) states.delete(states.keys().next().value);
    states.set(actor.serial, { index, time: now, current: palette.slice() });
    return;
  }
  if (index !== state.index) {
    state.previous = state.current.slice();
    state.changed = now;
    state.index = index;
  }
  if (state.previous) {
    const t = Math.min(1, (now - state.changed) / ((record.blend ?? 0.13) * 1000));
    const k = t * t * (3 - 2 * t);
    for (let i = 0; i < palette.length; i++) palette[i] = palette[i] * k + state.previous[i] * (1 - k);
    if (k === 1) state.previous = null;
  }
  state.current.set(palette);
  state.time = now;
}
export function prepareRig(record, actor, nowMs = actor.rigTime ?? 0) {
  const mesh = record.mesh,
    rig = mesh.rig;
  const death = actor.fall != null ? deathClip(record) : undefined;
  const selected = selectMotion(record, actor);
  const index = death ?? selected.index,
    clip = rig.clips[index] ?? rig.clips[0];
  // Keep the baseline clip running when an imported animal has no
  // corresponding action. A short lean follows only confirmed poses.
  const progress = Math.min(1, Math.max(0, (actor.frame ?? 0) / Math.max(1, (actor.frames ?? 1) - 1)));
  const lean =
    death == null && selected.missing
      ? Math.sin(progress * Math.PI) *
        (actor.action === 'hit'
          ? -0.14
          : actor.action === 'attack'
            ? 0.165
            : actor.action === 'dodge'
              ? -0.09
              : 0)
      : 0;
  const phase =
    death != null
      ? actor.fall
      : (actor.previewU ??
        (!selected.missing &&
        actor.action &&
        actor.frames > 1 &&
        !['walk', 'run', 'idle'].includes(actor.action)
          ? (actor.frame ?? 0) / (actor.frames - 1)
          : ((nowMs * 0.001 * (record.speed ?? 1)) / clip.seconds + (actor.serial ?? 0) * 0.073) % 1));
  const prior = poses.get(actor);
  if (
    prior?.record === record &&
    prior.time === nowMs &&
    prior.index === index &&
    prior.lean === lean &&
    prior.phase === phase &&
    prior.x === actor.x &&
    prior.y === actor.y &&
    prior.z === actor.z &&
    prior.dir === actor.dir &&
    prior.turn === actor.turn
  )
    return prior;
  const palette = new Float32Array(rig.bones.length * 12);
  sample(clip, phase, palette);
  if (death == null) blend(record, actor, index, nowMs, palette);
  const a = Math.PI - ((actor.dir ?? 4) * Math.PI) / 4 + (record.yaw * Math.PI) / 180 + (actor.turn ?? 0);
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
    index,
    phase,
    x: actor.x,
    y: actor.y,
    z: actor.z,
    dir: actor.dir,
    turn: actor.turn,
    time: nowMs,
    key: record.asset ?? String(record.id),
    clip: clip.name,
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
function cpuData(mesh, color) {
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
  if (state.color === color) return state;
  state.color = color;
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
    const ch = (k, j) =>
      Math.round(
        ((((base >> k) & 255) * ((color >> k) & 255)) / 255) * (pixel < 0 ? 1 : rgba[pixel + j] / 255),
      );
    state.colors[i / 4] = (ch(16, 0) << 16) | (ch(8, 1) << 8) | ch(0, 2);
  }
  return state;
}
export function drawRig(g, prepared) {
  const { mesh, palette, color, material } = prepared;
  const { vertices, faces, rig } = mesh;
  const { joints, weights, normals } = rig;
  const { points, colors } = cpuData(mesh, color);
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
    if (material === 26 || material === 27) {
      p[3] = (x + z * 0.67) * prepared.record.scale;
      p[4] = y * prepared.record.scale;
    }
    p[5] = packNormal(n[0], n[1], n[2]);
  }
  for (let i = 0; i < faces.length; i += 4)
    g.face(points[faces[i]], points[faces[i + 1]], points[faces[i + 2]], colors[i / 4], 1, material);
  drawAttachments(g, prepared);
}
