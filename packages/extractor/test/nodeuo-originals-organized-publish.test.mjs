import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { ORIGINALS_PAPERDOLL_FIT_FORMAT, ORIGINALS_PAPERDOLL_FIT_PATH } from '../../../apps/client/src/assets/original-art-index.js';
import { ORGANIZED_ORIGINALS_LAYOUT } from '../nodeuo-originals-art-path.mjs';
import { fitLocalPath, readWearableFit } from '../nodeuo-originals-fits.mjs';
import { publishCanonicalOriginalsPaperdolls, publishOriginalsCreatureAnimations, publishOriginalsPaperdollFits, publishOriginalsWearableFits } from '../nodeuo-originals.mjs';
import sharp from '../safe-sharp.js';

const rootUrl = '/custom/nodeuo-originals';
const digest = value => createHash('sha256').update(value).digest('hex');
const png = (width, height) => sharp({ create: { width, height, channels: 4, background: '#836269' } }).png().toBuffer();
const writeJson = (file, value) => writeFile(file, JSON.stringify(value));

test('canonical paperdolls pin independent plates without replacing world outfit fits', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'nodeuo-originals-canonical-'));
  t.after(() => {
    assert.match(basename(folder), /^nodeuo-originals-canonical-/);
    return rm(folder, { recursive: true, force: true });
  });
  const runtime = join(folder, 'runtime');
  const workspace = join(folder, 'workspace');
  const stage = join(folder, 'custom', 'nodeuo-originals');
  const indexPath = join(runtime, 'index.json');
  await Promise.all([mkdir(runtime), mkdir(join(stage, 'art'), { recursive: true }), mkdir(join(stage, 'fits'), { recursive: true })]);
  const old = { schemaVersion: 2, format: 'nodeuo.original-art', shards: {},
    wearableFits: { 400: { file: '/existing-world-fit' } }, wearableOutfits: { 400: { 5422: { file: '/existing-outfit' } } } };
  await writeJson(indexPath, old);
  const art = await png(1040, 948);
  const path = `${rootUrl}/art/${digest(art)}.png`;
  const fit = { schemaVersion: 1, format: ORIGINALS_PAPERDOLL_FIT_FORMAT, registration: 'classic', wearer: 400,
    paperdolls: { 12: { file: path, w: 260, h: 237, scale: 4, dyeMode: 'skin' } } };
  const manifest = JSON.stringify(fit) + '\n';
  const file = `${rootUrl}/fits/paperdoll-400-${digest(manifest)}.json`;
  const bundle = join(folder, 'bundle.json');
  await Promise.all([
    writeFile(fitLocalPath(stage, path), art), writeFile(fitLocalPath(stage, file), manifest),
    writeJson(bundle, { schemaVersion: 1, staged: true, paperdollFits: { 400: { file } } }),
  ]);
  const options = { runtime, workspace };
  assert.deepEqual(await publishCanonicalOriginalsPaperdolls(bundle, options), { wearers: [400], artFiles: 1, updated: true });
  const index = JSON.parse(await readFile(indexPath, 'utf8'));
  assert.deepEqual(index.wearableFits, old.wearableFits);
  assert.deepEqual(index.wearableOutfits, old.wearableOutfits);
  const published = JSON.parse(await readFile(fitLocalPath(runtime, index.paperdollFits[400].file), 'utf8'));
  assert.equal(published.registration, 'classic');
  assert.equal(published.paperdolls[12].dyeMode, 'skin');
  const canonical = published.paperdolls[12].file;
  assert.equal(canonical, `${rootUrl}/art/gumps/paperdolls/canonical/${basename(path)}`);
  await unlink(fitLocalPath(stage, path));
  assert.deepEqual(await readFile(fitLocalPath(runtime, canonical)), art);
  assert.equal((await publishCanonicalOriginalsPaperdolls(bundle, options)).updated, false);
  await writeFile(fitLocalPath(stage, file), manifest + ' ');
  await assert.rejects(publishCanonicalOriginalsPaperdolls(bundle, options), /manifest changed/);
  assert.deepEqual(JSON.parse(await readFile(indexPath, 'utf8')), index);

  const frontManifest = JSON.stringify({ ...fit, registration: 'front' }) + '\n';
  const frontFile = `${rootUrl}/fits/paperdoll-400-${digest(frontManifest)}.json`;
  await writeFile(fitLocalPath(stage, frontFile), frontManifest);
  await writeJson(bundle, { schemaVersion: 1, staged: true, paperdollFits: { 400: { file: frontFile } } });
  assert.equal((await publishCanonicalOriginalsPaperdolls(bundle, options)).updated, true);
  const next = JSON.parse(await readFile(indexPath, 'utf8'));
  assert.deepEqual(next.wearableFits, old.wearableFits);
  assert.equal(JSON.parse(await readFile(fitLocalPath(runtime, next.paperdollFits[400].file), 'utf8')).registration, 'front');
});

