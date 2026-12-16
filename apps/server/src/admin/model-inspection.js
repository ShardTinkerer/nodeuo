import {
  modelKey,
  normalizeCatalogue,
  catalogueCost,
  MAX_MODEL_BYTES,
} from '../../../client/src/shared/model-catalogue.js';
import { anatomyRecords } from '../../../client/src/shared/anatomy-pack.js';
import { family } from '../../../client/src/renderer/diorama-species.js';
import { prepareRig, socketPoint, drawRig } from '../../../client/src/renderer/diorama-rig.js';
import { STRIDE, createGeometry } from '../../../client/src/renderer/diorama-geometry.js';
import { scanPose } from './model-motion-graph.js';

export function groupFor(record, by) {
  if (by === 'pack') return record.pack;
  if (by === 'material') return record.material;
  if (by === 'shape') return record.shape;
  if (by === 'family')
    return record.kind === 'body'
      ? record.variant === 'species'
        ? record.match
        : family(record.id, undefined, record.variant === 'definition' ? record.match : undefined)
      : (record.variant ?? record.shape);
  return null;
}
export function batchFinish(catalogue, keys, material) {
  const selected = new Set(keys);
  let changed = 0;
  const next = normalizeCatalogue({
    ...catalogue,
    entries: catalogue.entries.map((item) => {
      if (!selected.has(modelKey(item)) || item.material === material) return item;
      changed++;
      return { ...item, material };
    }),
  });
  if (!changed) throw Error('Choose a different finish for at least one mapping.');
  const { bytes } = catalogueCost(next);
  if (bytes > MAX_MODEL_BYTES) throw Error('Catalogue size limit reached.');
  return { next, changed, bytes };
}
export function inventoryReport(data, stock) {
  const active = new Set(data.entries.map(modelKey));
  const rows = [];
  const sources = [
    [data.entries, 'Published'],
    [stock?.entries ?? [], 'Bundled'],
  ];
  for (const [entries, source] of sources)
    for (const e of entries) {
      if (source === 'Bundled' && active.has(modelKey(e))) continue;
      const triangles = e.faceCount ?? (e.mesh?.faces?.length ?? 0) / 4;
      const notes = [];
      if (e.pack && data.disabledPacks?.includes(e.pack)) notes.push('Disabled pack');
      if (e.lift < -0.035) notes.push('Low pivot');
      if (e.scale > 3.5) notes.push('Large scale');
      if (e.kind === 'body' && e.shape === 'glb' && !e.mesh?.rig && !e.asset) notes.push('Rigid body');
      if (triangles >= 2200) notes.push('High detail');
      if (e.kind === 'body' && e.asset && !Object.keys(e.sockets ?? {}).length)
        notes.push('No authored sockets');
      rows.push({ key: modelKey(e), source, triangles, notes });
    }
  // A native anatomy key can distinguish several skins sharing a body and
  // species. Keep the full key and avoid fetching hundreds of meshes here.
  if (stock?.anatomy)
    for (const { record, key } of anatomyRecords(stock.anatomy)) {
      if (active.has(modelKey(record))) continue;
      const triangles = record.faceCount ?? 0;
      const notes = triangles >= 2200 ? ['High detail'] : [];
      rows.push({ key: 'skin/' + key, source: 'Native', triangles, notes });
    }
  return rows.sort((a, b) => b.notes.length - a.notes.length || b.triangles - a.triangles);
}

// Look for a hand socket buried in the inner torso or a held object that
// travels below the ground. This is a conservative screening approximation,
// not a physical collision verdict for an arbitrary creature.
export function checkFit(data, anchors) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < data.length; i += STRIDE)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], data[i + k]);
      hi[k] = Math.max(hi[k], data[i + k]);
    }
  const flags = [];
  for (const [name, v] of Object.entries(anchors)) {
    if (!v || !v.every(Number.isFinite)) throw Error('Invalid attachment transform.');
    if (v[1] < -0.035) flags.push(name + ' below floor');
    const u = v.map((n, k) => (n - lo[k]) / Math.max(0.0001, hi[k] - lo[k]));
    if (
      name !== 'head' &&
      u[1] > 0.33 &&
      u[1] < 0.81 &&
      Math.abs(u[0] - 0.5) < 0.115 &&
      Math.abs(u[2] - 0.5) < 0.21
    )
      flags.push(name + ' near torso');
  }
  return flags;
}
export async function inspectClips(record, signal, progress) {
  const clips = record.mesh?.rig?.clips ?? [];
  const rows = [],
    g = createGeometry(6000);
  for (let index = 0; index < clips.length; index++) {
    if (signal.aborted) return [];
    const clip = clips[index];
    const scan = scanPose(record, index);
    const flags = new Set();
    if (scan.depth > 0.035) flags.add('Below floor');
    if (scan.worst > Math.max(0.55, scan.height * 0.6)) flags.add('Large joint step');
    if (clip.loop && scan.wrap > 0.18) flags.add('Loop seam');
    if (record.sockets)
      for (let frame = 0; frame < clip.frames; frame++) {
        const p = prepareRig(record, {
          x: 0,
          y: 0,
          z: 0,
          dir: 4,
          previewClip: index,
          previewU: frame / Math.max(1, clip.frames - 1),
        });
        g.reset();
        drawRig(g, p);
        const anchors = Object.fromEntries(
          Object.entries(record.sockets).map(([k, s]) => [k, socketPoint(p, s)]),
        );
        for (const flag of checkFit(g.finish().data, anchors)) flags.add(flag);
      }
    rows.push({ name: clip.name, ...scan, flags: [...flags] });
    progress(index + 1, clips.length);
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return rows;
}
