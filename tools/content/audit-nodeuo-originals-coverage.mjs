import { mkdir, opendir, readFile, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { readOriginalsIndex } from '../../packages/extractor/nodeuo-originals.mjs';
import { matchesOriginalsArtPath } from '../../packages/extractor/nodeuo-originals-art-path.mjs';
import { readOriginalsAuxiliaryBundle } from '../../packages/extractor/nodeuo-originals-auxiliary.mjs';
import { readWearableFit, verifyWearableFitImage } from '../../packages/extractor/nodeuo-originals-fits.mjs';
import { ORIGINALS_ACTIVE_CURSOR_ROLES, ORIGINALS_ACTIVE_LIGHTS } from '../../apps/client/src/assets/originals-auxiliary.js';
import sharp from '../../packages/extractor/safe-sharp.js';
import { FLAG_ARMOR, FLAG_WEARABLE, FLAG_WEAPON } from '../../apps/client/src/shared/tiledata-flags.js';
import { resolvedMobileBody } from '../../apps/client/src/assets/mobile-atlas.js';
import { parseOriginalCreatureAnimation, parseOriginalEquipmentAnimation } from '../../apps/client/src/assets/originals-creature-animations.js';

const repo = resolve(import.meta.dirname, '../..');
const publicRoot = resolve(repo, 'apps/client/public');
const assets = resolve(publicRoot, 'assets');
const runtime = resolve(publicRoot, 'custom/nodeuo-originals');
const auditDirectory = resolve(repo, 'artifacts/nodeuo-originals-world');
const readJSON = async path => JSON.parse(await readFile(path, 'utf8'));
const artRoot = '/custom/nodeuo-originals/art/';
const isArtFile = path => {
  const filename = typeof path === 'string' && /(?:^|\/)([0-9a-f]{64}\.png)$/.exec(path)?.[1];
  return Boolean(filename && matchesOriginalsArtPath(path, filename));
};
const authorizedSource = /^[0-9a-f]{64}$/;
const categories = {
  land: newGroup(), texmap: newGroup(), static: newGroup(), apparelStatic: newGroup(),
  gump: newGroup(), apparelGump: newGroup(), mobiles: newGroup(), apparelAnimation: newGroup(),
};

function newGroup() {
  return { required: 0, published: 0, missingExamples: [] };
}

function addToGroup(group, key, published) {
  group.required++;
  if (published) group.published++;
  else if (group.missingExamples.length < 12) group.missingExamples.push(key);
}

function wearableRoles(tileData, mobileIndex, gumps) {
  const animations = new Set();
  const gumpIds = new Set();
  const items = new Map();
  function register(animation, gump = animation) {
    if (animation > 0) animations.add(animation);
    if (gump >= 60000) gump -= 60000;
    else if (gump >= 50000) gump -= 50000;
    for (const candidate of [gump + 50000, gump + 60000]) {
      if (gump > 0 && gumps[candidate]) gumpIds.add(candidate);
    }
  }
  for (const [id, candidate] of Object.entries(tileData.statics)) {
    if (candidate.layer < 1 || candidate.layer > 29) continue;
    const flags = candidate.flags | 0;
    if (!(flags & (FLAG_WEARABLE | FLAG_WEAPON | FLAG_ARMOR))) continue;
    items.set(Number(id), { name: candidate.name, layer: candidate.layer });
    register(candidate.animId);
    const fallback = Number(id) + 50000;
    if (!candidate.animId && gumps[fallback]) gumpIds.add(fallback);
  }
  for (const bodyOverrides of Object.values(mobileIndex.equipConv ?? {})) {
    for (const [id, entry] of Object.entries(bodyOverrides)) {
      if (!items.has(Number(id))) continue;
      register(entry.animBody, entry.gump);
    }
  }
  const nativeAnimations = new Set();
  for (const id of animations) {
    nativeAnimations.add(id);
    nativeAnimations.add(resolvedMobileBody(mobileIndex, id));
  }
  return { animations: nativeAnimations, gumps: gumpIds, items };
}

async function verifyFullPack(replacements, bodyFrames, group) {
  const dimensions = new Map();
  const keys = Object.keys(replacements);
  let cursor = 0;
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (cursor < keys.length) {
      const key = keys[cursor++];
      const row = replacements[key];
      if (dimensions.has(row.file)) continue;
      const metadata = await sharp(resolve(publicRoot, row.file.slice(1))).metadata();
      dimensions.set(row.file, { width: metadata.width, height: metadata.height, format: metadata.format,
        hasAlpha: metadata.hasAlpha });
    }
  }));
  for (const [key, row] of Object.entries(replacements)) {
    const content = dimensions.get(row.file);
    if (content.format !== 'png' || content.width !== row.w * row.scale || content.height !== row.h * row.scale)
      throw new Error('Invalid size or image format: ' + key);
    if (bodyFrames.has(key) && !content.hasAlpha) throw new Error('Missing animation alpha channel: ' + key);
  }
  if (dimensions.size !== group.outputFiles) throw new Error('Output-file totals do not match the verified PNGs');
}

