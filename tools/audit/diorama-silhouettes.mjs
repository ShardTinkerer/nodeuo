// Offline catalogue audit. Render real game meshes, with no shard or art-pack dependency.
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createGeometry, STRIDE } from '../../apps/client/src/renderer/diorama-geometry.js';
import { drawFigures, sampleFigure } from '../../apps/client/src/renderer/diorama-figures.js';
import { drawGesture, drawHeld } from '../../apps/client/src/renderer/diorama-gesture.js';
import { wearableVariant } from '../../apps/client/src/renderer/diorama-equipment.js';
import { family } from '../../apps/client/src/renderer/diorama-species.js';
import { FLAG_WEARABLE } from '../../apps/client/src/shared/tiledata-flags.js';
import { loadBestiary } from './diorama-registry.mjs';
import { POLYMORPH_FORMS } from '../../apps/scripts/src/spells/magery/circle7/polymorph.js';
import { HAMMER_BODY } from '../../apps/scripts/src/spells/mysticism/mystic-transformation.js';
import { isDeadBody } from '../../apps/client/src/shared/bodies.js';
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const assets = { tiledata: read('apps/client/public/assets/tiledata.json') };
const catalogue = loadBestiary();
const output = 'artifacts/sculpt';
mkdirSync(output, { recursive: true });
const world = { player: { serial: 0 } },
  origin = { ox: 0, oz: 0, height: 0 };
const sample = (body, name, equipment = new Map(), visualKey) =>
  sampleFigure(
    { body, name, visualKey, serial: 1, equipment, x: 0, y: 0, z: 0, direction: 4 },
    world,
    assets,
    origin,
  );
const mesh = createGeometry(10000),
  hands = createGeometry(2300),
  action = createGeometry(2600);
const missing = [],
  invalid = [],
  duplicates = [],
  bodies = [],
  outfits = [];
function render(actor, key) {
  mesh.reset();
  drawFigures(mesh, [actor]);
  const result = mesh.finish();
  if (!result.count || result.limited || !result.data.every(Number.isFinite)) invalid.push(key);
  return result;
}
const digest = (buffer) => createHash('sha256').update(buffer).digest('hex').slice(0, 20);
function identity(result) {
  return digest(Buffer.from(result.data.buffer, result.data.byteOffset, result.data.byteLength));
}
// Front and side binary coverage, normalized to the largest axis. Material,
// scale, face count and shading differences alone do not count as a new shape.
function outline({ data }) {
  const size = 96,
    mask = new Uint8Array(size * size * 2);
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < data.length; i += STRIDE)
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], data[i + k]);
      max[k] = Math.max(max[k], data[i + k]);
    }
  const scale = (size - 2) / Math.max(...max.map((v, k) => v - min[k]), 0.01);
  const coord = (i, k) => (data[i + k] - min[k]) * scale + 0.5;
  for (let k = 0; k <= 2; k += 2)
    for (let i = 0; i < data.length; i += 3 * STRIDE) {
      const x = coord(i, k),
        y = coord(i, 1),
        u = coord(i + STRIDE, k),
        v = coord(i + STRIDE, 1);
      const a = coord(i + 2 * STRIDE, k),
        b = coord(i + 2 * STRIDE, 1);
      const area = (u - x) * (b - y) - (a - x) * (v - y);
      if (Math.abs(area) < 1e-8) continue;
      const xmax = Math.max(x, u, a),
        ymax = Math.max(y, v, b),
        xmin = Math.ceil(Math.min(x, u, a));
      for (let row = Math.ceil(Math.min(y, v, b)); row <= ymax; row++)
        for (let col = xmin; col <= xmax; col++) {
          const s = ((col - x) * (b - y) - (a - x) * (row - y)) / area;
          const t = ((u - x) * (row - y) - (col - x) * (v - y)) / area;
          if (s >= 0 && t >= 0 && s + t <= 1) mask[((k / 2) * size + row) * size + col] = 1;
        }
    }
  return digest(mask);
}
// Flags literal bodies in commands, summons, bosses and spell scripts.
// Computed values cannot be exhaustively enumerated by a source scan.
const literalBodies = new Map();
for (const dir of ['apps/server/src', 'apps/scripts/src']) {
  for (const file of readdirSync(dir, { recursive: true }).sort()) {
    if (!file.endsWith('.js')) continue;
    const source = dir + '/' + file.replaceAll('\\', '/');
    const text = readFileSync(source, 'utf8');
    for (const entry of text.matchAll(/\b(?:body|bodyId|[A-Z_]+_BODY)\s*[:=]\s*(0x[\da-f]+|\d+)\b/gi)) {
      const id = Number(entry[1]);
      if (!id || literalBodies.has(id)) continue;
      literalBodies.set(id, source);
    }
  }
}
const forms = [
  ...Object.entries(POLYMORPH_FORMS).map(([name, value]) => [name, value.body]),
  ['hammer', HAMMER_BODY],
  ['stone', 705],
  ['reaper', 285],
  ['horrific-beast', 746],
  ['wraith-male', 747],
  ['wraith-female', 748],
  ['lich', 749],
];
const extraBodies = [];
for (const [id, source] of literalBodies) {
  if (catalogue.some((entry) => entry.bodyId === id)) continue;
  const species = family(id);
  if (!species) missing.push({ id, source });
  const result = render(sample(id, ''), 'literal/' + id);
  extraBodies.push({ id, source, species, triangles: result.count });
}
for (const [name, id] of forms) {
  const transformed = sample(
    id,
    '',
    new Map([
      [22, { itemId: 0x1f03 }],
      [25, { itemId: 0x3e9f }],
    ]),
  );
  if (!transformed.species || isDeadBody(id) || transformed.ghost || Object.keys(transformed.gear).length)
    invalid.push('form/' + name);
  render(transformed, 'form/' + name);
}
const anonymous = [],
  nameConflicts = [];
