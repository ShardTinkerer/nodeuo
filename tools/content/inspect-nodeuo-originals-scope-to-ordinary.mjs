import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { decodeUopAnimEntry } from '../../packages/extractor/anim-uop.js';
import { hashFileName } from '../../packages/extractor/hash.js';
import { readOriginalsIndex } from '../../packages/extractor/nodeuo-originals.mjs';
import sharp from '../../packages/extractor/safe-sharp.js';
import { openUop, readEntryContent } from '../../packages/extractor/uop.js';

const [installed, previousReport, output, ...requested] = process.argv.slice(2);
assert.ok(installed && previousReport && output && requested.length > 0);
const wanted = new Set(requested.map(Number));
assert.ok([...wanted].every(Number.isSafeInteger));
const publicRoot = resolve('apps/client/public');
const assets = resolve(publicRoot, 'assets');
const json = async path => JSON.parse(await readFile(path));
const index = await readOriginalsIndex();
const oracle = await json(previousReport);
const layout = await json(resolve(assets, 'nodeuo-originals-support/index.json'));
const mobile = await json(resolve(assets, layout.mobileIndex));
const authors = oracle.reports.filter(row => wanted.has(row.body) && row.geometry && !row.controls.length);
assert.equal(authors.length, wanted.size);
const physical = new Map();
const owners = new Map();
for (const { file } of Object.values(mobile.shards)) {
  const shard = await json(resolve(assets, file));
  for (const [id, entry] of Object.entries(shard.bodies)) {
    if (wanted.has(Number(id))) physical.set(Number(id), entry.actions);
    for (const clip of Object.values(entry.actions)) for (const frames of Object.values(clip.dirs)) {
      for (const row of frames) {
        if (!row?.customFile) continue;
        owners.set(row.customFile, (owners.get(row.customFile) ?? 0) + 1);
      }
    }
  }
}
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const sameWindow = (a, b) => a && b && ['w', 'h', 'cx', 'cy'].every(key => a[key] === b[key]);
const archives = [];
for (const i of [1,2,3,4,5,6]) {
  const name = `AnimationFrame${i}.uop`;
  try {
    const arc = await openUop(resolve(installed, name));
    archives.push({ name, fd: arc.fd, entries: new Map(arc.entries.map(entry => [entry.hash, entry])) });
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
const findings = [];
const approved = [];
try {
  for (const role of authors) {
    const { body, name } = role;
    const scoped = index.creatureAnimations[body];
    const bytes = await readFile(role.geometry);
    assert.equal(digest(bytes), scoped.nativeGeometry);
    const geometry = JSON.parse(bytes);
    const source = new Map(geometry.slots.map(row => [`${row.action}/${row.direction}/${row.frame}`, row]));
    const counts = {};
    const mark = key => { counts[key] = (counts[key] ?? 0) + 1; };
    for (const [a, clip] of Object.entries(physical.get(body) ?? {})) {
      const action = Number(a);
      const declared = geometry.groups?.[action];
      const virtual = `build/animationlegacyframe/${String(body).padStart(6, '0')}/${a.padStart(2, '0')}.bin`;
      const hash = hashFileName(virtual);
      const hits = archives.filter(archive => archive.entries.has(hash));
      for (const [d, native] of Object.entries(clip.dirs)) {
        const direction = Number(d);
        const output = scoped.actions?.[a]?.dirs?.[d];
        if (!output || output.length !== native.length || hits.length !== 1) {
          mark('noUniqueWholeClip');
          continue;
        }
        const hit = hits[0];
        const decoded = decodeUopAnimEntry(await readEntryContent(hit.fd, hit.entries.get(hash)), direction);
        if (decoded?.length !== native.length) {
          mark('differentArchivePhases');
          continue;
        }
        const proposed = [];
        let blocked = false;
        for (const [phase, route] of native.entries()) {
          const identity = source.get(`${a}/${d}/${phase}`);
          const raw = decoded[phase];
          const painted = output[phase];
          if (!route || !painted || !identity || !raw || !route.originalFile || !route.customFile
            || owners.get(route.customFile) !== 1
            || !sameWindow(raw, identity) || !sameWindow(raw, route)
            || (identity.archiveEntryHash ?? declared?.archiveEntryHash) !== hash.toString(16).padStart(16, '0')
            || (identity.sourceArchive ?? identity.file ?? declared?.file ?? geometry.archive) !== hit.name) {
            mark('unprovenNativeIdentity');
            blocked = true;
            break;
          }
          const stock = await sharp(resolve(assets, route.originalFile)).toColourspace('srgb').ensureAlpha()
            .raw().toBuffer();
          if (!stock.equals(raw.pixels)) {
            mark('decodedRasterDisagreed');
            blocked = true;
            break;
          }
          if (!index.replacements[route.customFile]) {
            proposed.push({ ...route, name, body, action, direction, phase, frameCount: native.length,
              source: route.customFile, paint: painted, archive: hit.name, hash: digest(stock) });
          }
        }
        if (!blocked) {
          mark('matchingClips');
          approved.push(...proposed);
        }
      }
    }
    findings.push({ body, name, ...counts, eligible: approved.filter(row => row.body === body).length });
  }
} finally {
  await Promise.all(archives.map(row => row.fd.close()));
}
assert.equal(new Set(approved.map(row => row.source)).size, approved.length);
await writeFile(resolve(output), JSON.stringify({ findings, approved }, null, 2) + '\n');
console.log(JSON.stringify(findings, null, 2));