async function verifyPublishedFiles(replacements, expectedCount) {
  const remaining = new Set();
  for (const { file } of Object.values(replacements)) remaining.add(file.slice(artRoot.length));
  if (remaining.size !== expectedCount) throw new Error('Output-file totals do not match the catalog');

  async function scan(directory, prefix = '') {
    for await (const entry of await opendir(directory, { bufferSize: 1024 })) {
      const relative = `${prefix}${entry.name}`;
      if (entry.isDirectory()) {
        await scan(resolve(directory, entry.name), `${relative}/`);
      } else if (remaining.has(relative)) {
        if (entry.isFile() || (entry.isSymbolicLink() && (await stat(resolve(directory, entry.name))).isFile())) {
          remaining.delete(relative);
        }
      }
      if (!remaining.size) break;
    }
  }

  await scan(resolve(runtime, 'art'));
  if (remaining.size) throw new Error(`Missing ${remaining.size} published PNGs. First missing file: ${remaining.values().next().value}`);
}

async function auditAuxiliary() {
  const required = { cursorRoles: ORIGINALS_ACTIVE_CURSOR_ROLES.length, lightRoles: ORIGINALS_ACTIVE_LIGHTS.length };
  try {
    const { cursorNames, lightIds, files } = await readOriginalsAuxiliaryBundle(resolve(runtime, 'auxiliary/index.json'), assets);
    return { status: 'complete', active: required, cursorRoles: cursorNames.length, lightMasks: lightIds.length, atlases: files.length };
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return { status: 'incomplete', active: required, cursorRoles: 0, lightMasks: 0, atlases: 0 };
  }
}

async function auditWearableFits(descriptors, outfits) {
  const entries = [
    ...Object.entries(descriptors).map(([wearer, descriptor]) => ({ wearer, descriptor })),
    ...Object.entries(outfits).flatMap(([wearer, registry]) => Object.entries(registry)
      .map(([outfit, descriptor]) => ({ wearer, descriptor, outfit }))),
  ];
  const forms = await Promise.all(entries.map(async ({ wearer, descriptor, outfit }) =>
    ({ ...(await readWearableFit(runtime, Number(wearer), descriptor)), outfit })));
  const allFiles = new Set();
  const perWearer = [];
  for (const { fit, images, animationRows, outfit } of forms) {
    const pending = images.values();
    await Promise.all(Array.from({ length: 12 }, async () => {
      for (const row of pending) {
        if (!allFiles.has(row.file)) await verifyWearableFitImage(runtime, row);
        allFiles.add(row.file);
      }
    }));
    perWearer.push({ body: fit.wearer, ...(outfit ? { outfit } : {}), animationRows, fittedAnimations: Object.keys(fit.frames).length - 1,
      paperdollRows: Object.keys(fit.paperdolls).length });
  }
  return { imageFiles: allFiles.size, perWearer };
}

async function auditScopedAnimations(descriptors, parse, geometryKey) {
  const byBody = [];
  const output = new Set();
  for (const [id, descriptor] of Object.entries(descriptors)) {
    const body = Number(id);
    if (!parse(body, descriptor) || !authorizedSource.test(descriptor[geometryKey] ?? '')) {
      throw new Error(`Invalid registered animation ${id}`);
    }
    const groups = Object.values(descriptor.actions);
    const frames = groups.flatMap(({ dirs }) => Object.values(dirs).flat()).filter(Boolean);
    const byPath = new Map(frames.map(row => [row.file, row]));
    const pending = byPath.values();
    await Promise.all(Array.from({ length: 8 }, async () => {
      for (const row of pending) {
        if (!isArtFile(row.file)) throw new Error(`Invalid registered animation PNG ${row.file}`);
        const bytes = await readFile(resolve(publicRoot, row.file.slice(1)));
        if (!row.file.endsWith(`/${createHash('sha256').update(bytes).digest('hex')}.png`)) {
          throw new Error(`Invalid registered animation PNG ${row.file}`);
        }
        const metadata = await sharp(bytes).metadata();
        if (metadata.format !== 'png' || !metadata.hasAlpha || metadata.width !== row.w * 4 || metadata.height !== row.h * 4) {
          throw new Error(`Invalid registered animation geometry ${row.file}`);
        }
      }
    }));
    for (const file of byPath.keys()) output.add(file);
    byBody.push({ body, type: descriptor.type, animations: groups.length, frames: frames.length });
  }
  return { imageFiles: output.size, byBody };
}

