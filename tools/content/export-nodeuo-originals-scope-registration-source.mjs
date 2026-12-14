import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { decodeUopAnimEntry } from '../../packages/extractor/anim-uop.js';
import { readOriginalsIndex } from '../../packages/extractor/nodeuo-originals.mjs';
import sharp from '../../packages/extractor/safe-sharp.js';
import { openUop, readEntryContent } from '../../packages/extractor/uop.js';

const [installation, previousReport, ordinaryProof, folder, ...args] = process.argv.slice(2);
assert.ok(installation && previousReport && ordinaryProof && folder && args.length);
const ids = new Set(args.map(Number));
assert.ok([...ids].every(Number.isSafeInteger));
const destination = resolve(folder);
const load = async path => JSON.parse(await readFile(path));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const { reports } = await load(previousReport);
const { approved } = await load(ordinaryProof);
const active = await readOriginalsIndex();
const targetKey = ({ body, action, direction, frame }) => `${body}/${action}/${direction}/${frame}`;
const ordinary = new Map(approved.map(row => [targetKey({ ...row, frame: row.phase }), row]));
const roles = reports.filter(row => ids.has(row.body));
assert.equal(roles.length, ids.size);

const archives = new Map();
async function sourceArchive(name) {
  assert.match(name, /^AnimationFrame[1-6]\.uop$/i);
  if (!archives.has(name)) archives.set(name, openUop(resolve(installation, name)).then(x =>
    ({ fd: x.fd, entries: new Map(x.entries.map(row => [row.hash, row])) })));
  return archives.get(name);
}
const result = {};
await mkdir(destination, { recursive: true });
try {
  for (const { body, geometry, name } of roles) {
    const scope = active.creatureAnimations[body];
    assert.ok(scope && geometry);
    const bytes = await readFile(geometry);
    assert.equal(digest(bytes), scope.nativeGeometry);
    const author = JSON.parse(bytes);
    assert.equal(author.body, body);
    const slotGroups = Map.groupBy(author.slots, row => row.action);
    const rows = [], held = [];
    for (const [action, group] of slotGroups) {
      const declared = author.groups?.[action];
      if (declared?.count !== undefined) assert.equal(declared.count, group.length);
      const getArchive = slot => slot.sourceArchive ?? slot.file ?? declared?.file ?? author.archive;
      const getHash = slot => slot.archiveEntryHash ?? declared?.archiveEntryHash;
      const file = getArchive(group[0]);
      const entry = getHash(group[0]);
      if (typeof file !== 'string' || typeof entry !== 'string'
        || group.some(slot => getArchive(slot) !== file || getHash(slot) !== entry)) {
        held.push({ action, reason: 'Multiple or missing source identities', positions: group.length });
        continue;
      }
      const map = await sourceArchive(file);
      const record = map.entries.get(BigInt('0x' + entry));
      if (!record) {
        held.push({ action, reason: 'Named archive entry absent', positions: group.length });
        continue;
      }
      const data = await readEntryContent(map.fd, record);
      const staged = [];
      for (const [direction, phases] of Map.groupBy(group, slot => slot.direction)) {
        const decoded = decodeUopAnimEntry(data, direction);
        for (const slot of phases) {
          const native = decoded?.[slot.frame];
          if (!native || !['w', 'h', 'cx', 'cy'].every(field => native[field] === slot[field])) continue;
          const key = targetKey(slot);
          const exact = ordinary.get(key);
          if (exact) assert.equal(digest(native.pixels), exact.hash, key);
          staged.push({ slot, native, exact, length: decoded.length });
        }
      }
      if (staged.length !== group.length) {
        held.push({ action, reason: 'Archive changed signed frame rectangles', positions: group.length });
        continue;
      }
      for (let i = 0; i < staged.length; i += 12) {
        const registered = await Promise.all(staged.slice(i, i+12).map(async ({ slot, native, exact, length }) => {
          let source = exact ? resolve('apps/client/public/assets', exact.originalFile) : null;
          if (!source) {
            source = resolve(destination, `${slot.body}-${slot.action}-${slot.direction}-${slot.frame}.png`);
            await sharp(native.pixels, { raw: { width: native.w, height: native.h, channels: 4 } })
              .png({ compressionLevel: 3 }).toFile(source);
          }
          return { ...slot, phase: slot.frame, frameCount: length, originalFile: source,
            nativeHash: digest(native.pixels), ordinaryKey: exact?.source ?? null };
        }));
        rows.push(...registered);
      }
    }
    result[body] = { name, type: scope.type, scopedDescriptor: scope, layout: author,
      layoutFile: resolve(geometry), rows, held };
  }
} finally {
  await Promise.all([...archives.values()].map(async job => {
    try { await (await job).fd.close(); } catch { /* previously reported */ }
  }));
}
await writeFile(resolve(destination, 'reference.json'), JSON.stringify({ bodies: result }, null, 2) + '\n');
for (const [body, row] of Object.entries(result)) console.log(JSON.stringify({
  body: Number(body), physical: row.rows.length, flatReady: row.rows.filter(frame => frame.ordinaryKey).length,
  expectedScope: row.layout.slots.length, held: row.held,
}));
