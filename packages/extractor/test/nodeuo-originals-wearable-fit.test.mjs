import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { matchesOriginalsFitActionEquipment } from '../../../apps/client/src/assets/originals-fit-action-equipment.js';
import { fitLocalPath, readWearableFit } from '../nodeuo-originals-fits.mjs';
import { publishOriginalsWearableFits } from '../nodeuo-originals.mjs';
import sharp from '../safe-sharp.js';

const root = '/custom/nodeuo-originals/';
const wearer = 401;
const physical = { file: `${root}art/body-0123456789abcdef.png`, scale: 4, w: 2, h: 3, cx: 1, cy: -1 };
const fit = {
  schemaVersion: 1, format: 'nodeuo.original-wearable-fit', complete: true, wearer,
  frames: { 401: { 18: { 0: [physical] } }, 576: { 18: { 0: [physical] } } },
  paperdolls: { 13: { file: `${root}art/doll-0123456789abcdef.png`, scale: 4, w: 260, h: 237 } },
};

async function save(runtime, requiredEquipment, descriptor = fit) {
  const bytes = JSON.stringify({ ...descriptor, requiredEquipment }) + '\n';
  const digest = createHash('sha256').update(bytes).digest('hex').slice(0, 24);
  const file = `${root}fits/fit-${descriptor.wearer}-${digest}.json`;
  const path = fitLocalPath(runtime, file);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bytes);
  return { file };
}

test('reads original fit action requirements only for present wearer and equipment clips', async context => {
  const runtime = await mkdtemp(join(tmpdir(), 'nodeuo-fit-requirements-'));
  context.after(() => rm(runtime, { recursive: true, force: true }));
  const requiredEquipment = { 18: { 2: [576] } };
  const descriptor = await save(runtime, requiredEquipment);
  const original = await readWearableFit(runtime, wearer, descriptor);
  assert.deepEqual(original.fit.requiredEquipment, requiredEquipment);
  assert.equal(original.animationRows, 2);

  for (const invalid of [
    { 19: { 2: [576] } }, { 18: { 2: [409] } }, { 18: { 0: [576] } }, { 18: { 2: [576, 576] } }, { 18: {} },
    { 18: [] }, { 18: [{ 2: [576] }, {}] }, { 18: [{ 2: [576] }, { 1: [649] }] },
  ]) {
    const descriptor = await save(runtime, invalid);
    await assert.rejects(readWearableFit(runtime, wearer, descriptor), /Invalid fit descriptor/);
  }

  const choices = { 18: [{ 2: [576] }, { 1: [649] }, { 2: [65040], 7: [65044] }] };
  const tracks = { ...fit.frames, 649: fit.frames[576], 65040: fit.frames[576], 65044: fit.frames[576] };
  const alternatives = await save(runtime, choices, { ...fit, frames: tracks });
  assert.deepEqual((await readWearableFit(runtime, wearer, alternatives)).fit.requiredEquipment, choices);
  assert.equal(matchesOriginalsFitActionEquipment(choices, 18, [{ layer: 2, body: 576 }]), true);
  assert.equal(matchesOriginalsFitActionEquipment(choices, 18, [{ layer: 1, body: 649 }]), true);
  assert.equal(matchesOriginalsFitActionEquipment(choices, 18, [{ layer: 2, body: 649 }]), false);
  assert.equal(matchesOriginalsFitActionEquipment(choices, 18, [{ layer: 2, body: 951 }]), false);
  const bow = { layer: 2, body: 951, track: 65040 };
  assert.equal(matchesOriginalsFitActionEquipment(choices, 18, [bow]), false);
  assert.equal(matchesOriginalsFitActionEquipment(choices, 18, [bow, { layer: 7, body: 545, track: 65044 }]), true);
});

