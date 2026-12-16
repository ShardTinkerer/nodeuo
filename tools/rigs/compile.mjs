import { render } from './subjects.mjs';
import { bind, fit } from './bind.mjs';
import { surface } from './surface.mjs';
import { ambientAccess } from './occlusion.mjs';
import { normalizeRigMesh } from '../../apps/client/src/shared/model-rig.js';

const clips = [
  ['idle', 3.3, 17],
  ['walk', 1.2, 13],
  ['run', 0.71, 13],
  ['attack', 0.83, 13],
  ['hit', 0.58, 9],
  ['cast', 1.34, 13],
  ['block', 0.68, 9],
  ['dodge', 0.72, 9],
  ['death', 1.12, 15],
];
const legs = new Set([
  'horse',
  'nightmare',
  'unicorn',
  'llama',
  'bull',
  'deer',
  'wolf',
  'bear',
  'cat',
  'goat',
  'sheep',
  'hound',
  'boar',
  'rabbit',
  'rat',
  'ostard',
  'scaled',
]);
const winged = new Set(['dragon', 'bird', 'bat', 'harpy', 'pterosaur', 'gargoyle', 'demon']);
const shell = new Set(['ant', 'spider', 'terathan', 'beetle', 'crab', 'scorpion']);
const floating = new Set(['wisp', 'slime', 'elemental', 'gazer', 'wraith', 'blades', 'tentacle']);
const hides = new Set([
  'dragon',
  'reptile',
  'serpent',
  'hydra',
  'dinosaur',
  'lizardman',
  'turtle',
  'pterosaur',
  'scaled',
]);
function limits(sites) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (const p of sites)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], p.pos[k]);
      hi[k] = Math.max(hi[k], p.pos[k]);
    }
  return { lo, hi };
}
function label(kind, pos, i, bounds) {
  if (!i) return 'Root';
  const [x, y, z] = pos.map((v, k) => (v - bounds.lo[k]) / (bounds.hi[k] - bounds.lo[k] || 1));
  const edge = Math.abs(x - 0.5),
    side = x < 0.5 ? 'L' : 'R';
  let name;
  if (winged.has(kind) && edge > 0.18) name = 'Wing ' + side;
  else if (floating.has(kind)) name = edge > 0.23 ? 'Orbit ' + side : 'Core';
  else if (legs.has(kind) || shell.has(kind)) {
    if (z > 0.74 && y > 0.37) name = 'Head';
    else if (z < 0.23 && y > 0.26) name = 'Tail';
    else if (y < 0.46 || (shell.has(kind) && edge > 0.2))
      name = (z > 0.5 ? 'Front ' : 'Rear ') + (y < 0.16 ? 'paw ' : 'leg ') + side;
    else name = 'Spine';
  } else if (y > 0.78) name = 'Head';
  else if (y < 0.35) name = (y < 0.13 ? 'Foot ' : 'Leg ') + side;
  else if (edge > 0.23) name = 'Arm ' + side;
  else name = 'Trunk';
  return name + ' ' + i;
}

