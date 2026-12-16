// Offline-only adaptations to the digest-pinned stock models. Player-supplied
// GLBs always pass through the normal unmodified Studio importer.
import { normalizeRigMesh, rigCost, MAX_RIG_BYTES } from '../apps/client/src/shared/model-rig.js';

function requireShape(ok) {
  if (!ok) throw Error('Unexpected shape in a pinned source');
}

// Antlers, helmets and the rogue's cloak are rigid children of animated
// joints. Make each rigid child an extra joint with an identity inverse
// bind. This retains its animated parent and local glTF transform.
function weightAccessories(doc, skin, view, append) {
  const loose = doc.nodes.filter((n) => n.mesh != null && n.skin == null);
  requireShape(loose.length >= 1 && loose.length <= 2);
  const bind = view(skin.inverseBindMatrices);
  const matrices = new Float32Array((skin.joints.length + loose.length) * 16);
  requireShape(bind.byteLength === 64 * skin.joints.length);
  new Uint8Array(matrices.buffer).set(bind);
  for (const piece of loose) {
    const index = doc.nodes.indexOf(piece);
    const parent = doc.nodes.find((n) => n.children?.includes(index));
    requireShape(/^(head|chest)$/i.test(parent?.name) && skin.joints.includes(doc.nodes.indexOf(parent)));
    const joint = skin.joints.length;
    for (let i = 0; i < 4; i++) matrices[16 * joint + 5 * i] = 1;
    skin.joints.push(index);
    for (const { attributes } of doc.meshes[piece.mesh].primitives) {
      const n = doc.accessors[attributes.POSITION].count;
      const indices = new Uint16Array(n * 4),
        weights = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        indices[4 * i] = joint;
        weights[4 * i] = 1;
      }
      attributes.JOINTS_0 = append(indices, 'VEC4', 5123, n);
      attributes.WEIGHTS_0 = append(weights, 'VEC4', 5126, n);
    }
    piece.skin = 0;
  }
  skin.inverseBindMatrices = append(matrices, 'MAT4', 5126, skin.joints.length);
}

export function adaptSource(input, profile) {
  if (!['knight', 'mage', 'rogue', 'stag', 'blob', 'imp'].includes(profile)) return input;
  const size = input.readUInt32LE(12);
  const doc = JSON.parse(input.subarray(20, 20 + size));
  const parts = [input.subarray(28 + size)];
  let length = parts[0].length;
  function view(i) {
    const a = doc.accessors[i],
      v = doc.bufferViews[a.bufferView];
    requireShape(!a.sparse && !v.byteStride && !a.byteOffset && a.type === 'MAT4');
    const start = v.byteOffset ?? 0;
    return parts[0].subarray(start, start + v.byteLength);
  }
  function append(array, type, componentType, count) {
    const bufferView = doc.bufferViews.length;
    doc.bufferViews.push({ buffer: 0, byteOffset: length, byteLength: array.byteLength });
    parts.push(Buffer.from(array.buffer));
    length += array.byteLength;
    return doc.accessors.push({ bufferView, type, componentType, count }) - 1;
  }
  const [skin, ...others] = doc.skins;
  if (others.length) {
    // Layered imp and slime use independent mesh nodes with identical skins.
    for (const s of others) {
      requireShape(
        String(s.joints) === String(skin.joints) &&
          view(s.inverseBindMatrices).equals(view(skin.inverseBindMatrices)),
      );
    }
    doc.skins = [skin];
    for (const n of doc.nodes) if (n.mesh != null) n.skin = 0;
  } else weightAccessories(doc, skin, view, append);
  doc.buffers[0].byteLength = length;
  const json = Buffer.from(JSON.stringify(doc));
  const aligned = Math.ceil(json.length / 4) * 4;
  const head = Buffer.alloc(28 + aligned, 32);
  input.copy(head, 0, 0, 20);
  head.writeUInt32LE(head.length + length, 8);
  head.writeUInt32LE(aligned, 12);
  json.copy(head, 20);
  head.writeUInt32LE(length, 20 + aligned);
  head.writeUInt32LE(0x004e4942, 24 + aligned);
  return Buffer.concat([head, ...parts]);
}

