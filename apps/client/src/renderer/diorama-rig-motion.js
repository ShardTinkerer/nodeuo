// Skin contacts run in the imported bind-space coordinates, after the clip
// blend but before the actor-to-world transform. Only complete chains qualify.
import { footHeight } from './diorama-footing.js';
const anatomy = new WeakMap();
export function jointCode(name) {
  return name
    .toLowerCase()
    .replace(/^mixamorig\d*[:_]?|^b_(?=.*_0\d+$)/, '')
    .replace(/_0\d+$/, '')
    .replace(/[^a-z0-9]/g, '')
    .replace(/^left(.+)/, '$1l')
    .replace(/^right(.+)/, '$1r')
    .replace(/^thigh|^upleg/, 'upperleg')
    .replace(/^calf|^shin/, 'lowerleg');
}
function bonesFor(rig) {
  if (anatomy.has(rig)) return anatomy.get(rig);
  const codes = rig.bones.map(jointCode),
    chains = [];
  if (rig.origins)
    for (const side of ['l', 'r']) {
      for (const [a, b, c, extra] of [
        ['upperleg', 'lowerleg', 'foot', 'toes'],
        ['upperleg', 'leg', 'foot', 'toebase'],
        ['leg01', 'leg02', 'foot01', 'foot02'],
        ['backupleg', 'backlowleg', 'backfoot'],
        ['frontupleg', 'frontlowleg', 'frontfoot'],
        // Quaternius animals bind the ankle and toe to separate IK joints.
        // Move both with the solved leg and use the distal tip for contact.
        ['backupperleg', 'backlowerleg', 'ikbackleg', 'ffb'],
        ['frontupperleg', 'frontlowerleg', 'ikfrontleg', 'ff'],
        ['upperarm', 'forearm', 'hand'],
      ]) {
        const joints = [a, b, c].map((name) => codes.indexOf(name + side));
        const paw = a === 'upperarm';
        if (joints.includes(-1) || (paw && !codes.includes('foot02' + side))) continue;
        const toe = extra ? codes.indexOf(extra + side) : -1;
        if (toe >= 0) joints.push(toe);
        chains.push(joints);
      }
    }
  const layer = codes
    .map((code, i) => (/leg|thigh|knee|shin|toe|foot|heel/.test(code) ? i : -1))
    .filter((i) => i >= 0);
  const result = {
    chains,
    layer,
    feet: codes
      .map((code, i) => (/^(?:front|rear)?(?:paw|leg|foot)[lr]\d+$/.test(code) ? i : -1))
      .filter((i) => i >= 0),
    codes,
    biped: chains.length === 2 && codes.includes('head') && codes.includes('hips'),
  };
  anatomy.set(rig, result);
  return result;
}
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, k = 1) => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = (a) => Math.sqrt(dot(a, a));
const unit = (a) => scale(a, 1 / Math.max(1e-8, length(a)));
export function skinOrigin(rig, palette, joint) {
  const offset = joint * 3,
    base = joint * 12;
  const x = rig.origins[offset] / 10000,
    y = rig.origins[offset + 1] / 10000,
    z = rig.origins[offset + 2] / 10000;
  return [base, base + 4, base + 8].map(
    (i) => palette[i] * x + palette[i + 1] * y + palette[i + 2] * z + palette[i + 3],
  );
}
function translate(palette, joint, v) {
  const base = joint * 12;
  for (let k = 0; k < 3; k++) palette[base + 4 * k + 3] += v[k];
}
// Shortest-arc rotation from the sampled limb to the solved direction.
function align(palette, joint, from, to, origin, target) {
  const a = unit(from),
    b = unit(to),
    axis = cross(a, b),
    d = 1 + dot(a, b);
  if (d < 1e-6) return;
  for (let i = joint * 12; i < joint * 12 + 4; i++) {
    let v = [palette[i], palette[i + 4], palette[i + 8]];
    const shift = i % 4 === 3;
    if (shift) v = minus(v, origin);
    const c = cross(axis, v);
    let next = add(add(v, c), cross(axis, c), 1 / d);
    if (shift) next = add(next, target);
    palette[i] = next[0];
    palette[i + 4] = next[1];
    palette[i + 8] = next[2];
  }
}
function solve(rig, palette, chain, foot, goal) {
  const hip = skinOrigin(rig, palette, chain[0]),
    knee = skinOrigin(rig, palette, chain[1]);
  const upper = minus(knee, hip),
    lower = minus(foot, knee),
    a = length(upper),
    b = length(lower);
  const reach = minus(goal, hip),
    axis = unit(reach);
  if (Math.min(a, b, length(reach)) < 1e-5) return;
  const distance = Math.max(Math.abs(a - b) + 1e-6, Math.min(a + b - 1e-6, length(reach)));
  const along = (a * a + distance * distance - b * b) / (2 * distance);
  const pole = minus(upper, scale(axis, dot(upper, axis)));
  if (length(pole) < 1e-5) return;
  const target = add(hip, axis, distance);
  const bend = add(add(hip, axis, along), unit(pole), Math.sqrt(Math.max(0, a * a - along * along)));
  align(palette, chain[0], upper, minus(bend, hip), hip, hip);
  align(palette, chain[1], lower, minus(target, bend), knee, bend);
  for (let i = 2; i < chain.length; i++) translate(palette, chain[i], minus(target, foot));
}

