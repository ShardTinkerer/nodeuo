// Preserve the atlas addresses used as lookup keys by a private art pack.
// Run once with the ORIGINAL atlas index, before upgrading an older pack.
// No PNGs, client files or game data are copied to the repository.
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { replaceFile } from './immutable-file.js';

const json = async file => JSON.parse(await readFile(file, 'utf8'));
export async function indexMobileKeys(source, pack) {
  const index = await json(source);
  const art = await json(path.join(pack, 'index.json'));
  if (index.format !== 'nodeuo.mobile-atlas-shards' || index.atlasW !== 4096 ||
      index.atlasH !== 4096 || index.shardSize !== 64 || !/^[a-f0-9]{64}$/.test(index.revision) ||
      art.format !== 'nodeuo.original-art') throw Error('Expected the source mobile atlas and an Originals folder');
  const folder = path.join(pack, 'animation-keys');
  await mkdir(folder, { recursive: true });
  const result = { version: 1, revision: index.revision, art: art.updatedAt, shards: {} };
  let frames = 0;
  for (const [group, row] of Object.entries(index.shards)) {
    if (!/^\d+$/.test(group)) throw Error('Invalid mobile group');
    const raw = await readFile(path.join(path.dirname(source), path.basename(row.file)));
    if (createHash('sha256').update(raw).digest('hex') !== row.sha256) throw Error('Source shard hash mismatch');
    const { bodies } = JSON.parse(raw);
    const entries = {};
    for (const [body, { actions }] of Object.entries(bodies)) {
      for (const [action, { dirs }] of Object.entries(actions)) {
        for (const [dir, cycle] of Object.entries(dirs)) {
          entries[body + '/' + action + '/' + dir] = cycle.map(f => {
            if (!f) return null;
            frames++;
            // One exact integer per cell. Page uses up to 9 bits, U and
            // V use 12 each and the two dimensions use 10 each.
            if (![f.page, f.u, f.v, f.w, f.h].every(Number.isInteger) ||
                f.page < 0 || f.page >= 512 || f.u < 0 || f.v < 0 ||
                f.w <= 0 || f.h <= 0 || f.w >= 1024 || f.h >= 1024 ||
                f.u + f.w > 4096 || f.v + f.h > 4096) throw Error('Unsupported atlas geometry');
            return (((f.page * 4096 + f.u) * 4096 + f.v) * 1024 + f.w) * 1024 + f.h;
          });
        }
      }
    }
    const data = JSON.stringify(entries);
    const hash = createHash('sha256').update(data).digest('hex');
    result.shards[group] = { sha256: hash, bytes: Buffer.byteLength(data) };
    await writeFile(path.join(folder, hash + '.json'), data);
  }
  if (!frames) throw Error('No mobile frames found');
  const destination = path.join(folder, 'index.json');
  await writeFile(destination + '.next', JSON.stringify(result));
  await replaceFile(destination + '.next', destination);
  return { frames, shards: Object.keys(result.shards).length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2] || !process.argv[3]) throw Error('Expected source mobiles-atlas-index.json and Originals folder');
  console.log(await indexMobileKeys(process.argv[2], process.argv[3]));
}
