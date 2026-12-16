import { MODEL_MATERIALS, OUTFIT_LAYERS } from '../shared/model-catalogue.js';
import { dyePaint, multiplyColor } from './diorama-dye.js';

// Keep mesh arrays out of JSON pose keys, worker snapshots and the world.
// A normalized catalogue is immutable. New publications get a fresh cache.
const bindings = new WeakMap();
const prepared = new WeakMap();
const finishes = new WeakMap();
export function bindEquipment(actor, catalogue) {
  const outfits = actor.ghost || !actor.humanoid ? null : catalogue?.outfit;
  for (const layer of OUTFIT_LAYERS) {
    const item = actor.gear?.[layer];
    if (!item) continue;
    const record = outfits?.get(item.id);
    if (record) {
      if (!finishes.has(item)) finishes.set(item, { color: item.color, surface: item.surface });
      item.color =
        (item.hue & 0x3fff ? finishes.get(item).color : null) ?? parseInt(record.color.slice(1), 16);
      item.surface = MODEL_MATERIALS[record.material][0];
    } else if (finishes.has(item)) {
      const { color, surface } = finishes.get(item);
      if (color == null) delete item.color;
      else item.color = color;
      if (surface == null) delete item.surface;
      else item.surface = surface;
      finishes.delete(item);
    }
  }
  const slots = actor.ghost || !actor.humanoid ? null : catalogue?.equipment;
  for (const layer of [1, 2, 6]) {
    const item = actor.gear?.[layer];
    if (!item) continue;
    const record = slots?.get(item.id);
    if (!record) {
      if (bindings.delete(item)) delete item.custom;
      continue;
    }
    bindings.set(item, record);
    item.custom = true;
  }
}

function prepare(record) {
  const { mesh, yaw, scale, lift, anchorX = 0, anchorY = 0, anchorZ = 0 } = record;
  const c = Math.cos((yaw * Math.PI) / 180),
    s = Math.sin((yaw * Math.PI) / 180);
  const points = [],
    faces = [];
  // A file can contain many unused vertices. Only process referenced ones.
  const table = new Map();
  function point(index) {
    if (table.has(index)) return table.get(index);
    const i = index * 3;
    const x = (mesh.vertices[i] / 10000 - anchorX) * scale;
    const y = (mesh.vertices[i + 1] / 10000 - anchorY) * scale + lift;
    const z = (mesh.vertices[i + 2] / 10000 - anchorZ) * scale;
    table.set(index, points.length);
    return points.push([c * x + s * z, y, c * z - s * x]) - 1;
  }
  for (let i = 0; i < mesh.faces.length; i += 4) {
    const f = mesh.faces;
    faces.push([point(f[i]), point(f[i + 1]), point(f[i + 2]), f[i + 3]]);
  }
  const value = { points, faces, material: MODEL_MATERIALS[record.material][0] };
  prepared.set(record, value);
  return value;
}

function apply(r, palm, item, angle, scale) {
  const record = bindings.get(item);
  if (!record) return false;
  const { points, faces, material } = prepared.get(record) ?? prepare(record);
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const posed = points.map(([x, y, z]) => [
    palm[0] + x * scale,
    palm[1] + (y * c - z * s) * scale,
    palm[2] + (z * c + y * s) * scale,
  ]);
  const dye = item.hue & 0x3fff ? item.color : null;
  const base = parseInt(record.color.slice(1), 16);
  for (const [a, b, d, col] of faces) {
    const paint = dye == null ? multiplyColor(col, base) : dyePaint(col, dye, item.partialHue);
    r.tri(posed[a], posed[b], posed[d], paint, material);
  }
  return true;
}

export function drawHandOverride(r, palm, item, reach = 0, scale = 1) {
  return apply(r, palm, item, reach * 1.04, scale);
}
export function drawHeadOverride(r, hat) {
  return apply(r, [0, 1.65, 0], hat, 0, 1);
}
