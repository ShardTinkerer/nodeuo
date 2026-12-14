import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import test from 'node:test';
import { ORIGINALS_ROOT } from '../../../apps/client/src/assets/original-art-index.js';
import { leafRoofPlacement } from '../../../apps/client/src/assets/originals-roof-placements.js';
import { holdOriginalsTargets, holdOriginalsWearableFits, importOriginals, migrateOriginalsIndex,
  publishOriginalsCreatureAnimation, publishOriginalsLeafRoofPlacements, publishOriginalsWearableFits,
  readOriginalsIndex } from '../nodeuo-originals.mjs';
import sharp from '../safe-sharp.js';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const leaf = (id, x, y, z, mode) => ({ id, x, y, z, mode });
const placements = [
  leaf(0x2ba5, 3, 7, 11, 'pitch'), leaf(0x2ba5, 3, 8, 8, 'pitch'),
  leaf(0x2ba6, 13, 15, -9, 'level'), leaf(0x2ba6, 13, 16, -9, 'level'),
];
const png = (width, height, background) => sharp({ create: { width, height, channels: 4, background } }).png().toBuffer();

async function nativeFixture(assets, sites) {
  const blocksWide = 2, blocksTall = 3, totalBlocks = blocksWide * blocksTall;
  await writeFile(join(assets, 'statics5.json'), JSON.stringify({
    blocksWide, blocksTall, totalBlocks, idxFile: 'staidx5.bin', datFile: 'statics5.bin', idxBytesPerBlock: 8, staticBytes: 7,
  }));
  const blocks = Array.from({ length: totalBlocks }, () => []);
  for (const { id, x, y, z } of sites) {
    const wire = Buffer.alloc(7);
    wire.writeUInt16LE(id);
    wire[2] = x & 7;
    wire[3] = y & 7;
    wire.writeInt8(z, 4);
    blocks[(x >> 3) * blocksTall + (y >> 3)].push(wire);
  }
  const index = Buffer.alloc(totalBlocks * 8);
  let offset = 0;
  for (const [i, records] of blocks.entries()) {
    index.writeUInt32LE(records.length ? offset : 0xffffffff, i * 8);
    index.writeUInt32LE(records.length * 7, i * 8 + 4);
    offset += records.length * 7;
  }
  await Promise.all([writeFile(join(assets, 'staidx5.bin'), index),
    writeFile(join(assets, 'statics5.bin'), Buffer.concat(blocks.flat()))]);
}

async function fixture(t) {
  const folder = await mkdtemp(join(tmpdir(), 'nodeuo-leaf-roof-publish-'));
  t.after(() => {
    assert.match(basename(folder), /^nodeuo-leaf-roof-publish-/);
    return rm(folder, { recursive: true, force: true });
  });
  const assets = join(folder, 'assets'), runtime = join(folder, 'runtime'), workspace = join(folder, 'workspace');
  const options = { assets, runtime, workspace }, index = join(runtime, 'index.json');
  await Promise.all([runtime, assets].map(p => mkdir(p, { recursive: true })));
  await nativeFixture(assets, placements);
  await writeFile(index, JSON.stringify({ schemaVersion: 1, format: 'nodeuo.original-art', replacements: {},
    buildTag: 'fixture metadata' }));
  const rawIndex = () => readFile(index, 'utf8');
  return { folder, options, rawIndex };
}