export function runningLegs(rig, sample, palette, clip, phase) {
  const body = bonesFor(rig);
  if (!body.biped || !clip) return;
  const legs = new Float32Array(palette.length);
  sample(clip, phase, legs);
  for (const joint of body.layer) palette.set(legs.subarray(joint * 12, joint * 12 + 12), joint * 12);
}
const floors = new WeakMap();
function lowest(rig, clip, chains, sample) {
  if (floors.has(clip)) return floors.get(clip);
  const p = new Float32Array(rig.bones.length * 12);
  const heights = chains.map(() => Infinity);
  const traces = chains.map(() => []);
  for (let j = 0; j < clip.frames; j++) {
    sample(clip, j / (clip.frames - 1), p);
    for (let i = 0; i < chains.length; i++) {
      const toe = chains[i].at(-1);
      const position = skinOrigin(rig, p, toe);
      traces[i].push(position);
      const h = position[1];
      if (h < heights[i]) heights[i] = h;
    }
  }
  // Estimate stride from the median speed of a planted toe in bind-space
  // units per loop. Ignore lifted paws, pauses and end-of-cycle resets.
  const velocities = [];
  traces.forEach((trace, n) => {
    // Dino forelimbs share quadruped labels but never approach the floor.
    if (heights[n] > 0.105) return;
    for (let i = 1; i < trace.length; i++) {
      const speed = (trace[i - 1][2] - trace[i][2]) * (trace.length - 1);
      if (speed > 0.065 && trace[i][1] - heights[n] < 0.023) velocities.push(speed);
    }
  });
  velocities.sort((a, b) => a - b);
  const result = { heights, speed: velocities[velocities.length >> 1] };
  floors.set(clip, result);
  return result;
}
export function travelLength(rig, clip, sample, size, running) {
  const { chains } = bonesFor(rig);
  const speed = clip && chains.length ? lowest(rig, clip, chains, sample).speed : null;
  const pace = running
    ? Math.max(0.65, Math.min(1.48, speed ?? 0.94))
    : Math.max(0.37, Math.min(0.98, speed ?? 0.68));
  return Math.max(0.25, Math.min(8, size * pace));
}
export function lockFeet(rig, clip, actor, state, palette, sample, size, yaw) {
  const { chains } = bonesFor(rig);
  if (!chains.length) return;
  const { heights } = lowest(rig, clip, chains, sample);
  if (state.groundClip !== clip || state.heading !== actor.dir || state.travel > 0.6) {
    state.groundClip = clip;
    state.heading = actor.dir;
    state.contacts = [];
    state.prevZ = [];
  }
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  for (let i = 0; i < chains.length; i++) {
    if (heights[i] > 0.105) continue;
    const chain = chains[i],
      foot = skinOrigin(rig, palette, chain[2]);
    const tip = chain.length === 4 ? skinOrigin(rig, palette, chain[3]) : foot;
    const clearance = tip[1] - heights[i];
    const previousZ = state.prevZ[i];
    state.prevZ[i] = tip[2];
    if (clearance > 0.028) {
      state.contacts[i] = null;
      continue;
    }
    const weight = Math.min(1, Math.max(0, (0.028 - clearance) / 0.014));
    // Let the foot reach forward until the backswing. Locking a low
    // swinging toe too soon would drag the hind leg under the torso.
    if (!state.contacts[i] && previousZ != null && tip[2] > previousZ) continue;
    // Keep an anchor in the actor's current world frame during stance.
    const x = actor.trackX ?? actor.x,
      z = actor.trackZ ?? actor.z;
    const anchor = (state.contacts[i] ??= {
      x: x + (tip[0] * c + tip[2] * s) * size,
      z: z + (tip[2] * c - tip[0] * s) * size,
    });
    const dx = (anchor.x - x) / size,
      dz = (anchor.z - z) / size;
    const floor = footHeight(
      actor,
      (dx * c - dz * s) * size,
      (dz * c + dx * s) * size,
      yaw,
      (actor.grade ?? 0) * tip[2] * size,
    );
    const target = [
      dx * c - dz * s + foot[0] - tip[0],
      foot[1] + Math.min(0.048, Math.max(-0.048, floor / size)),
      dz * c + dx * s + foot[2] - tip[2],
    ];
    const delta = minus(target, foot);
    // Badly scaled or mirrored exports should never dislocate a limb.
    const fraction = weight * Math.min(1, 0.1 / Math.max(0.0001, length(delta)));
    if (fraction * length(delta) > 0.00005) solve(rig, palette, chain, foot, add(foot, delta, fraction));
  }
}
// Imported chains can be solved even at rest. Native skins use a cloud
// of skinning anchors instead of a single parent chain per paw. Offset
// those anchors by their own surface samples, fading up to the shoulder.
export function groundRig(rig, actor, record, palette, yaw) {
  if (!actor.footing || !rig.origins || actor.fall != null || actor.rigLod) return;
  const { feet, chains } = bonesFor(rig);
  const size = record.scale;
  if (record.nativeSkin) {
    for (const joint of feet) {
      const tip = skinOrigin(rig, palette, joint);
      const support = Math.max(0, Math.min(1, 1.31 - tip[1] * size * 2.9));
      if (!support) continue;
      const offset = footHeight(actor, tip[0] * size, tip[2] * size, yaw, 0, Math.min(0.152, 0.12 * size));
      palette[joint * 12 + 7] += (offset * support) / size;
    }
  } else if (record.footLock !== false) {
    for (const chain of chains) {
      const tip = skinOrigin(rig, palette, chain.at(-1));
      if (tip[1] > 0.109) continue;
      const delta = footHeight(
        actor,
        (tip[0] - (record.anchorX ?? 0)) * size,
        (tip[2] - (record.anchorZ ?? 0)) * size,
        yaw,
        0,
        Math.min(0.146, 0.071 * size),
      );
      if (Math.abs(delta) < 0.001) continue;
      const foot = skinOrigin(rig, palette, chain[2]);
      solve(rig, palette, chain, foot, [foot[0], foot[1] + delta / size, foot[2]]);
    }
  }
}
export function supportCount(rig) {
  return bonesFor(rig).chains.length;
}