// Bake the same posture library that drives distant figures. Root travel
// stays server-owned. A supported gait travels two tiles per complete cycle.
function pose(actor, rest, name, u, bounds) {
  const data = render(actor, name, u);
  if (data.length !== rest.length) throw Error('Pose changed topology: ' + name);
  const once = !['idle', 'run', 'walk', 'death'].includes(name);
  const wave = Math.sin(u * Math.PI * 2),
    pulse = Math.sin(u * Math.PI) ** 2;
  const h = Math.max(0.1, bounds.hi[1] - bounds.lo[1]);
  const quadruped = legs.has(actor.species);
  const fly = winged.has(actor.species);
  const upright = actor.humanoid || actor.species === 'humanoid' || actor.species === 'orc';
  const phase = u * 2 * Math.PI;
  const inhale = 0.8 * wave + 0.2 * Math.sin(2 * phase);
  const follow = Math.sin(phase - 0.68) + Math.sin(0.68);
  // Actions have a wind-up and recovery. Keep hands, jaw and wing tips
  // continuous when the source pose switches from resting to ready.
  const blend = once ? Math.min(1, Math.sin(Math.PI * u) * 2.5) : 1;
  for (let k = 0; k < rest.length; k += 9) {
    const height = Math.max(0, Math.min(1, (rest[k + 1] - bounds.lo[1]) / h));
    const front = (rest[k + 2] - bounds.lo[2]) / (bounds.hi[2] - bounds.lo[2] || 1);
    const bend = height * height * h;
    if (once) for (let d = 0; d < 3; d++) data[k + d] = rest[k + d] + (data[k + d] - rest[k + d]) * blend;
    switch (name) {
      case 'idle': {
        const chest = Math.max(0, 1 - Math.abs(height - 0.69) * 3.1);
        data[k + 1] += inhale * (bend * 0.005 + chest * h * 0.0055);
        data[k + 2] += inhale * chest * (front - 0.35) * h * 0.016;
        // A small weight shift leads the shoulders. The neck follows
        // after the sternum. Preserve the supporting feet and wing span.
        data[k] += (fly ? 0.004 : 0.008) * bend * follow;
        if (upright) {
          const turn = height * height * (height - 0.66) * 0.19 * wave;
          data[k] += rest[k + 2] * turn;
          data[k + 2] -= rest[k] * turn;
        }
        break;
      }
      case 'attack':
        data[k + 2] += pulse * bend * (quadruped ? 0.186 : 0.059);
        data[k + 1] -= pulse * front * height * h * (quadruped ? 0.119 : 0.027);
        break;
      case 'cast':
        data[k + 1] += pulse * height * h * 0.076;
        data[k + 2] -= pulse * bend * 0.072;
        break;
      case 'hit':
        data[k + 2] -= pulse * bend * 0.126;
        data[k] -= pulse * bend * 0.052;
        break;
      case 'dodge':
        data[k] += pulse * bend * 0.165;
        data[k + 1] -= pulse * height * h * 0.094;
        break;
      case 'block':
        data[k + 1] -= pulse * height * h * 0.132;
        data[k + 2] -= pulse * bend * 0.049;
        break;
      case 'run':
      case 'walk': {
        const speed = name === 'run' ? 1.5 : 1;
        data[k] += wave * bend * (quadruped ? 0.012 : 0.02) * speed;
        data[k + 1] += wave * wave * height * h * (quadruped ? 0.012 : 0.018) * speed;
        if (upright) {
          const counter = Math.max(-0.4, Math.min(0.4, (height - 0.57) * 2.5)) * height;
          data[k + 2] -= rest[k] * counter * Math.sin(phase - 0.27) * 0.27 * speed;
        }
        if (actor.species === 'larva' || actor.species === 'serpent') {
          data[k] += Math.sin(u * 2 * Math.PI + front * 6.28) * h * 0.08 * speed;
        }
      }
    }
  }
  return data;
}
function encode(name, seconds, frames, matrices) {
  let peak = 1;
  for (const m of matrices) for (const x of m) peak = Math.max(peak, Math.abs(x));
  peak = Math.ceil(peak * 1000) / 1000;
  const block = Buffer.alloc(matrices[0].length * frames * 2);
  let k = 0;
  for (const m of matrices)
    for (const x of m) {
      block.writeInt16LE(Math.round((x * 32767) / peak), k);
      k += 2;
    }
  return { name, seconds, frames, peak, data: block.toString('base64') };
}
export function compile(actor) {
  const rest = render(actor),
    { sites, vertices: corners, faces, scale, surfaces } = surface(rest);
  const bounds = limits(sites),
    kind = actor.species ?? 'person';
  const samples = [
    ['idle', 0.25],
    ['walk', 0.25],
    ['walk', 0.75],
    ['run', 0.5],
    ['run', 0.88],
    ['attack', 0.22],
    ['attack', 0.547],
    ['cast', 0.5],
    ['hit', 0.4],
    ['dodge', 0.5],
  ];
  const anchors = bind(
    sites,
    samples.map(([n, t]) => pose(actor, rest, n, t, bounds)),
    scale,
  );
  const vertices = [];
  const rig = {
    occlusion: ambientAccess(sites, corners, faces, bounds),
    // Keep eyes, horn, cloth and metal independent of the body material.
    // Only actor surfaces belong here, never terrain or water shader IDs.
    surfaces: surfaces.map((id) => ([1, 3, 15, 16, 17, 18, 26, 27].includes(id) ? id : 0)),
    bones: anchors.map((a, i) => label(kind, a.pos, i, bounds)),
    parents: anchors.map((a) => a.parent),
    origins: anchors.flatMap((a) => a.pos.map((t) => Math.round((t * 10000) / scale))),
    joints: [],
    weights: [],
    normals: [],
    uv: [],
    clips: [],
  };
  for (const { site, normal } of corners) {
    const p = sites[site];
    vertices.push(...p.pos.map((t) => Math.round((t * 10000) / scale)));
    rig.normals.push(...normal.map((t) => Math.round(t * 32767)));
    rig.uv.push(-1, -1);
    rig.joints.push(...p.ids);
    rig.weights.push(...p.weights);
  }
  for (const [name, seconds, frames] of clips) {
    const poses = [];
    for (let i = 0; i < frames; i++) {
      const frame = pose(actor, rest, name, i / (frames - 1), bounds);
      poses.push(fit(anchors, frame, scale));
    }
    if (['idle', 'walk', 'run'].includes(name)) poses[frames - 1] = poses[0];
    rig.clips.push(encode(name, seconds, frames, poses));
  }
  const mesh = normalizeRigMesh({ vertices, faces, rig });
  const material = hides.has(kind) ? 'scales' : legs.has(kind) ? 'fur' : 'plain';
  return { mesh, scale, material, base: rest.length / 27 };
}
