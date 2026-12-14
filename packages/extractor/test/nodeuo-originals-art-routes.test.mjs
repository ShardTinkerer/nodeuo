import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { originalsBodyDirectory, originalsMobileDirectory, readOriginalsMobileRoutes } from '../nodeuo-originals-art-routes.mjs';

test('encodes safe paths for player, equipment, creature, and unknown animation bodies', () => {
  assert.equal(originalsBodyDirectory(400, { kind: 'HUMAN', name: 'Named actor' }), 'mobiles/player/0400-human-male');
  assert.equal(originalsBodyDirectory(0x2b6), 'mobiles/player/0694-gargoyle-male-ghost');
  assert.equal(originalsMobileDirectory(587, 4, 2, { kind: 'EQUIPMENT', name: '../Gargish Léather/Chest' }),
    'mobiles/equipment/0587-gargish-leather-chest/group-04/dir-2');
  assert.equal(originalsBodyDirectory(265, { kind: 'MONSTER', name: 'Hydra' }), 'mobs/0265-hydra');
  assert.equal(originalsBodyDirectory(185, { kind: 'HUMAN', name: 'Savage Rider' }), 'mobs/0185-savage-rider');
  assert.equal(originalsBodyDirectory(637, { kind: 'HUMAN', name: 'Spectral Armour' }), 'mobs/0637-spectral-armour');
  assert.equal(originalsBodyDirectory(637, { kind: 'EQUIPMENT', name: 'Sword' }), 'mobiles/equipment/0637-sword');
  assert.equal(originalsBodyDirectory(1650, { name: '../../../' }), 'mobs/body-1650');
  assert.throws(() => originalsMobileDirectory(265, '../', 2), TypeError);
});

test('loads native frames using canonical body families and one route per aliased key', async t => {
  const assets = await mkdtemp(join(tmpdir(), 'originals-art-routes-'));
  t.after(() => rm(assets, { recursive: true, force: true }));
  async function write(relative, data) {
    const file = join(assets, relative);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(data));
    return file;
  }
  const frame = name => ({ customFile: `gfxv2/ai4x/hd/mobiles/000/${name}.png` });
  const aliased = frame('shared');
  const shirt = frame('shirt');
  const dragon = frame('dragon');
  const ghost = frame('ghost');
  const dragonName = { 12: { name: 'Crimson Dragon', type: 'MONSTER' } };
  const definitions = await write('definitions.json', [
    { body: 265, kind: 'abscess', servuoPath: 'Mobiles/Named/Abscess.cs' },
    { body: 265, kind: 'crystal-hydra', servuoPath: 'Mobiles/Normal/CrystalHydra.cs' },
    { body: 265, kind: 'hydra', servuoPath: 'Mobiles/Normal/Hydra.cs' },
  ]);
  await write('tiledata.json', { statics: [{ animId: 587, name: 'Fitted Shirt' }, { animId: 265, name: 'Hydra Statue' }] });
  await write('nodeuo-originals-support/index.json', { mobileIndex: 'metadata/mobile.json' });
  await write('metadata/mobile.json', { mobTypes: { 265: { type: 'MONSTER' } },
    shards: { 0: { file: 'metadata/early.json' }, 4: { file: 'metadata/more.json' },
      9: { file: 'metadata/equipment.json' }, 10: { file: 'metadata/ghost.json' } } });
  await write('metadata/early.json', { bodies: { 12: { actions: { 25: { dirs: { 1: [dragon] } } } } } });
  await write('metadata/more.json', { bodies: { 265: { actions: { 1: { dirs: { 0: [aliased] } } } } } });
  await write('metadata/equipment.json', { bodies: { 587: { actions: { 4: { dirs: { 2: [shirt, aliased] } } } } } });
  await write('metadata/ghost.json', { bodies: { 694: { actions: { 4: { dirs: { 0: [ghost, aliased] } } } } } });
  const routes = await readOriginalsMobileRoutes(assets, dragonName, { definitionsPath: definitions });
  assert.deepEqual(routes, new Map([
    [dragon.customFile, 'mobs/0012-crimson-dragon/group-25/dir-1'],
    [aliased.customFile, 'mobs/0265-hydra/group-01/dir-0'],
    [shirt.customFile, 'mobiles/equipment/0587-fitted-shirt/group-04/dir-2'],
    [ghost.customFile, 'mobiles/player/0694-gargoyle-male-ghost/group-04/dir-0'],
  ]));
});