const [catalog, tileData, index] = await Promise.all([
  readJSON(resolve(assets, 'nodeuo-originals-support/index.json')),
  readJSON(resolve(assets, 'tiledata.json')),
  readOriginalsIndex(),
]);
if (!catalog.complete || catalog.scale !== 4) throw new Error('A complete local technical 4× asset catalogue is required');
const [mobileIndex, tables] = await Promise.all([
  readJSON(resolve(assets, catalog.mobileIndex)),
  Promise.all(Object.entries(catalog.metadata).map(async ([name, file]) =>
    [name, (await readJSON(resolve(assets, file))).tiles])).then(entries => Object.fromEntries(entries)),
]);
const roles = wearableRoles(tileData, mobileIndex, tables.gump);
const replacements = index.replacements;
const keys = new Set();
const confirmed = new Set();
const verifiedGeometry = (row, frame, mobile) => {
  if (!row || row.scale !== 4 || !isArtFile(row.file) || !authorizedSource.test(row.source ?? '')) return false;
  if (!mobile || (row.cx === undefined && row.cy === undefined)) return row.w === frame.w && row.h === frame.h;
  return [row.w, row.h, row.cx, row.cy].every(Number.isSafeInteger) && row.w > 0 && row.h > 0;
};

function count(key, category, record, mobile = false) {
  if (typeof key !== 'string' || !key) throw new Error('A catalogue entry has no runtime image key');
  const present = verifiedGeometry(replacements[key], record, mobile);
  if (!keys.has(key)) {
    keys.add(key);
    addToGroup(categories[category], key, present);
    if (present) confirmed.add(key);
  } else if (!present) {
    if (confirmed.has(key)) throw new Error('Shared art key has incompatible dimensions: ' + key);
  }
  return present;
}

for (const [kind, records] of Object.entries(tables)) {
  for (const [id, record] of Object.entries(records)) {
    let category = kind;
    if (kind === 'static' && roles.items.has(Number(id) - 0x4000)) category = 'apparelStatic';
    if (kind === 'gump' && roles.gumps.has(Number(id))) category = 'apparelGump';
    count(record.file, category, record);
  }
}

const bodies = [];
const publishedMobileKeys = new Set();
for (const { file } of Object.values(mobileIndex.shards)) {
  const shard = await readJSON(resolve(assets, file));
  for (const [id, body] of Object.entries(shard.bodies)) {
    const animation = Number(id);
    const apparel = roles.animations.has(animation);
    const category = apparel ? 'apparelAnimation' : 'mobiles';
    const appearance = { body: animation, type: mobileIndex.mobTypes?.[id]?.type ?? null, apparel,
      required: 0, published: 0, groups: 0 };
    for (const action of Object.values(body.actions)) {
      appearance.groups++;
      for (const frames of Object.values(action.dirs)) {
        for (const frame of frames) {
          if (!frame?.customFile) continue;
          const present = count(frame.customFile, category, frame, true);
          appearance.required++;
          if (present) {
            appearance.published++;
            publishedMobileKeys.add(frame.customFile);
          }
        }
      }
    }
    if (appearance.required) bodies.push(appearance);
  }
}
if (keys.size !== catalog.totalSprites) {
  throw new Error('Catalogue declares ' + catalog.totalSprites + ' graphics; exact technical scan found ' + keys.size);
}

const extraKeys = Object.keys(replacements).filter(key => !keys.has(key));
const outputFiles = new Set([...confirmed].map(key => replacements[key].file)).size;
const [auxiliary, wearableFits, creatureAnimations, equipmentAnimations] = await Promise.all([
  auditAuxiliary(), auditWearableFits(index.wearableFits ?? {}, index.wearableOutfits ?? {}),
  auditScopedAnimations(index.creatureAnimations ?? {},parseOriginalCreatureAnimation,'nativeGeometry'),
  auditScopedAnimations(index.equipmentAnimations ?? {},parseOriginalEquipmentAnimation,'placementGeometry'),
]);
const unresolvedEquipmentBodies = [713,740].filter(body => !equipmentAnimations.byBody.some(row => row.body === body));
const report = {
  status: confirmed.size === keys.size && !extraKeys.length && auxiliary.status === 'complete' && !unresolvedEquipmentBodies.length
    ? 'catalog-covered' : 'incomplete',
  totalRequired: keys.size,
  totalPublished: confirmed.size,
  remaining: keys.size - confirmed.size,
  outputFiles,
  categories,
  auxiliary,
  wearableFits,
  creatureAnimations,
  equipmentAnimations: { ...equipmentAnimations, unresolvedEquipmentBodies },
  bodies: bodies.sort((a,b) => a.body - b.body),
  extraKeys: { count: extraKeys.length, samples: extraKeys.slice(0, 20) },
};
await mkdir(auditDirectory, { recursive: true });
await writeFile(resolve(auditDirectory, 'full-catalog-coverage.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ ...report, bodies: report.bodies.length }, null, 2));

const requireComplete = process.argv.includes('--require-complete');
if (requireComplete || process.argv.includes('--require-published-files')) {
  if (report.status !== 'catalog-covered') process.exitCode = 1;
  else if (requireComplete) await verifyFullPack(replacements, publishedMobileKeys, report);
  else await verifyPublishedFiles(replacements, report.outputFiles);
}