async function bundleFixture(folder, sites = placements) {
  const stage = join(folder, 'roofs');
  const put = async (file, bytes) => {
    const target = join(stage, file.slice(1));
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, bytes);
  };
  const image = async background => {
    const bytes = await png(192, 252, background);
    const file = ORIGINALS_ROOT + 'art/leaf-roofs/' + digest(bytes) + '.png';
    await put(file, bytes);
    return { file, w: 48, h: 63, scale: 4 };
  };
  const [pitch, level] = await Promise.all([image('#495639'), image('#4f6041')]);
  // Both modes are available for each code, while the file list declares only
  // images reachable from the exact selected tuples.
  const bytes = JSON.stringify({ schemaVersion: 1, format: 'nodeuo.originals-leaf-roofs', facet: 5,
    art: { [0x2ba5]: { pitch, level }, [0x2ba6]: { pitch, level } }, placements: sites });
  const file = ORIGINALS_ROOT + 'placements/leaf-roofs-' + digest(bytes).slice(0, 20) + '.json';
  await put(file, bytes);
  const files = [file, ...new Set(sites.map(row => row.mode === 'pitch' ? pitch.file : level.file))];
  const manifest = { schemaVersion: 1, leafRoofPlacements: { file }, files, placements: sites.length };
  const name = join(stage, 'bundle.json');
  await writeFile(name, JSON.stringify(manifest));
  return { name, manifest, file, pitch, level, put };
}

async function fitBundle(folder) {
  const dir = join(folder, 'fits');
  async function image(name, bytes) {
    const file = ORIGINALS_ROOT + 'art/' + name + '-' + digest(bytes).slice(0, 20) + '.png';
    const path = join(dir, file.slice(1));
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
    return file;
  }
  const frame = { file: await image('fit-frame', await png(12, 16, '#797059')), w: 3, h: 4, scale: 4, cx: 1, cy: 0 };
  const doll = { file: await image('fit-doll', await png(1040, 948, '#797059')), w: 260, h: 237, scale: 4 };
  const bytes = JSON.stringify({ schemaVersion: 1, format: 'nodeuo.original-wearable-fit', complete: true,
    wearer: 401, frames: { 401: { 0: { 0: [frame] } } }, paperdolls: { 13: doll } });
  const file = ORIGINALS_ROOT + 'fits/fit-401-' + digest(bytes).slice(0, 20) + '.json';
  const target = join(dir, file.slice(1)), bundle = join(dir, 'bundle.json');
  await mkdir(dirname(target), { recursive: true });
  await Promise.all([writeFile(target, bytes), writeFile(bundle, JSON.stringify({
    schemaVersion: 1, staged: true, wearableFits: { 401: { file } },
  }))]);
  return bundle;
}

async function creatureBundle(folder) {
  const dir = join(folder, 'creature');
  await mkdir(dir, { recursive: true });
  const body = 8, type = 'ANIMAL';
  const slots = Array.from({ length: 5 }, (_, direction) => ({
    body, action: 0, direction, frame: 0, w: 3, h: 4, cx: 1, cy: 0,
  }));
  const tiles = slots.map(slot => ({ image: 'frame.png', targets: [{ ...slot, kind: 'mobiles' }] }));
  const bundle = join(dir, 'bundle.json');
  await Promise.all([
    writeFile(join(dir, 'frame.png'), await png(12, 16, '#655149')),
    writeFile(join(dir, 'recipe.json'), JSON.stringify({ tiles })),
    writeFile(join(dir, 'native.json'), JSON.stringify({ body, type, slotCount: 5, slots })),
    writeFile(bundle, JSON.stringify({ schemaVersion: 1, body, type, name: 'Synthetic deer',
      recipe: 'recipe.json', geometry: 'native.json' })),
  ]);
  return bundle;
}