test('accepts the optional supplemental bank only for complete player Gargoyle clips', async context => {
  const stage = await mkdtemp(join(tmpdir(), 'nodeuo-gargoyle-fit-'));
  context.after(() => rm(stage, { recursive: true, force: true }));
  const groups = [62, 63, 64, 65];
  const tracks = Object.fromEntries(groups.map(group => [group, Object.fromEntries([0, 1, 2, 3, 4].map(dir =>
    [dir, Array.from({ length: 10 }, () => physical)]))]));
  const gargoyle = { ...fit, wearer: 666, supplementalActions: groups, frames: { 666: tracks } };
  const descriptor = await save(stage, undefined, gargoyle);
  assert.equal((await readWearableFit(stage, 666, descriptor)).animationRows, 200);

  for (const invalid of [
    { ...gargoyle, wearer: 400, frames: { 400: tracks } },
    { ...gargoyle, supplementalActions: [62, 63, 64, 19] },
    { ...gargoyle, frames: { 666: { ...tracks, 64: { ...tracks[64], 2: tracks[64][2].slice(1) } } } },
  ]) {
    const descriptor = await save(stage, undefined, invalid);
    await assert.rejects(readWearableFit(stage, invalid.wearer, descriptor), /Invalid fit descriptor/);
  }
});

test('validates explicit equipment action overrides against the complete wearer clip', async context => {
  const runtime = await mkdtemp(join(tmpdir(), 'nodeuo-fit-action-overrides-'));
  context.after(() => rm(runtime, { recursive: true, force: true }));
  const overrides = { 576: [18] };
  const valid = { ...fit, equipmentActionOverrides: overrides };
  const descriptor = await save(runtime, undefined, valid);
  assert.deepEqual((await readWearableFit(runtime, wearer, descriptor)).fit.equipmentActionOverrides, overrides);
  for (const invalid of [
    { ...valid, equipmentActionOverrides: { 576: [19] } },
    { ...valid, equipmentActionOverrides: { 576: [18, 18] } },
    { ...valid, equipmentActionOverrides: { 401: [18] } },
    { ...valid, equipmentActionOverrides: { 576: ['18'] } },
    { ...valid, frames: { ...fit.frames, 576: { 18: { 0: [physical, physical] } } } },
    { ...valid, frames: { ...fit.frames, 576: { 18: { 1: [physical] } } } },
  ]) {
    const entry = await save(runtime, undefined, invalid);
    await assert.rejects(readWearableFit(runtime, wearer, entry), /Invalid fit descriptor/);
  }
});