test('scoped and fitted publications follow the live organized layout', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'nodeuo-originals-organized-'));
  t.after(() => {
    assert.match(basename(folder), /^nodeuo-originals-organized-/);
    return rm(folder, { recursive: true, force: true });
  });
  const runtime = join(folder, 'runtime');
  const workspace = join(folder, 'workspace');
  const stage = join(folder, 'custom', 'nodeuo-originals');
  const indexPath = join(runtime, 'index.json');
  await Promise.all([mkdir(runtime), mkdir(join(stage, 'art'), { recursive: true }), mkdir(join(stage, 'fits'), { recursive: true })]);
  await writeJson(indexPath, { schemaVersion: 2, format: 'nodeuo.original-art', artLayout: ORGANIZED_ORIGINALS_LAYOUT, shards: {} });

  const actor = 265;
  const wearer = 400;
  const frameArt = await png(8, 8);
  const dollArt = await png(1040, 948);
  const frameName = `fitted-body-${digest(frameArt)}.png`;
  const dollName = `fitted-doll-${digest(dollArt)}.png`;
  const frame = { file: `${rootUrl}/art/${frameName}`, scale: 4, w: 2, h: 2, cx: 1, cy: -1 };
  const paperdoll = { file: `${rootUrl}/art/${dollName}`, scale: 4, w: 260, h: 237 };
  const fit = { schemaVersion: 1, format: 'nodeuo.original-wearable-fit', complete: true, wearer,
    frames: { [wearer]: { 4: { 0: [frame], 1: [frame] } } }, paperdolls: { 12: paperdoll } };
  const fitBytes = JSON.stringify(fit) + '\n';
  const fitFile = `${rootUrl}/fits/fit-${wearer}-${digest(fitBytes)}.json`;
  const bundlePath = join(folder, 'fit-bundle.json');
  const creaturePath = join(folder, 'creature.json');
  const secondPath = join(folder, 'second-creature.json');
  const slots = Array.from({ length: 5 }, (_, direction) => ({ body: actor, action: 1, direction, frame: 0, w: 2, h: 2, cx: 1, cy: -1 }));
  const second = actor + 1;
  const secondSlots = slots.map(slot => ({ ...slot, body: second }));
  await Promise.all([
    writeFile(fitLocalPath(stage, frame.file), frameArt), writeFile(fitLocalPath(stage, paperdoll.file), dollArt),
    writeFile(fitLocalPath(stage, fitFile), fitBytes), writeFile(join(folder, 'frame.png'), frameArt),
    writeJson(bundlePath, { schemaVersion: 1, staged: true, wearableFits: { [wearer]: { file: fitFile } } }),
    writeJson(creaturePath, { schemaVersion: 1, body: actor, type: 'MONSTER', name: 'Hydra', recipe: 'recipe.json', geometry: 'geometry.json' }),
    writeJson(join(folder, 'geometry.json'), { body: actor, authoredHue: 53, slotCount: slots.length, slots }),
    writeJson(join(folder, 'recipe.json'), { tiles: slots.map(slot => ({ image: 'frame.png', targets: [{ kind: 'mobiles', ...slot }] })) }),
    writeJson(secondPath, { schemaVersion: 1, body: second, type: 'MONSTER', name: 'Fey',
      recipe: 'second-recipe.json', geometry: 'second-geometry.json' }),
    writeJson(join(folder, 'second-geometry.json'), { body: second, slotCount: secondSlots.length, slots: secondSlots }),
    writeJson(join(folder, 'second-recipe.json'), { tiles: secondSlots.map(slot => ({ image: 'frame.png', targets: [{ kind: 'mobiles', ...slot }] })) }),
  ]);

  const initial = await readFile(indexPath, 'utf8');
  await assert.rejects(publishOriginalsCreatureAnimations([creaturePath, creaturePath], { runtime, workspace }), /Duplicate animation body/);
  assert.equal(await readFile(indexPath, 'utf8'), initial);

  const [creatures, wearable] = await Promise.all([
    publishOriginalsCreatureAnimations([creaturePath, secondPath], { runtime, workspace }),
    publishOriginalsWearableFits(bundlePath, { runtime, workspace }),
  ]);
  assert.deepEqual(creatures.map(creature => [creature.body, creature.outputFiles]), [[actor, 1], [second, 1]]);
  assert.equal(wearable.artFiles, 2);
  const index = JSON.parse(await readFile(indexPath, 'utf8'));
  assert.equal(index.creatureAnimations[actor].authoredHue, 53);
  assert.match(index.creatureAnimations[second].actions[1].dirs[0][0].file, /\/mobs\/0266-fey\//);
  const expectedCreature = `${rootUrl}/art/mobs/0265-hydra/group-01/dir-0/${digest(frameArt)}.png`;
  assert.ok(Object.values(index.creatureAnimations[actor].actions[1].dirs).every(clip => clip[0].file === expectedCreature));
  const { fit: published } = await readWearableFit(runtime, wearer, index.wearableFits[wearer]);
  const expectedFrame = `${rootUrl}/art/mobiles/fitted/body-400/body/group-04/dir-0/${frameName}`;
  const expectedDoll = `${rootUrl}/art/gumps/paperdolls/body-400/${dollName}`;
  assert.equal(published.frames[wearer][4][0][0].file, expectedFrame);
  assert.equal(published.frames[wearer][4][1][0].file, expectedFrame);
  assert.equal(published.paperdolls[12].file, expectedDoll);
  const { paperdoll: compact } = index.wearableFits[wearer];
  assert.match(compact, ORIGINALS_PAPERDOLL_FIT_PATH);
  const paperdollBytes = await readFile(fitLocalPath(runtime, compact));
  assert.ok(compact.endsWith(`-${digest(paperdollBytes)}.json`));
  assert.deepEqual(JSON.parse(paperdollBytes), {
    schemaVersion: 1, format: ORIGINALS_PAPERDOLL_FIT_FORMAT, wearer, paperdolls: published.paperdolls,
  });
  assert.deepEqual(await readFile(fitLocalPath(runtime, expectedCreature)), frameArt);
  assert.deepEqual(await readFile(fitLocalPath(runtime, expectedFrame)), frameArt);
  assert.deepEqual(await readFile(fitLocalPath(runtime, expectedDoll)), dollArt);
  assert.deepEqual((await readdir(join(runtime, 'art'))).sort(), ['gumps', 'mobiles', 'mobs']);

  const reused = await publishOriginalsWearableFits(bundlePath, { runtime, workspace, reuseActive: true });
  assert.equal(reused.reusedArtFiles, 2);
  await unlink(fitLocalPath(runtime, expectedFrame));
  const restored = await publishOriginalsWearableFits(bundlePath, { runtime, workspace, reuseActive: true });
  assert.equal(restored.reusedArtFiles, 1);
  assert.deepEqual(await readFile(fitLocalPath(runtime, expectedFrame)), frameArt);

  await writeJson(bundlePath, { schemaVersion: 1, staged: true,
    wearableFits: { [wearer]: { file: fitFile, items: [5397, 5077, 3834] } } });
  await publishOriginalsWearableFits(bundlePath, { runtime, workspace });
  const updated = JSON.parse(await readFile(indexPath, 'utf8'));
  assert.deepEqual(updated.wearableFits, index.wearableFits);
  assert.deepEqual(updated.wearableOutfits[wearer]['3834-5077-5397'], index.wearableFits[wearer]);
  const legacyIndex = structuredClone(updated);
  delete legacyIndex.wearableFits[wearer].paperdoll;
  delete legacyIndex.wearableOutfits[wearer]['3834-5077-5397'].paperdoll;
  await writeJson(indexPath, legacyIndex);
  await unlink(fitLocalPath(runtime, compact));
  assert.deepEqual(await publishOriginalsPaperdollFits({ runtime, workspace }), { paperdollManifests: 1 });
  assert.deepEqual(JSON.parse(await readFile(indexPath, 'utf8')), updated);
  assert.deepEqual(await readFile(fitLocalPath(runtime, compact)), paperdollBytes);

  const firstPose = { ...frame, file: `${rootUrl}/art/walk-a-${digest(frameArt)}.png` };
  const secondPose = { ...firstPose, file: `${rootUrl}/art/walk-b-${digest(frameArt)}.png`, cy: 2 };
  const expanded = { ...fit, frames: { [wearer]: { ...fit.frames[wearer], 0: { 0: [firstPose, secondPose] } } } };
  const expandedBytes = JSON.stringify(expanded) + '\n';
  const expandedFile = `${rootUrl}/fits/fit-${wearer}-${digest(expandedBytes)}.json`;
  await writeFile(fitLocalPath(stage, firstPose.file), frameArt);
  await writeFile(fitLocalPath(stage, expandedFile), expandedBytes);
  await writeJson(bundlePath, { schemaVersion: 1, staged: true, wearableFits: { [wearer]: { file: expandedFile } } });

  await publishOriginalsWearableFits(bundlePath, { runtime, workspace, reuseActive: true });
  const next = JSON.parse(await readFile(indexPath, 'utf8'));
  assert.equal(next.wearableFits[wearer].paperdoll, compact);
  const { fit: extended } = await readWearableFit(runtime, wearer, next.wearableFits[wearer]);
  const [a, b] = extended.frames[wearer][0][0];
  assert.notEqual(a.file, b.file);
  assert.notEqual(a.cy, b.cy);
  assert.deepEqual(await readFile(fitLocalPath(runtime, a.file)), frameArt);
  assert.deepEqual(await readFile(fitLocalPath(runtime, b.file)), frameArt);
});