// Exercise the real crowded path at the last actor, without drawing the
// preceding 79 figures. Reuse the same staging buffers for all profiles.
const closeBudget = createGeometry(1470),
  crowdBudget = createGeometry(660);
function budgets(actor, definitionId) {
  const pose = { ...actor, action: 'attack', frame: 3, frames: 8 };
  closeBudget.reset();
  drawFigures(closeBudget, [pose]);
  const near = closeBudget.finish();
  crowdBudget.reset();
  const crowd = Array.from({ length: 80 }, (_, serial) => ({ ...pose, serial, x: serial * 0.16 }));
  drawFigures(crowdBudget, crowd, undefined, (m, low, draw) => {
    if (m.serial === 79 && low) draw();
  });
  const far = crowdBudget.finish();
  if (near.limited || near.count < 81 || !near.data.every(Number.isFinite))
    invalid.push(definitionId + '/near-budget');
  if (far.limited || far.count < 41 || !far.data.every(Number.isFinite))
    invalid.push(definitionId + '/crowd-budget');
  return { compactTriangles: near.count, crowdTriangles: far.count };
}
const profiles = new Map(),
  seen = new Map();
for (const { bodyId: id, definitionId, name, source } of catalogue) {
  const species = family(id, name, definitionId);
  if (!species) missing.push(definitionId);
  if (family(id) !== species) anonymous.push({ id, definitionId, default: family(id), species });
  if (family(id, name) !== species)
    nameConflicts.push({ id, definitionId, legacy: family(id, name), species });
  const actor = sample(id, name, undefined, definitionId);
  const key = JSON.stringify({ ...actor, visualKey: undefined });
  if (profiles.has(key)) {
    profiles.get(key).aliases++;
    continue;
  }
  const rest = render(actor, definitionId),
    shape = outline(rest);
  const record = {
    id,
    species,
    definitionId,
    source,
    aliases: 0,
    triangles: rest.count,
    shape,
    ...budgets(actor, definitionId),
  };
  if (seen.has(shape)) duplicates.push([seen.get(shape), definitionId]);
  else seen.set(shape, definitionId);
  bodies.push(record);
  profiles.set(key, record);
  for (const action of ['attack', 'hit', 'cast', 'block', 'dodge', 'fall'])
    render(
      { ...actor, action, fall: action === 'fall' ? 0.74 : undefined, frame: 3, frames: 8 },
      definitionId + '/' + action,
    );
}
const vacant = identity(render(sample(400, ''), 'empty'));
const faceSlots = [],
  styles = new Set(),
  unchanged = [],
  invisibleHands = [];
for (const [key, meta] of Object.entries(assets.tiledata.statics)) {
  if (!(meta?.flags & FLAG_WEARABLE)) continue;
  const id = Number(key),
    layer = meta.layer;
  if (layer === 15 && !meta.name) {
    faceSlots.push(id);
    continue;
  }
  const variant = wearableVariant({ ...meta, id }, layer);
  const m = sample(400, '', new Map([[layer, { itemId: id, serial: 2 }]]));
  const result = render(m, 'art/' + key);
  const row = { id, name: meta.name, layer, variant, triangles: result.count };
  if (identity(result) === vacant) unchanged.push(row);
  if (!variant) missing.push(row);
  else styles.add(variant);
  if (layer === 1 || layer === 2) {
    hands.reset();
    const held = drawHeld(hands, m);
    if (!held?.count || held.limited || !held.data.every(Number.isFinite)) invisibleHands.push(row);
    action.reset();
    const swing = drawGesture(action, m, { kind: 'attack', t: 0.43 });
    if (!swing?.count || swing.limited || !swing.data.every(Number.isFinite))
      invalid.push('animation/' + key);
  }
  outfits.push(row);
}
const summary = {
  definitions: catalogue.length,
  monsters: catalogue.filter((row) => row.role === 'monster').length,
  npcs: catalogue.filter((row) => row.role === 'npc').length,
  scriptedAliases: catalogue.filter((row) => row.source === 'mobile-types').length,
  literalBodies: literalBodies.size,
  extraBodies: extraBodies.length,
  forms: forms.length,
  ambiguousWhenAnonymous: anonymous.length,
  ambiguousIds: new Set(anonymous.map((row) => row.id)).size,
  nameConflicts: nameConflicts.length,
  bodies: new Set(bodies.map((b) => b.id)).size,
  profiles: profiles.size,
  silhouettes: seen.size,
  maxCompactTriangles: Math.max(...bodies.map((b) => b.compactTriangles)),
  maxCrowdTriangles: Math.max(...bodies.map((b) => b.crowdTriangles)),
  wearables: outfits.length,
  styles: styles.size,
  blankFaceSlots: faceSlots.length,
  missing: missing.length,
  invalid: invalid.length,
  invisibleHands: invisibleHands.length,
  unchanged: unchanged.length,
};
console.log(summary);
const report = {
  summary,
  extraBodies,
  forms,
  anonymous,
  nameConflicts,
  missing,
  invalid,
  unchanged,
  invisibleHands,
  duplicates,
  bodies,
  outfits,
  faceSlots,
};
writeFileSync(output + '/coverage.json', JSON.stringify(report, null, 2) + '\n');
if (invalid.length || missing.length || invisibleHands.length || unchanged.length) process.exitCode = 1;
