import { MODEL_CREATURES, MODEL_MATERIALS } from '../shared/model-catalogue.js';
import { drawBestiary } from './diorama-bestiary.js';
import { rig, tint } from './diorama-craft.js';
import { prepareRig, drawRig } from './diorama-rig.js';
import { FLAG_PARTIAL_HUE } from '../shared/tiledata-flags.js';
import { dyePaint, liveDye, multiplyColor } from './diorama-dye.js';

const bronze = 0xb4894c,
  iron = 0x343e45,
  glow = 0x69e4cd;
function imported(r, mesh, color, material, dye, partial) {
  const { vertices, faces } = mesh;
  const points = [];
  for (let i = 0; i < vertices.length; i += 3)
    points.push([vertices[i] / 10000, vertices[i + 1] / 10000, vertices[i + 2] / 10000]);
  let last = -1,
    paint;
  for (let i = 0; i < faces.length; i += 4) {
    const base = faces[i + 3];
    if (last !== base) {
      paint = dye == null ? multiplyColor(base,color) : dyePaint(base,dye,partial);
      last = base;
    }
    r.tri(points[faces[i]], points[faces[i + 1]], points[faces[i + 2]], paint, material);
  }
}
function beacon({ taper, block }, c, m) {
  taper(0, 0, 0, 0.33, 0.33, 0.23, 0.23, 0.21, c, m, 8);
  taper(0, 0.21, 0, 0.144, 0.144, 0.083, 0.083, 1.9, c, m, 8);
  for (const h of [0.21, 0.38, 1.95, 2.1]) taper(0, h, 0, 0.17, 0.17, 0.17, 0.17, 0.055, bronze, 16, 8);
  taper(0, 2.12, 0, 0.21, 0.21, 0.37, 0.37, 0.12, iron, 16, 6);
  taper(0, 2.24, 0, 0.19, 0.19, 0.27, 0.27, 0.56, 0xffb75a, 1, 6);
  for (let i = 0; i < 6; i++)
    block(
      0.264 * Math.cos((i * Math.PI) / 3),
      2.22,
      0.264 * Math.sin((i * Math.PI) / 3),
      0.045,
      0.58,
      0.045,
      iron,
      16,
    );
  taper(0, 2.8, 0, 0.42, 0.42, 0.11, 0.11, 0.24, c, m, 6);
  taper(0, 3.04, 0, 0.09, 0.09, 0, 0, 0.19, bronze, 16, 6);
}
function shrine({ taper, link }, c, m) {
  taper(0, 0, 0, 0.59, 0.59, 0.52, 0.52, 0.14, c, m, 8);
  taper(0, 0.14, 0, 0.42, 0.42, 0.38, 0.38, 0.17, tint(c, 0.73), m, 4);
  taper(0, 0.31, 0, 0.32, 0.32, 0.23, 0.23, 1.98, c, m, 4);
  taper(0, 2.29, 0, 0.23, 0.23, 0, 0, 0.48, tint(c, 1.12), m, 4);
  for (const y of [0.31, 0.48, 2.21]) {
    const s = 0.351 - y * 0.045;
    taper(0, y, 0, s, s, s, s, 0.06, bronze, 16, 4);
  }
  for (const side of [-1, 1]) {
    const mark = (x, y) => [x, y, side * (0.35 - 0.045 * y)];
    const points = [
      mark(0, 0.73),
      mark(0.15, 1.37),
      mark(0, 1.81),
      mark(-0.15, 1.37),
      mark(0, 0.73),
      mark(0, 2.03),
    ];
    for (let i = 1; i < points.length; i++) link(points[i - 1], points[i], 0.023, 0.023, glow, 18, 4);
  }
}
function arch({ block, quad }, c, m) {
  for (const s of [-1, 1]) {
    block(1.39 * s, 0, 0, 0.62, 0.22, 0.85, tint(c, 0.8), m);
    block(1.39 * s, 0.22, 0, 0.43, 1.83, 0.56, c, m);
    block(1.39 * s, 2.05, 0, 0.56, 0.14, 0.72, tint(c, 1.08), m);
  }
  for (let i = 0; i < 13; i++) {
    const a = (i * Math.PI) / 13,
      b = ((i + 1) * Math.PI) / 13;
    const point = (angle, r, z) => [Math.cos(angle) * r, 2.19 + Math.sin(angle) * r, z];
    const front = (z) => [
      point(a, 1.16, z),
      point(b, 1.16, z),
      point(b, i === 6 ? 1.77 : 1.6, z),
      point(a, i === 6 ? 1.77 : 1.6, z),
    ];
    const p = front(i === 6 ? 0.37 : 0.295),
      q = front(i === 6 ? -0.37 : -0.295);
    const col = tint(c, i % 2 ? 0.93 : 1.07);
    quad(...p, col, m);
    quad(...q.reverse(), col, m);
    q.reverse();
    for (let j = 0; j < 4; j++) quad(p[j], p[(j + 1) % 4], q[(j + 1) % 4], q[j], col, m);
  }
}
function tower({ taper, block }, c, m) {
  taper(0, 0, 0, 1.75, 1.75, 1.48, 1.48, 0.65, tint(c, 0.73), m, 8);
  taper(0, 0.65, 0, 1.48, 1.48, 1.38, 1.38, 3.96, c, m, 8);
  taper(0, 4.61, 0, 1.38, 1.38, 1.76, 1.76, 0.46, tint(c, 0.86), m, 8);
  taper(0, 5.07, 0, 1.76, 1.76, 1.76, 1.76, 0.36, c, m, 8);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    block(1.45 * Math.sin(a), 5.43, 1.45 * Math.cos(a), 0.44, 0.52, 0.44, c, m);
  }
  for (const s of [-1, 1]) {
    block(0, 3, 1.31 * s, 0.19, 0.89, 0.075, 0xffc270, 9);
    block(1.31 * s, 3, 0, 0.075, 0.89, 0.19, 0xffc270, 9);
  }
  block(0, 0.16, 1.39, 1, 1.97, 0.24, 0x68452e, 3);
  for (const y of [0.38, 1.59]) block(0, y, 1.523, 1.02, 0.08, 0.04, iron, 16);
}
function sentinel({ block, taper, oval, link }, c, m, actor) {
  const phase = actor.stride ?? 0;
  for (const s of [-1, 1]) {
    const step = s * phase;
    block(0.205 * s, 0, step + 0.062, 0.31, 0.21, 0.46, iron, 16);
    link([0.205 * s, 0.12, step], [0.18 * s, 0.81, 0], 0.17, 0.125, c, m, 6);
    oval(0.205 * s, 0.49, 0.107 + step * 0.5, 0.135, 0.134, 0.119, bronze, 16, 5);
    oval(0.43 * s, 1.37, 0, 0.237, 0.21, 0.25, c, m, 6);
    link([0.444 * s, 1.36, 0], [0.54 * s, 0.86, -step], 0.124, 0.131, iron, 16, 6);
    block(0.54 * s, 0.72, -step, 0.26, 0.28, 0.31, c, m);
  }
  taper(0, 0.71, 0, 0.21, 0.16, 0.34, 0.23, 0.68, c, m, 6);
  block(0, 1, 0.19, 0.095, 0.33, 0.064, glow, 18);
  taper(0, 1.39, 0, 0.25, 0.19, 0.19, 0.155, 0.14, bronze, 16, 6);
  block(0, 1.53, 0, 0.34, 0.33, 0.32, iron, 16);
  block(0, 1.69, 0.164, 0.298, 0.05, 0.024, glow, 18);
  taper(0, 1.86, 0, 0.23, 0.23, 0.13, 0.12, 0.17, c, m, 6);
}
const shapes = { beacon, shrine, arch, sentinel, tower };
function sculpture(r, body, o, color, material) {
  // The mapped rig receives the actor's current animation sample, while
  // its mesh is emitted through the same studio transform as static shapes.
  const surface = (kind) => (kind === 1 || kind === 18 ? kind : material || kind);
  const emitter = {
    face: (a, b, c, paint, shade, kind) => r.tri(a, b, c, paint, surface(kind), shade),
    quad: (a, b, c, d, paint, shade, kind) => r.quad(a, b, c, d, paint, surface(kind), shade),
  };
  drawBestiary(emitter, { ...o, body, x: 0, y: 0, z: 0, dir: 4, color });
}
export function drawModel(g, record, o) {
  if (record.shape === 'glb' && record.mesh?.rig) return drawRig(g, prepareRig(record, o));
  const facing = record.kind === 'body' ? Math.PI - ((o.dir ?? 0) * Math.PI) / 4 : 0;
  const angle = facing + (record.yaw * Math.PI) / 180;
  const s = Math.sin(angle),
    c0 = Math.cos(angle);
  const x = (record.anchorX ?? 0) * record.scale;
  const z = (record.anchorZ ?? 0) * record.scale;
  const r = rig(
    g,
    o.x - x * c0 - z * s,
    o.y + record.lift - (record.anchorY ?? 0) * record.scale,
    o.z - z * c0 + x * s,
    angle,
    record.scale,
    !!MODEL_CREATURES[record.shape],
  );
  const dye = liveDye(record, o),
    c = dye ?? parseInt(record.color.slice(1), 16),
    m = MODEL_MATERIALS[record.material][0];
  const creature = MODEL_CREATURES[record.shape];
  if (creature) sculpture(r, creature[0], o, c, m);
  else if (record.shape === 'glb') imported(r, record.mesh, c, m, dye, !!(o.flags & FLAG_PARTIAL_HUE));
  else shapes[record.shape](r, c, m, o);
}
