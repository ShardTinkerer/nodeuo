import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from '../../packages/extractor/safe-sharp.js';
import { readOriginalsIndex } from '../../packages/extractor/nodeuo-originals.mjs';

const [output] = process.argv.slice(2);
assert.ok(output, 'Pass a report destination');
const assets = resolve('apps/client/public/assets');
const json = async path => JSON.parse(await readFile(path));
const catalog = await json(resolve(assets, 'nodeuo-originals-support/index.json'));
const mobileIndex = await json(resolve(assets, catalog.mobileIndex));
const { replacements } = await readOriginalsIndex();
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const knownEmpty = new Map();
const authoredAliases = new Map(), transparent = new Map(), ambiguous = new Set();
const backed = new Set();
let bytesCompared = 0, gaps = 0, parsedBodies = 0;

async function scanBody(body, actions) {
  const groups = new Map(), requested = new Map();
  for (const [action, clip] of Object.entries(actions)) {
    for (const [direction, phases] of Object.entries(clip.dirs)) {
      for (const [frame, row] of phases.entries()) {
        if (!row?.customFile || !row.originalFile) continue;
        const shape = [row.w, row.h, row.cx, row.cy].join('/');
        const role = { kind: 'mobiles', body, action: Number(action), direction: Number(direction), frame };
        const entry = { target: role, source: row.customFile,
          originalFile: row.originalFile, shape, w: row.w, h: row.h,
          author: replacements[row.customFile]?.file ?? null };
        const group = groups.get(shape) ?? [];
        group.push(entry);
        groups.set(shape, group);
        if (!entry.author && !requested.has(entry.source)) requested.set(entry.source, entry);
      }
    }
  }
  if (!requested.size) return;
  parsedBodies++;
  gaps += requested.size;
  const pool = [...groups.values()].flatMap(group => group.some(entry => !entry.author) ? group : []);
  const imageHashes = new Map();
  const checksumMatches = new Map();
  for (let start = 0; start < pool.length; start += 24) {
    for (const item of await Promise.all(pool.slice(start, start + 24).map(async entry => {
      if (!imageHashes.has(entry.originalFile)) {
        imageHashes.set(entry.originalFile, readFile(resolve(assets, entry.originalFile)).then(bytes => {
          bytesCompared += bytes.length;
          const hash = digest(bytes);
          if (!entry.author && bytes.length < 768 && !knownEmpty.has(hash)) {
            knownEmpty.set(hash, sharp(bytes).toColourspace('srgb').ensureAlpha().raw().toBuffer()
              .then(pixels => !pixels.some((value, index) => index % 4 === 3 && value > 0)));
          }
          return hash;
        }));
      }
      const hash = await imageHashes.get(entry.originalFile);
      return { ...entry, hash };
    }))) {
      const key = item.shape + '/' + item.hash;
      const group = checksumMatches.get(key) ?? { owners: new Set(), gaps: new Map() };
      if (item.author) group.owners.add(item.author);
      else group.gaps.set(item.source, item);
      checksumMatches.set(key, group);
    }
  }
  for (const group of checksumMatches.values()) {
    for (const [source, item] of group.gaps) {
      assert.equal(!!replacements[source], false);
      const { target, originalFile, shape, hash, w, h } = item;
      const witness = { target, source, originalFile, shape, nativeHash: hash, w, h };
      if (group.owners.size === 1) {
        const [image] = group.owners;
        const previous = authoredAliases.get(source);
        if (previous && previous.image !== image) ambiguous.add(source);
        else authoredAliases.set(source, { ...witness, image });
        backed.add(source);
      } else if (group.owners.size > 1) {
        ambiguous.add(source);
      } else if (await knownEmpty.get(hash)) {
        transparent.set(source, witness);
      }
    }
  }
}

for (const { file } of Object.values(mobileIndex.shards)) {
  const shard = await json(resolve(assets, file));
  for (const [id, body] of Object.entries(shard.bodies)) await scanBody(Number(id), body.actions);
}
for (const key of ambiguous) authoredAliases.delete(key);
for (const key of backed) transparent.delete(key);
const summary = { parsedBodies, gaps, bytesCompared, authoredAliases: authoredAliases.size,
  nativeEmpty: transparent.size, ambiguous: ambiguous.size };
await writeFile(resolve(output), JSON.stringify({
  summary, aliases: [...authoredAliases.values()], transparent: [...transparent.values()],
}));
console.log(JSON.stringify(summary));
