import { describe, it, expect } from 'vitest';
import { mkdtemp, mkdir, writeFile, readFile, rm, stat } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import sharp from '../safe-sharp.js';

const run = promisify(execFile);
const repository = resolve(import.meta.dirname, '../../..');
const parent = resolve(repository, '.profiles');
describe('GFX v2 export', () => {
  it('preserves source art, crops each sprite, keeps frame origins and resumes completed pages', async () => {
    await mkdir(parent, { recursive: true });
    const source = await mkdtemp(resolve(parent, 'gfxv2-test-'));
    if (!resolve(source).startsWith(`${parent}${sep}`)) throw new Error('fixture outside profiling directory');
    try {
      const raw = Buffer.alloc(8 * 8 * 4);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const p = (y * 8 + x) * 4;
        raw[p] = x >= y ? 230 : 20; raw[p + 1] = 40; raw[p + 2] = 30; raw[p + 3] = 255;
      }
      const png = await sharp(raw, { raw: { width: 8, height: 8, channels: 4 } }).png().toBuffer();
      for (const [kind, padding] of [['land', 2], ['static', 3], ['gump', 3], ['texmap', 2]]) {
        await writeFile(resolve(source, `${kind}-atlas-${'0'.repeat(padding)}.png`), png);
        await writeFile(resolve(source, `${kind}-atlas.json`), JSON.stringify({ tileW: 4, tileH: 4,
          tiles: { 12: { page: 0, u: 2, v: 1, w: 4, h: 4 } } }));
      }
      await writeFile(resolve(source, 'mobile.png'), png);
      const shard = { schemaVersion: 1, group: 0, shardSize: 64, bodies: {
        1: { actions: { 0: { dirs: { 0: [null, { page: 0, u: 1, v: 2, w: 4, h: 4, cx: 3, cy: -7 }] } } } },
      } };
      await writeFile(resolve(source, 'body.json'), JSON.stringify(shard));
      await writeFile(resolve(source, 'mobiles-atlas-index.json'), JSON.stringify({ schemaVersion: 4,
        format: 'nodeuo.mobile-atlas-shards', shardSize: 64, pages: { 0: { file: 'mobile.png' } }, shards: { 0: { file: 'body.json' } } }));
      const originalHash = createHash('sha256').update(await readFile(resolve(source, 'body.json'))).digest('hex');
      const script = resolve(repository, 'packages/extractor/gfxv2.mjs');
      await run(process.execPath, [script, '--source', source, '--jobs', '2']);
      const index = JSON.parse(await readFile(resolve(source, 'gfxv2/index.json')));
      expect(index.complete).toBe(true); expect(index.totalSprites).toBe(5);
      const original = await sharp(resolve(source, 'gfxv2/original/gump/000c.png')).raw().toBuffer();
      const expected = await sharp(png).extract({ left: 2, top: 1, width: 4, height: 4 }).raw().toBuffer();
      expect(original.equals(expected)).toBe(true);
      expect(await sharp(resolve(source, 'gfxv2/hd/gump/000c.png')).metadata()).toMatchObject({ width: 8, height: 8 });
      const mobileIndex = JSON.parse(await readFile(resolve(source, 'gfxv2/meta/mobiles-index.json')));
      const body = JSON.parse(await readFile(resolve(source, mobileIndex.shards[0].file)));
      expect(body.bodies[1].actions[0].dirs[0][0]).toBeNull();
      expect(body.bodies[1].actions[0].dirs[0][1]).toMatchObject({ w: 4, h: 4, cx: 3, cy: -7, customScale: 2 });
      expect(createHash('sha256').update(await readFile(resolve(source, 'body.json'))).digest('hex')).toBe(originalHash);
      const sprite = resolve(source, 'gfxv2/hd/gump/000c.png');
      const before = (await stat(sprite)).mtimeMs;
      await run(process.execPath, [script, '--source', source, '--jobs', '2']);
      const resumed = JSON.parse(await readFile(resolve(source, 'gfxv2/index.json')));
      expect(resumed.reusedPages).toBe(5); expect((await stat(sprite)).mtimeMs).toBe(before);
    } finally {
      await rm(source, { recursive: true, force: true });
    }
  }, 30000);
});