// Old starter assets predate embedded joint parents. Connect only recognized
// chains on these assets. New imports carry the exact skin hierarchy.
export function jointLinks(rig) {
  if (rig.parents) return rig.parents;
  const { codes, chains } = bonesFor(rig);
  const parents = codes.map(() => -1);
  for (const chain of chains) for (let k = 1; k < chain.length; k++) parents[chain[k]] = chain[k - 1];
  const trace = (...keys) => {
    let parent = -1;
    for (const key of keys) {
      const joint = codes.indexOf(key);
      if (joint < 0) continue;
      if (parent >= 0) parents[joint] = parent;
      parent = joint;
    }
  };
  trace('root', 'hips', 'spine', 'chest', 'neck', 'head');
  for (const side of ['l', 'r']) {
    trace('chest', 'upperarm' + side, 'lowerarm' + side, 'wrist' + side, 'hand' + side, 'handslot' + side);
    trace('hips', 'upperleg' + side);
  }
  return parents;
}

// A rig may ship with locomotion only. Pose its own joints during a received
// action, using the authored baseline pose rather than substituting a body.
export function proceduralResponse(rig, palette, action, t, serial) {
  if (!rig.origins || t <= 0 || t >= 1) return false;
  const { codes, chains, biped } = bonesFor(rig);
  const head = codes.indexOf('head'),
    neck = codes.indexOf('neck');
  if (head < 0 || !['attack', 'block', 'hit', 'dodge', 'cast'].includes(action)) return false;
  const pulse = Math.sin(Math.PI * t),
    side = serial & 1 ? 1 : -1;
  const forward =
    t < 0.24 ? -Math.sin((t * Math.PI) / 0.24) * 0.34 : Math.sin((Math.PI * (t - 0.24)) / 0.76) ** 2;
  const strike = action === 'attack' ? forward : action === 'hit' ? -0.68 * pulse : 0;
  const dodge = action === 'dodge' ? pulse * side : 0,
    guard = action === 'block' ? pulse : 0;
  const cast = action === 'cast' ? pulse : 0;
  const pivot = skinOrigin(rig, palette, neck >= 0 ? neck : head);
  const pitch = 0.46 * strike - 0.22 * cast + 0.14 * guard;
  const c = Math.cos(pitch),
    s = Math.sin(pitch);
  for (let i = 0; i < codes.length; i++) {
    const key = codes[i];
    const skull = i === head || i === neck || /jaw|snout|ear|eye/.test(key);
    const front = /arm|hand|wrist|shoulder|front/.test(key);
    const support = /leg|knee|foot|toe/.test(key) && !front;
    const tail = key.startsWith('tail');
    const weight = skull ? 1 : tail ? -0.16 : support ? 0 : front ? 0.82 : 0.48;
    if (skull) {
      for (let j = i * 12; j < i * 12 + 4; j++) {
        const w = j % 4 === 3 ? 1 : 0;
        const y = palette[j + 4] - w * pivot[1],
          z = palette[j + 8] - w * pivot[2];
        palette[j + 4] = c * y - s * z + w * pivot[1];
        palette[j + 8] = s * y + c * z + w * pivot[2];
      }
    }
    const paw =
      front && chains.length === 4 ? Math.max(0, strike) * (key.includes('hand') ? 0.158 : 0.087) : 0;
    const raise = front && biped ? (/hand|wrist/.test(key) ? 0.18 : 0.075) * (guard + cast) : 0;
    const sway = tail ? side * Math.sin(t * 2 * Math.PI) * pulse * 0.082 : weight * dodge * 0.15;
    const dip = weight * (-Math.abs(strike) * 0.041 - guard * 0.04 - Math.abs(dodge) * 0.08 + cast * 0.024);
    translate(palette, i, [sway, paw + raise + dip, weight * (0.146 * strike - 0.018 * guard)]);
  }
  return true;
}
