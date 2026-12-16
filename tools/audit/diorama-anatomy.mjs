// Validate the real compressed library through the browser's worker codec,
// action selector and CPU mesh used for shadows and picking.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { subjects, baseActor } from '../rigs/subjects.mjs';
import { loadBestiary } from './diorama-registry.mjs';
import { makeRigPacket, unpackRig } from '../../apps/client/src/renderer/diorama-rig-packet.js';
import { prepareRig, drawRig } from '../../apps/client/src/renderer/diorama-rig.js';
import { createGeometry } from '../../apps/client/src/renderer/diorama-geometry.js';
import { indexModels, resolveVariant } from '../../apps/client/src/renderer/diorama-overrides.js';
import { matchesRigReference } from '../../apps/client/src/shared/model-rig.js';
import { anatomyKey } from '../../apps/client/src/shared/anatomy-key.js';

const dir = 'apps/client/public/client-rigs/';
const read = (f) => JSON.parse(readFileSync(dir + f, 'utf8'));
const native = read('anatomy/index.json'),
  stock = read('stock.json');
const empty = { entries: [], schema: 3 };
const models = indexModels(empty, stock, native),
  internal = indexModels(empty, null, native);
const all = subjects();
const byKey = new Map(native.entries.map((r) => [r.key, r]));
assert.equal(byKey.size, all.length);
const seen = new Set(),
  distinct = new Set(),
  defaults = new Set(),
  failures = [];
const summary = {
  definitions: 0,
  profiles: 0,
  script: 0,
  form: 0,
  anonymous: 0,
  imported: 0,
  native: 0,
  clips: 0,
  poses: 0,
  dyeCycles: 0,
  faces: 0,
  sourceFaces: 0,
  bytes: 0,
};
for (const { bodyId, name, definitionId } of loadBestiary()) {
  const actor = baseActor(bodyId, name, definitionId);
  const rec = resolveVariant(internal.body.get(bodyId), actor);
  assert.equal(rec?.asset, byKey.get(anatomyKey(actor))?.asset, definitionId);
  assert.ok(rec?.asset, definitionId);
  summary.definitions++;
}
const g = createGeometry(6000);
function checkDyes(record, actor) {
  const pose = { ...actor, serial: 0, previewClip: 0, previewU: 0.25 };
  function draw(hue, color) {
    g.reset();
    drawRig(g, prepareRig(record, { ...pose, hue, color }, 0));
    const mesh = g.finish();
    assert.ok(mesh.count && !mesh.limited);
    return mesh.data;
  }
  const plain = draw(0, undefined).slice();
  const red = draw(33, 0xc60029).slice();
  const turquoise = draw(89, 0x29b5c6);
  let changed = false;
  for (let i = 0; i < red.length; i += 9) {
    if (red[i + 3] !== turquoise[i + 3] || red[i + 4] !== turquoise[i + 4]) changed = true;
    if (red[i] !== plain[i] || red[i + 1] !== plain[i + 1] || red[i + 2] !== plain[i + 2])
      throw Error('A dye moved a vertex');
  }
  assert.ok(changed, 'No tintable surface');
  const restored = draw(0, undefined);
  assert.ok(
    plain.every((v, i) => v === restored[i]),
    'Dye remained after reset',
  );
  summary.dyeCycles++;
}
for (const record of stock.entries) {
  const { mesh } = unpackRig(
    (await makeRigPacket(readFileSync(dir + record.asset + '.json'), record.asset)).packet,
  );
  checkDyes({ ...record, mesh }, { x: 0, y: 0, z: 0, dir: 4, body: record.id, species: record.match });
}
for (const { actor, key, category } of all) {
  const row = byKey.get(key);
  assert.ok(row, key);
  const record = resolveVariant(internal.body.get(actor.body), actor);
  assert.equal(record?.asset, row.asset, key);
  if (category === 'registry') {
    summary.profiles++;
    distinct.add(record.asset);
    const resolved = resolveVariant(models.body.get(actor.body), actor);
    defaults.add(resolved.asset);
    summary[resolved.nativeSkin ? 'native' : 'imported']++;
  } else summary[category]++;
  if (seen.has(record.asset)) continue;
  seen.add(record.asset);
  try {
    const bytes = readFileSync(dir + 'anatomy/' + record.asset + '.rig');
    const { mesh } = unpackRig((await makeRigPacket(bytes, record.asset)).packet);
    matchesRigReference(record, mesh);
    record.mesh = mesh;
    assert.equal(mesh.rig.surfaces.length, record.faceCount);
    assert.equal(mesh.rig.occlusion.length, mesh.vertices.length / 3);
    checkDyes(record, actor);
    summary.sourceFaces += row.base;
    summary.faces += mesh.faces.length / 4;
    summary.bytes += bytes.length;
    summary.clips += mesh.rig.clips.length;
    assert.equal(mesh.rig.clips.length, 9);
    assert.ok(mesh.rig.bones.length > 1);
    for (const [index, clip] of mesh.rig.clips.entries()) {
      const data = new Int16Array(clip.data.buffer, clip.data.byteOffset, clip.data.byteLength / 2);
      const n = mesh.rig.bones.length * 12;
      assert.ok(
        data.some((x, i) => Math.abs(x - data[i % n]) > 2),
        clip.name + ' has no motion',
      );
      for (const u of [0.247, 0.54, 0.875]) {
        const prepared = prepareRig(
          record,
          { ...actor, serial: 0, previewClip: index, previewU: u, rigLod: u > 0.8 },
          0,
        );
        assert.equal(prepared.index, index);
        g.reset();
        drawRig(g, prepared);
        const out = g.finish();
        assert.ok(out.count > 0 && !out.limited && out.data.every(Number.isFinite), clip.name);
        summary.poses++;
      }
    }
    delete record.mesh;
  } catch (error) {
    failures.push({ key, error: error.message });
  }
}
summary.uniqueRegistry = distinct.size;
summary.uniqueDefaults = defaults.size;
summary.uniqueAssets = seen.size;
summary.unreferenced = readdirSync(dir + 'anatomy').filter(
  (f) => f.endsWith('.rig') && !seen.has(f.slice(0, -4)),
).length;
summary.failures = failures.length;
mkdirSync('artifacts/sculpt', { recursive: true });
writeFileSync('artifacts/sculpt/native-coverage.json', JSON.stringify({ summary, failures }, null, 2));
console.log(summary, failures.slice(0, 5));
assert.equal(summary.uniqueRegistry, summary.profiles);
assert.equal(summary.uniqueDefaults, summary.profiles);
assert.equal(summary.failures, 0);
assert.equal(summary.unreferenced, 0);