// The lightweight farm exports have idle and jump only. Bake gait and
// reaction curves offline so their CPU and GPU playback stay identical.
const tau = 2 * Math.PI;
function sample(clip, size, t) {
  const bytes = Buffer.from(clip.data, 'base64');
  const data = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
  const position = t * (clip.frames - 1),
    frame = Math.floor(position),
    a = position - frame;
  const from = frame * size,
    to = Math.min(frame + 1, clip.frames - 1) * size;
  return Float64Array.from(
    { length: size },
    (_, i) => ((data[from + i] * (1 - a) + data[to + i] * a) * clip.peak) / 32767,
  );
}
function point(pose, joint, coords, start = joint * 3) {
  return [0, 1, 2].map((row) => {
    const i = joint * 12 + row * 4;
    return (
      pose[i + 3] +
      (pose[i] * coords[start] + pose[i + 1] * coords[start + 1] + pose[i + 2] * coords[start + 2]) / 10000
    );
  });
}
function turn(pose, joint, axis, pivot, angle) {
  const i = joint * 12 + 4 * ((axis + 1) % 3),
    j = joint * 12 + 4 * ((axis + 2) % 3);
  const c = Math.cos(angle),
    s = Math.sin(angle);
  for (let k = 0; k < 4; k++) {
    const a = k === 3 ? pivot[(axis + 1) % 3] : 0,
      b = k === 3 ? pivot[(axis + 2) % 3] : 0;
    const x = pose[i + k] - a,
      y = pose[j + k] - b;
    pose[i + k] = a + x * c - y * s;
    pose[j + k] = b + x * s + y * c;
  }
}
function bake(mesh, source, name, seconds, edit, hold = false) {
  const bones = mesh.rig.bones;
  const size = 12 * bones.length,
    frames = 1 + Math.ceil(seconds * 18);
  const values = [];
  let peak = 0.00001;
  for (let f = 0; f < frames; f++) {
    const t = f / (frames - 1);
    const pose = sample(source, size, hold ? 0 : t);
    edit(pose, t);
    values.push(...pose);
    for (const v of pose) peak = Math.max(peak, Math.abs(v));
  }
  const bytes = Int16Array.from(values, (v) => Math.round((v * 32767) / peak));
  return { name, seconds, frames, peak, data: Buffer.from(bytes.buffer).toString('base64') };
}
function ground(mesh, pose) {
  const {
    rig: { joints, weights },
    vertices,
  } = mesh;
  let min = Infinity;
  for (let i = 0; i < vertices.length / 3; i++) {
    let y = 0;
    for (let k = 4 * i; k < 4 * i + 4; k++)
      if (weights[k]) y += (weights[k] * point(pose, joints[k], vertices, i * 3)[1]) / 255;
    min = Math.min(min, y);
  }
  for (let k = 7; k < pose.length; k += 12) pose[k] -= min;
}
function gait(mesh, idle, run) {
  const { bones, origins } = mesh.rig;
  return bake(
    mesh,
    idle,
    run ? 'Run · trot' : 'Walk · amble',
    run ? 0.54 : 0.92,
    (pose, t) => {
      const phase = t * tau,
        rise = (1 - Math.cos(phase * 2)) * (run ? 0.015 : 0.006);
      for (let j = 0; j < bones.length; j++) pose[j * 12 + 7] += rise;
      const pivot = (j) => point(pose, j, origins);
      for (const side of ['.R', '.L'])
        for (const pair of ['Front', 'Back']) {
          const upper = bones.indexOf(pair + 'UpLeg' + side),
            lower = bones.indexOf(pair + 'LowLeg' + side),
            hoof = bones.indexOf(pair + 'Foot' + side);
          requireShape(upper >= 0 && lower >= 0 && hoof >= 0);
          const hip = pivot(upper),
            knee = pivot(lower),
            foot = pivot(hoof);
          const angle = (a, b) => Math.atan2(b[2] - a[2], b[1] - a[1]);
          const distance = (a, b) => Math.hypot(a[1] - b[1], a[2] - b[2]);
          const u = distance(hip, knee),
            v = distance(knee, foot);
          const p =
            phase + (side === '.L' ? Math.PI : 0) + (pair === 'Back' ? (run ? Math.PI : Math.PI / 2) : 0);
          const height = (run ? 0.088 : 0.05) * Math.max(0, Math.sin(p)) ** 2;
          const goal = [foot[0], foot[1] + height - rise, foot[2] - (run ? 0.123 : 0.081) * Math.cos(p)];
          const reach = Math.min(u + v - 0.0001, Math.max(Math.abs(u - v) + 0.0001, distance(hip, goal)));
          const bend = Math.sign(Math.sin(angle(hip, knee) - angle(hip, foot))) || 1;
          const target =
            angle(hip, goal) +
            bend * Math.acos(Math.max(-1, Math.min(1, (u * u + reach * reach - v * v) / (2 * u * reach))));
          const joint = [hip[0], hip[1] + u * Math.cos(target), hip[2] + u * Math.sin(target)];
          turn(pose, upper, 0, hip, target - angle(hip, knee));
          turn(pose, lower, 0, knee, angle(joint, goal) - angle(knee, foot));
          for (let d = 0; d < 3; d++) {
            pose[lower * 12 + 3 + d * 4] += joint[d] - knee[d];
            pose[hoof * 12 + 3 + d * 4] += goal[d] - foot[d];
          }
        }
      const neck = pivot(bones.indexOf('Neck'));
      for (const bone of ['Head', 'Neck'])
        turn(pose, bones.indexOf(bone), 0, neck, Math.sin(2 * phase) * (run ? 0.074 : 0.036));
    },
    true,
  );
}
function fall(mesh, idle) {
  return bake(
    mesh,
    idle,
    'Death · collapse',
    0.94,
    (pose, t) => {
      const progress = t * t * (3 - 2 * t);
      for (let j = 0; j < mesh.rig.bones.length; j++)
        turn(pose, j, 2, [0, 0.3, 0], progress * Math.PI * 0.51);
      ground(mesh, pose);
    },
    true,
  );
}
function strike(mesh, idle, swim) {
  return bake(mesh, idle, swim ? 'Attack · breach' : 'Attack · butt', 0.72, (pose, t) => {
    const power = Math.sin(t * Math.PI) ** 2,
      forward = power * 0.12;
    const neck = mesh.rig.bones.indexOf('Neck');
    const joint = neck >= 0 ? point(pose, neck, mesh.rig.origins) : [0, 0.25, 0.06];
    for (const [j, key] of mesh.rig.bones.entries()) {
      if (swim || ['Neck', 'Head'].includes(key)) {
        turn(pose, j, 0, joint, power * (swim ? -0.43 : 0.58));
      }
      pose[j * 12 + 11] += forward;
      if (swim) pose[j * 12 + 7] += power * 0.15;
    }
  });
}