test('keeps existing action requirements and mounted tracks when a new fit is published', async context => {
  const workspace = await mkdtemp(join(tmpdir(), 'nodeuo-fit-publish-requirements-'));
  context.after(() => rm(workspace, { recursive: true, force: true }));
  const staging = join(workspace, 'staging');
  const stage = join(staging, 'custom', 'nodeuo-originals');
  const runtime = join(workspace, 'runtime');
  async function image(row, name) {
    const bytes = await sharp({ create: { width: row.w * 4, height: row.h * 4, channels: 4,
      background: '#60506080' } }).png().toBuffer();
    const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 16);
    const file = `${root}art/${name}-${hash}.png`;
    const target = fitLocalPath(stage, file);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, bytes);
    return { ...row, file };
  }
  const mobile = await image(physical, 'body');
  const initial = {
    ...fit, frames: { 401: { 18: { 0: [mobile] } }, 576: { 18: { 0: [mobile] } } },
    paperdolls: { 13: await image(fit.paperdolls[13], 'paperdoll') },
  };
  const bundlePath = join(staging, 'bundle.json');
  const writeBundle = async (requiredEquipment, equipmentActionOverrides, declaration = initial) => {
    const descriptor = await save(stage, requiredEquipment, { ...declaration, equipmentActionOverrides });
    await writeFile(bundlePath, JSON.stringify({ schemaVersion: 1, staged: true, wearableFits: { [wearer]: descriptor } }));
    return descriptor;
  };
  const requirements = { 18: { 2: [576] } };
  const override = { 576: [18] };
  const stagedDescriptor = await writeBundle(requirements, override);
  await publishOriginalsWearableFits(bundlePath, { runtime, workspace });
  const publishedIndex = JSON.parse(await readFile(join(runtime, 'index.json'), 'utf8'));
  const retained = publishedIndex.wearableFits[wearer];
  assert.notEqual(retained.file, stagedDescriptor.file);
  const { fit: published } = await readWearableFit(runtime, wearer, retained);
  assert.deepEqual(published.requiredEquipment, requirements);
  assert.deepEqual(published.equipmentActionOverrides, override);
  await writeBundle(undefined, override);
  await assert.rejects(publishOriginalsWearableFits(bundlePath, { runtime, workspace }), /omits the existing 18\/2 equipment requirement/);
  await writeBundle(requirements, undefined);
  await assert.rejects(publishOriginalsWearableFits(bundlePath, { runtime, workspace }), /omits an equipment action override for animation body 576/);
  const index = JSON.parse(await readFile(join(runtime, 'index.json'), 'utf8'));
  assert.deepEqual(index.wearableFits[wearer], retained);

  const mounted = Object.fromEntries([23, 24, 25, 26, 27, 28, 29].map(action =>
    [action, Object.fromEntries([0, 1, 2, 3, 4].map(direction => [direction, [mobile]]))]));
  const partial = { ...initial, mountedRider: true, mountedRiderTracks: [576, 577], directEquipmentActions: [25],
    frames: { 401: { ...initial.frames[401], ...mounted }, 576: { ...initial.frames[576], ...mounted }, 577: mounted } };
  await writeBundle(requirements, override, partial);
  await publishOriginalsWearableFits(bundlePath, { runtime, workspace });
  const mountedIndex = JSON.parse(await readFile(join(runtime, 'index.json'), 'utf8'));
  const installed = await readWearableFit(runtime, wearer, mountedIndex.wearableFits[wearer]);
  assert.deepEqual(installed.fit.mountedRiderTracks, [576, 577]);
  assert.deepEqual(installed.fit.directEquipmentActions, [25]);
  await writeBundle(requirements, override, { ...partial, mountedRiderTracks: [576] });
  await assert.rejects(publishOriginalsWearableFits(bundlePath, { runtime, workspace }), /omits a mounted equipment track/);
  await writeBundle(requirements, override, { ...partial, directEquipmentActions: undefined });
  await assert.rejects(publishOriginalsWearableFits(bundlePath, { runtime, workspace }), /omits a direct equipment action/);
  assert.deepEqual(JSON.parse(await readFile(join(runtime, 'index.json'), 'utf8')).wearableFits, mountedIndex.wearableFits);

  const expanded = { ...partial, frames: { ...partial.frames, 649: { 18: { 0: [mobile] } } } };
  const choices = { 18: [{ 2: [576] }, { 1: [649] }] };
  await writeBundle(choices, override, expanded);
  await publishOriginalsWearableFits(bundlePath, { runtime, workspace });
  const choicesIndex = JSON.parse(await readFile(join(runtime, 'index.json'), 'utf8'));
  const merged = await readWearableFit(runtime, wearer, choicesIndex.wearableFits[wearer]);
  assert.deepEqual(merged.fit.requiredEquipment, choices);
  await writeBundle(requirements, override, expanded);
  await assert.rejects(publishOriginalsWearableFits(bundlePath, { runtime, workspace }), /omits the existing 18\/1 equipment requirement/);
  assert.deepEqual(JSON.parse(await readFile(join(runtime, 'index.json'), 'utf8')).wearableFits, choicesIndex.wearableFits);

  const rawItem = 9001;
  const gumpId = 50576;
  const bound = { ...expanded, itemOverrides: { [rawItem]: { body: 576, gumpId } },
    paperdolls: { ...expanded.paperdolls, [gumpId]: expanded.paperdolls[13] } };
  await writeBundle(choices, override, bound);
  await publishOriginalsWearableFits(bundlePath, { runtime, workspace });
  await writeBundle(choices, override, { ...bound, itemOverrides: { [rawItem]: { gumpId } } });
  await assert.rejects(publishOriginalsWearableFits(bundlePath, { runtime, workspace }), /omits item 9001/);
});
