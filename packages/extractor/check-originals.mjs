import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import {
  ORIGINALS_FILE,
  ORIGINALS_PAPERDOLL_FIT_FORMAT,
  ORIGINALS_PAPERDOLL_FIT_PATH,
  originalsRevision,
  isOriginalsRecordMap,
  originalsOutfitKey,
} from '../../apps/client/src/assets/original-art-index.js';
import {
  parseLeafRoofPlacements,
  validLeafRoofPlacementPath,
} from '../../apps/client/src/assets/originals-roof-placements.js';
import {
  parseOriginalCreatureAnimation,
  parseOriginalEquipmentAnimation,
} from '../../apps/client/src/assets/originals-creature-animations.js';
import { readOriginalsManifest, readOriginalsShard } from './nodeuo-originals.mjs';
import { fitLocalPath, readWearableFit } from './nodeuo-originals-fits.mjs';
import sharp from './safe-sharp.js';

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
function validate(ok, why) {
  if (!ok) throw Error(why);
}
const published = resolve(import.meta.dirname, '../../apps/client/public/custom/nodeuo-originals');
const contentId = (file) => /[/-]([a-f0-9]{16,64})\.(?:png|json)$/.exec(file)?.[1];

// Never write into the publication, stage files or touch .sources. Only
// follow descriptors accepted by the same parsers as the web client.
export async function checkOriginals({ root = published, full = false, required = false, expect } = {}) {
  if (expect !== undefined)
    validate(/^[0-9a-f]{64}$/i.test(expect), 'Expected the 64-character SHA-256 of index.json.');
  try {
    await stat(root);
  } catch (e) {
    if (e.code !== 'ENOENT' || required || expect) throw e;
    return { installed: false };
  }
  const { index, bytes } = await readOriginalsManifest(root);
  const revision = originalsRevision(index),
    sha256 = digest(bytes);
  validate(
    !expect || sha256 === expect.toLowerCase(),
    'Wrong Originals version. Installed ' + revision + ' SHA-256 ' + sha256,
  );
  const sources = new Set(),
    seen = new Set(),
    samples = new Set();
  let replacementTargets = 0,
    imagesChecked = 0,
    unhashed = 0,
    manifests = 1;
  const pending = [];
  async function png({ file, w, h }) {
    const data = await readFile(fitLocalPath(root, file));
    const hash = contentId(file);
    if (hash) validate(digest(data).startsWith(hash), 'Changed PNG ' + file);
    else unhashed++;
    const meta = await sharp(data).metadata();
    validate(
      meta.format === 'png' && meta.width === w * 4 && meta.height === h * 4,
      'Wrong PNG geometry ' + file,
    );
    imagesChecked++;
  }
  const flush = () => Promise.all(pending.splice(0).map(png));
  function image(row, group) {
    const { file, w, h, scale } = row ?? {};
    validate(
      typeof file === 'string' &&
        ORIGINALS_FILE.test(file) &&
        Number.isSafeInteger(w) &&
        w > 0 &&
        w <= 8192 &&
        Number.isSafeInteger(h) &&
        h > 0 &&
        h <= 8192 &&
        scale === 4,
      'Invalid 4× asset in ' + group + ' ' + file,
    );
    if (seen.has(file)) return;
    seen.add(file);
    if (!full && samples.has(group)) return;
    samples.add(group);
    pending.push(row);
    if (pending.length >= 8) return flush();
  }
  async function catalog(rows, group) {
    for (const [key, row] of Object.entries(rows)) {
      const task = image(row, group || key.split('/')[3]);
      if (task) await task;
      replacementTargets++;
      if (row.source) sources.add(row.source);
    }
    await flush();
  }
  if (index.schemaVersion === 1) await catalog(index.replacements);
  else
    for (const [key, desc] of Object.entries(index.shards)) {
      await catalog(await readOriginalsShard(root, key, desc), key.split('/')[0]);
      manifests++;
    }
  validate(replacementTargets > 0, 'Empty Originals catalogue');
  const counts = { replacementTargets, sourceCells: sources.size, outputFiles: seen.size };
  sources.clear();
  if (index.schemaVersion === 2 || index.counts)
    for (const [k, v] of Object.entries(counts)) {
      validate(v === index.counts?.[k], 'Originals total differs for ' + k + ' (' + v + ')');
    }
  async function document(file) {
    const data = await readFile(fitLocalPath(root, file));
    validate(digest(data).startsWith(contentId(file)), 'Changed descriptor ' + file);
    manifests++;
    return JSON.parse(data);
  }
  async function paperdoll(id, file) {
    validate(ORIGINALS_PAPERDOLL_FIT_PATH.exec(file)?.[1] === id, 'Invalid paperdoll path for ' + id);
    const doc = await document(file);
    validate(
      doc.schemaVersion === 1 &&
        doc.format === ORIGINALS_PAPERDOLL_FIT_FORMAT &&
        doc.wearer === +id &&
        isOriginalsRecordMap(doc.paperdolls),
      'Invalid paperdoll ' + id,
    );
    for (const row of Object.values(doc.paperdolls)) {
      const task = image(row, 'paperdolls');
      if (task) await task;
    }
    await flush();
  }
  async function fit(id, desc) {
    const { images } = await readWearableFit(root, +id, desc);
    manifests++;
    for (const row of images.values()) {
      const task = image(row, 'fits');
      if (task) await task;
    }
    await flush();
    if (desc.paperdoll) await paperdoll(id, desc.paperdoll);
  }
  for (const [id, desc] of Object.entries(index.wearableFits ?? {})) await fit(id, desc);
  for (const [id, desc] of Object.entries(index.paperdollFits ?? {})) await paperdoll(id, desc.file);
  for (const [id, outfits] of Object.entries(index.wearableOutfits ?? {}))
    for (const [key, desc] of Object.entries(outfits)) {
      validate(originalsOutfitKey(key.split('-').map(Number)) === key, 'Invalid outfit key ' + key);
      await fit(id, desc);
    }
  for (const [group, parse] of [
    ['creatureAnimations', parseOriginalCreatureAnimation],
    ['equipmentAnimations', parseOriginalEquipmentAnimation],
  ]) {
    for (const [id, doc] of Object.entries(index[group] ?? {})) {
      validate(parse(+id, doc), 'Invalid ' + group + ' body ' + id);
      for (const act of Object.values(doc.actions))
        for (const rows of Object.values(act.dirs))
          for (const row of rows) {
            if (!row) continue;
            const task = image(row, group);
            if (task) await task;
          }
      await flush();
    }
  }
  if (index.leafRoofPlacements) {
    const { file } = index.leafRoofPlacements;
    validate(validLeafRoofPlacementPath(file), 'Invalid roof path');
    const doc = await document(file);
    validate(parseLeafRoofPlacements(doc), 'Invalid roof placements');
    for (const group of Object.values(doc.art))
      for (const row of Object.values(group)) {
        const task = image(row, 'roofs');
        if (task) await task;
      }
    await flush();
  }
  validate(
    digest(await readFile(resolve(root, 'index.json'))) === sha256,
    'Publication changed while checking. Retry.',
  );
  return {
    installed: true,
    revision,
    sha256,
    full,
    manifests,
    imagesChecked,
    referencedImages: seen.size,
    unhashed,
    counts,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values } = parseArgs({
      options: {
        root: { type: 'string' },
        full: { type: 'boolean' },
        required: { type: 'boolean' },
        expect: { type: 'string' },
        json: { type: 'boolean' },
        help: { type: 'boolean' },
      },
    });
    if (values.help)
      console.log('pnpm originals:check [--root DIR] [--expect SHA256] [--full] [--required] [--json]');
    else {
      const report = await checkOriginals(values);
      if (values.json) console.log(JSON.stringify(report));
      else if (!report.installed)
        console.log('Optional Originals folder absent. Classic graphics available.');
      else
        console.log(
          'NodeUO Originals ' +
            report.revision +
            '\nSHA-256 ' +
            report.sha256 +
            '\n' +
            report.manifests +
            ' manifests verified. ' +
            report.imagesChecked +
            ' / ' +
            report.referencedImages +
            ' PNGs checked (' +
            (report.full ? 'full' : 'sample') +
            ', ' +
            report.unhashed +
            ' without embedded hash).',
        );
    }
  } catch (e) {
    console.error('Originals check failed. ' + e.message);
    process.exitCode = 1;
  }
}
