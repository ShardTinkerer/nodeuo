import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { ORIGINAL_TIMBER_WOLF_BODY, parseOriginalCreatureAnimation } from '../../../apps/client/src/assets/originals-creature-animations.js';
import { publishOriginalsCreatureAnimation } from '../nodeuo-originals.mjs';
import sharp from '../safe-sharp.js';

const writeJson = (file, value) => writeFile(file, JSON.stringify(value));

test('preserves the Timber Wolf’s single native direction and rejects an invented slot', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'nodeuo-originals-wolf-'));
  t.after(() => {
    assert.match(basename(directory), /^nodeuo-originals-wolf-/);
    return rm(directory, { recursive: true, force: true });
  });
  const assets = join(directory, 'assets');
  const support = join(assets, 'nodeuo-originals-support');
  const runtime = join(directory, 'runtime');
  const workspace = join(directory, 'workspace');
  await Promise.all([mkdir(runtime), mkdir(support, { recursive: true })]);
  const body = ORIGINAL_TIMBER_WOLF_BODY;
  const source = 'nodeuo-originals-support/mobile-3.json';
  const slot = (action, direction) => ({ body, action, direction, frame: 0, w: 2, h: 2, cx: 1, cy: -1,
    source: `gfxv2/ai4x/hd/mobiles/051/${action}-${direction}-2-2.png` });
  const slots = [...Array.from({ length: 5 }, (_, direction) => slot(2, direction)), slot(4, 0)];
  const nativeActions = Object.fromEntries([...Map.groupBy(slots, row => row.action)].map(([action, rows]) =>
    [action, { dirs: Object.fromEntries(rows.map(row => [row.direction, [{ customFile: row.source }]])) }]));
  const index = join(runtime, 'index.json');
  const bundle = join(directory, 'bundle.json');
  const writeStage = rows => Promise.all([
    writeJson(join(directory, 'native-geometry.json'), { body, type: 'ANIMAL', source, sourceBody: body,
      slotCount: rows.length, slots: rows }),
    writeJson(join(directory, 'recipe.json'), { tiles: rows.map(({ source: _, ...target }) =>
      ({ image: 'frame.png', targets: [{ kind: 'mobiles', ...target }] })) }),
  ]);
  await Promise.all([
    writeJson(index, { schemaVersion: 2, format: 'nodeuo.original-art', shards: {}, artLayout: 'organized-v1' }),
    writeJson(bundle, { schemaVersion: 1, body, type: 'ANIMAL', name: 'Timber Wolf',
      geometry: 'native-geometry.json', recipe: 'recipe.json' }),
    writeJson(join(support, 'index.json'), { complete: true, scale: 4, mobileIndex: 'nodeuo-originals-support/mobile.json' }),
    writeJson(join(support, 'mobile.json'), { shardSize: 64, mobTypes: { [body]: { type: 'ANIMAL' } },
      shards: { 3: { file: source } } }),
    writeJson(join(assets, source), { bodies: { [body]: { actions: nativeActions } } }),
    sharp({ create: { width: 8, height: 8, channels: 4, background: '#71705f' } }).png().toFile(join(directory, 'frame.png')),
    writeStage(slots),
  ]);

  const publish = () => publishOriginalsCreatureAnimation(bundle, { assets, runtime, workspace });
  assert.equal((await publish()).frameCount, 6);
  const published = await readFile(index, 'utf8');
  const registered = JSON.parse(published).creatureAnimations;
  assert.deepEqual(Object.keys(registered), [String(body)]);
  const parsed = parseOriginalCreatureAnimation(body, registered[body]);
  assert.deepEqual(Object.keys(parsed.actions[4].dirs), ['0']);
  assert.equal(parsed.actions[4].dirs[0].length, 1);
  assert.equal(parseOriginalCreatureAnimation(body + 1, registered[body]), null);
  await writeStage([...slots.slice(0, -1), slot(4, 1)]);
  await assert.rejects(publish(), /Incorrect native Timber Wolf frame 4\/1\/0/);
  await writeStage(slots.slice(0, -1));
  await assert.rejects(publish(), /Incomplete native Timber Wolf frame set/);
  assert.equal(await readFile(index, 'utf8'), published);
});