test('publishes exact roof art and preserves its pointer across all catalog writers', async t => {
  const { folder, options, rawIndex } = await fixture(t);
  const roof = await bundleFixture(folder);
  assert.deepEqual(await publishOriginalsLeafRoofPlacements(roof.name, options), {
    file: roof.file, placements: 4, artFiles: 2, published: true,
  });
  const saved = await rawIndex();
  assert.equal((await publishOriginalsLeafRoofPlacements(roof.name, options)).published, false);
  assert.equal(await rawIndex(), saved);
  const optionsFor = name => join(options.runtime, name.slice(ORIGINALS_ROOT.length));
  const manager = { graphicsVersion: 'originals', _originalArt: await readOriginalsIndex(options.runtime) };
  const fetchPublished = async file => new Response(await readFile(optionsFor(file)), { headers: { 'Content-Type': 'application/json' } });
  assert.equal((await leafRoofPlacement(manager, 5, 0x2ba5, 3, 8, 8, fetchPublished)).file, roof.pitch.file);
  assert.equal((await leafRoofPlacement(manager, 5, 0x2ba6, 13, 16, -9, fetchPublished)).file, roof.level.file);
  assert.equal(await leafRoofPlacement(manager, 5, 0x2ba5, 3, 8, 11, fetchPublished), null);
  assert.equal((await sharp(optionsFor(roof.pitch.file)).metadata()).height, 252);
  const alternative = async () => {
    const idx = await readOriginalsIndex(options.runtime);
    assert.equal(idx.buildTag, 'fixture metadata');
    assert.deepEqual(idx.leafRoofPlacements, { file: roof.file });
    return idx;
  };

  const source = 'gfxv2/ai4x/hd/static/4000.png';
  await writeFile(join(folder, 'base.png'), await png(12, 12, '#573d32'));
  const recipe = join(folder, 'recipe.json');
  await writeFile(recipe, JSON.stringify({ tiles: [{ image: 'base.png', targets: [{ key: source, w: 3, h: 3 }] }] }));
  await importOriginals(recipe, options);
  assert.ok((await alternative()).replacements[source]);
  await migrateOriginalsIndex(options);
  assert.equal((await alternative()).schemaVersion, 2);
  const [fit, creature] = await Promise.all([fitBundle(folder), creatureBundle(folder)]);
  const another = join(folder, 'another-recipe.json');
  await writeFile(another, JSON.stringify({ tiles: [{ image: 'base.png', targets: [
    { key: 'gfxv2/ai4x/hd/static/4080.png', w: 3, h: 3 },
  ] }] }));
  await Promise.all([publishOriginalsWearableFits(fit, options), publishOriginalsCreatureAnimation(creature, options),
    importOriginals(another, options), publishOriginalsLeafRoofPlacements(roof.name, options)]);
  const concurrent = await alternative();
  assert.equal(concurrent.counts.replacementTargets, 2);
  assert.ok(concurrent.wearableFits[401]);
  assert.equal(concurrent.creatureAnimations[8].name, 'Synthetic deer');
  assert.deepEqual((await holdOriginalsWearableFits(options)).wearers, [401]);
  assert.equal((await holdOriginalsTargets([recipe], options)).heldTargets, 1);
  const held = await alternative();
  assert.equal(held.wearableFits, undefined);
  assert.equal(held.replacements[source], undefined);
  assert.ok(held.creatureAnimations[8]);
});

test('rejects stale native placements, wrong geometry and tampered immutable files before switching the root pointer', async t => {
  const { folder, options, rawIndex } = await fixture(t);
  const saved = await rawIndex();
  const stale = await bundleFixture(folder, [...placements, leaf(0x2ba6, 14, 16, -9, 'level')]);
  await assert.rejects(publishOriginalsLeafRoofPlacements(stale.name, options), /Missing native leaf roof placement/);
  const wrongPlane = await bundleFixture(folder, [{ ...placements[0], mode: 'level' }, ...placements.slice(1)]);
  await assert.rejects(publishOriginalsLeafRoofPlacements(wrongPlane.name, options), /Unproven native leaf roof role/);
  const valid = await bundleFixture(folder);
  await valid.put(valid.pitch.file, Buffer.from('tampered PNG'));
  await assert.rejects(publishOriginalsLeafRoofPlacements(valid.name, options), /PNG contents changed/);
  await valid.put(valid.file, Buffer.from('{}'));
  await assert.rejects(publishOriginalsLeafRoofPlacements(valid.name, options), /manifest contents changed/);
  assert.equal(await rawIndex(), saved);
});
