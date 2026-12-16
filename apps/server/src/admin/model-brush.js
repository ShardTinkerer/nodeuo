import { encodeBytes, decodeBytes } from '../../../client/src/shared/model-rig.js';
import { skinOrigin, jointLinks } from '../../../client/src/renderer/diorama-rig-motion.js';

// Rotate one sampled pose, or a smooth neighbourhood of poses. The packed
// stream stores skin matrices, so descendants must orbit the same pivot.
export function bendClip(rig, index, phase, joint, axis, degrees, radius) {
  const clips = rig.clips.slice(),
    clip = clips[index];
  const raw = new Int16Array(decodeBytes(clip.data).buffer);
  const values = Float32Array.from(raw, (n) => (n * clip.peak) / 32767);
  const parents = jointLinks(rig);
  const descendants = rig.bones.map((_, b) => {
    for (let i = 0; i < parents.length && b >= 0; i++, b = parents[b]) if (b === joint) return true;
    return false;
  });
  const a = (axis + 1) % 3,
    b = (axis + 2) % 3;
  const centre = Math.round(phase * (clip.frames - 1)),
    stride = 12 * parents.length;
  for (let i = 0; i < clip.frames; i++) {
    const distance = Math.abs(i - centre);
    if (distance > radius) continue;
    const theta = ((degrees * Math.PI) / 180) * (0.5 + 0.5 * Math.cos((Math.PI * distance) / (radius + 1)));
    const si = Math.sin(theta),
      co = Math.cos(theta);
    const frame = values.subarray(i * stride, (i + 1) * stride),
      pivot = rig.origins ? skinOrigin(rig, frame, joint) : [3, 7, 11].map((k) => frame[joint * 12 + k]);
    descendants.forEach((affected, k) => {
      if (!affected) return;
      for (let j = 0; j < 4; j++) {
        const u = k * 12 + 4 * a + j,
          v = k * 12 + 4 * b + j;
        const x = j === 3 ? pivot[a] : 0,
          y = j === 3 ? pivot[b] : 0;
        const first = frame[u] - x,
          second = frame[v] - y;
        frame[u] = first * co - second * si + x;
        frame[v] = first * si + second * co + y;
      }
    });
  }
  let peak = clip.peak;
  for (const n of values) peak = Math.max(peak, Math.abs(n));
  if (!Number.isFinite(peak) || peak > 128) throw Error('Pose exceeds rig bounds.');
  clips[index] = {
    ...clip,
    peak,
    data: encodeBytes(Int16Array.from(values, (n) => Math.round((n * 32767) / peak))),
  };
  return { ...rig, clips };
}

export function projectPoint(camera, point) {
  const { basis, eye, lens, width, height } = camera;
  const dot = (k) =>
    (point[0] - eye[0]) * basis[k] + (point[1] - eye[1]) * basis[k + 1] + (point[2] - eye[2]) * basis[k + 2];
  const d = dot(6);
  return [width * 0.5 * (1 + (dot(0) * lens[0]) / d), height * 0.5 * (1 - (dot(3) * lens[1]) / d), d];
}

// A small depth buffer for the brush only. Perspective-correct reciprocal
// depth avoids dyeing a second limb behind the visible one.
export function paintFaces(triangles, x, y, radius) {
  const w = 2 * radius + 1,
    depth = new Float32Array(w * w),
    ids = new Int32Array(w * w).fill(-1);
  triangles.forEach(([a, b, c], i) => {
    if (Math.min(a[2], b[2], c[2]) < 0.05) return;
    const minX = Math.max(-radius, Math.floor(Math.min(a[0], b[0], c[0]) - x));
    const maxX = Math.min(radius, Math.ceil(Math.max(a[0], b[0], c[0]) - x));
    const minY = Math.max(-radius, Math.floor(Math.min(a[1], b[1], c[1]) - y));
    const maxY = Math.min(radius, Math.ceil(Math.max(a[1], b[1], c[1]) - y));
    if (minX > maxX || minY > maxY) return;
    const u = b[0] - a[0],
      v = b[1] - a[1],
      s = c[0] - a[0],
      t = c[1] - a[1],
      den = u * t - s * v;
    if (Math.abs(den) < 1e-6) return;
    for (let j = minY; j <= maxY; j++)
      for (let k = minX; k <= maxX; k++) {
        if (j * j + k * k > radius * radius) continue;
        const dx = x + k - a[0],
          dy = y + j - a[1],
          l = (dx * t - dy * s) / den,
          m = (dy * u - dx * v) / den;
        if (l < 0 || m < 0 || m + l > 1) continue;
        const at = (j + radius) * w + k + radius,
          z = (1 - l - m) / a[2] + l / b[2] + m / c[2];
        if (z > depth[at]) {
          depth[at] = z;
          ids[at] = i;
        }
      }
  });
  const hits = new Set(ids);
  hits.delete(-1);
  return hits;
}

// Project a screen displacement into the local basis of a socket joint.
export function dragSocket(socket, palette, fit, cam, depth, dx, dy) {
  const m = socket.joint * 12;
  const delta = [0, 1, 2].map(
    (i) =>
      (2 *
        depth *
        ((cam.basis[i] * dx) / cam.width / cam.lens[0] -
          (cam.basis[3 + i] * dy) / cam.height / cam.lens[1])) /
      fit,
  );
  const out = { ...socket };
  for (let i = 0; i < 3; i++) {
    const u = palette[m + i],
      v = palette[m + 4 + i],
      w = palette[m + 8 + i],
      k = 'xyz'[i];
    const d = (delta[0] * u + delta[1] * v + delta[2] * w) / Math.max(1e-6, u * u + v * v + w * w);
    out[k] = Math.max(-1, Math.min(1, out[k] + d));
  }
  return out;
}
