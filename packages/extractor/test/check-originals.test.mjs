import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from '../safe-sharp.js';
import { checkOriginals } from '../check-originals.mjs';
import { ORIGINALS_ROOT, originalArtShardPath } from '../../../apps/client/src/assets/original-art-index.js';

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'nodeuo-test-originals-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'art'));
  await mkdir(join(root, 'manifests'));
  const replacements = {},
    images = [];
  for (const [id, color] of [
    ['0001', 'red'],
    ['0002', 'green'],
  ]) {
    const bytes = await sharp({ create: { width: 8, height: 8, channels: 4, background: color } })
      .png()
      .toBuffer();
    const name = hash(bytes) + '.png';
    const file = join(root, 'art', name);
    images.push(file);
    await writeFile(file, bytes);
    replacements['gfxv2/ai4x/hd/land/' + id + '.png'] = {
      file: ORIGINALS_ROOT + 'art/' + name,
      w: 2,
      h: 2,
      scale: 4,
      source: id,
    };
  }
  const shard = JSON.stringify({
    schemaVersion: 1,
    format: 'nodeuo.original-art-shard',
    key: 'land/00',
    replacements,
  });
  const file = originalArtShardPath('land/00', hash(shard)),
    path = join(root, file.slice(ORIGINALS_ROOT.length));
  await writeFile(path, shard);
  const index = JSON.stringify({
    schemaVersion: 2,
    format: 'nodeuo.original-art',
    updatedAt: '2026-03-16T12:06:00Z',
    shards: { 'land/00': { count: 2, file } },
    counts: { replacementTargets: 2, sourceCells: 2, outputFiles: 2 },
  });
  await writeFile(join(root, 'index.json'), index);
  return { root, images, path, sha: hash(index) };
}
test('absent packs are optional unless required', async (t) => {
  const { root } = await fixture(t);
  const missing = join(root, 'absent');
  assert.deepEqual(await checkOriginals({ root: missing }), { installed: false });
  await assert.rejects(checkOriginals({ root: missing, required: true }));
});
test('checks 4× PNGs, revision pins and immutable manifest membership', async (t) => {
  const { root, path, sha } = await fixture(t);
  const report = await checkOriginals({ root, expect: sha, full: true });
  assert.equal(report.imagesChecked, 2);
  assert.equal(report.manifests, 2);
  assert.equal(report.revision, 'v2 · 2026-03-16 12:06 UTC');
  await assert.rejects(checkOriginals({ root, expect: '0'.repeat(64) }), /Wrong Originals version/);
  await writeFile(path, '{}');
  await assert.rejects(checkOriginals({ root }), /contents changed/);
});
test('a later damaged PNG fails the full check even when a family sample is healthy', async (t) => {
  const { root, images } = await fixture(t);
  await writeFile(images[1], 'bad');
  const report = await checkOriginals({ root });
  assert.equal(report.imagesChecked, 1);
  await assert.rejects(checkOriginals({ root, full: true }), /Changed PNG/);
});