// Preserve each articulated eye. Reduce the exaggerated white eye sockets
// and replace only those two surfaces with a dark amber compound eye.
function carapace(mesh) {
  const {
    rig: { joints, weights, uv },
    vertices,
    faces,
  } = mesh;
  for (const eye of [14, 15]) {
    const indices = new Set();
    for (let i = 0; i < joints.length; i++)
      if (joints[i] === eye && weights[i] > 128) indices.add(Math.floor(i / 4));
    requireShape(indices.size > 10);
    for (let k = 0; k < 3; k++) {
      let total = 0;
      for (const i of indices) total += vertices[3 * i + k];
      const middle = total / indices.size;
      for (const i of indices) {
        const index = i * 3 + k;
        vertices[index] = Math.round(middle + (vertices[index] - middle) * 0.52);
      }
    }
    for (const i of indices) uv[2 * i] = uv[2 * i + 1] = -1;
    for (let i = 0; i < faces.length; i += 4) if (indices.has(faces[i])) faces[i + 3] = 0x974411;
  }
}
function variation(mesh, source, title, speed, height, angle) {
  return bake(mesh, source, title, source.seconds / speed, (pose, t) => {
    const swing = Math.sin(t * tau);
    for (let j = 0; j < mesh.rig.bones.length; j++) {
      turn(pose, j, 0, [0, 0.2, 0], angle * swing);
      pose[j * 12 + 7] += height * swing * swing;
    }
  });
}
// These pinned exports use separate, non-textured eye and pupil primitives.
// Shape them in bind space so their original weighted movement is retained.
function fitEyes(mesh, profile) {
  const { vertices, faces } = mesh;
  const snake = profile === 'snake',
    blob = profile === 'blob';
  const start = (snake ? 514 : blob ? 0 : 336) * 4;
  const count = snake ? 1032 : blob ? 344 : 688;
  const eyes = [new Set(), new Set()];
  for (let i = start; i < start + 4 * (count + (snake ? 72 : blob ? 24 : 48)); i += 4) {
    for (let k = i; k < i + 3; k++) {
      const v = faces[k];
      eyes[blob || vertices[3 * v] < 0 ? 0 : 1].add(v);
    }
    if (i < start + 4 * count) faces[i + 3] = blob ? 0x92c342 : snake ? 0xdb8530 : 0xea731c;
  }
  for (const eye of eyes) {
    if (!eye.size) continue;
    for (let d = 0; d < 3; d++) {
      const values = Array.from(eye, (v) => vertices[3 * v + d]);
      const center = (Math.min(...values) + Math.max(...values)) / 2;
      const factor = blob ? 0.49 : snake ? 0.62 : d === 2 ? 0.37 : 0.69;
      const shift = blob && d === 1 ? -660 : 0;
      for (const v of eye) {
        const index = v * 3 + d;
        vertices[index] = Math.round(center + (vertices[index] - center) * factor + shift);
      }
    }
  }
}
export function finishMotion(mesh, profile) {
  const clips = mesh.rig.clips;
  const [idle, walk] = clips;
  if (['imp', 'snake', 'blob'].includes(profile)) fitEyes(mesh, profile);
  if (['insect', 'beetle', 'scorpion'].includes(profile)) carapace(mesh);
  if (profile === 'farm') {
    mesh.rig.clips = [
      idle,
      gait(mesh, idle, false),
      gait(mesh, idle, true),
      strike(mesh, idle, false),
      fall(mesh, idle),
      walk,
    ];
  } else if (profile === 'dolphin') {
    idle.name = 'Idle · swim';
    mesh.rig.clips = [
      idle,
      variation(mesh, idle, 'Walk · swim', 1.33, 0.012, 0.02),
      variation(mesh, idle, 'Run · swift swim', 1.85, 0.034, 0.07),
      strike(mesh, idle, true),
      fall(mesh, idle),
    ];
  } else if (['spider', 'snake', 'imp', 'scorpion', 'blob'].includes(profile)) {
    if (profile === 'imp') {
      idle.name = 'Idle · hover';
      walk.name = 'Walk · flight';
      clips[2].name = 'Attack · headbutt';
      clips[5].name = 'Attack · punch';
    }
    if (profile === 'blob') clips[2].name = 'Attack · bite';
    if (profile === 'scorpion') clips[3].name = 'Death · sting';
    clips.splice(
      2,
      0,
      variation(mesh, walk, 'Run · ' + profile, 1.46, profile === 'snake' ? 0 : 0.023, 0.029),
    );
    if (profile === 'snake') clips.splice(4, 0, fall(mesh, idle));
  } else if (['insect', 'beetle'].includes(profile)) {
    clips[4].name = 'Death · ' + profile;
  }
  const normalized = normalizeRigMesh(mesh);
  if (rigCost(normalized) > MAX_RIG_BYTES) throw Error('Oversize baked model');
  return normalized;
}
