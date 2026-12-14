#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { equipmentPaperdollGump, resolveEquipmentConversion } from '../../apps/client/src/assets/equipment-art.js';
import {
  ORIGINALS_FILE, ORIGINALS_PAPERDOLL_FIT_FORMAT, ORIGINALS_PAPERDOLL_FIT_PATH, ORIGINALS_ROOT,
  isCanonicalPaperdollRegistration, isOriginalsRecordMap, validOriginalsDyeMix,
} from '../../apps/client/src/assets/original-art-index.js';
import { validOriginalsFitItemOverrides } from '../../apps/client/src/assets/originals-fit-item-overrides.js';
import { HUMANOID_BODIES } from '../../apps/client/src/shared/bodies.js';
import { LAYER_ONE_HANDED, LAYER_TWO_HANDED } from '../../apps/client/src/shared/layers.js';

const root = resolve(import.meta.dirname, '../..');
const { values } = parseArgs({ options: {
  public: { type: 'string', default: resolve(root, 'apps/client/public') },
  index: { type: 'string' },
  out: { type: 'string' },
} });
const publicRoot = resolve(values.public);
const indexPath = values.index ? resolve(values.index) : resolve(publicRoot, `.${ORIGINALS_ROOT}index.json`);
const destination = values.out && resolve(values.out);
if (destination === indexPath) throw new Error('Choose an output path separate from the paperdoll index');

const readJson = async path => JSON.parse(await readFile(path, 'utf8'));
const [index, tiledata, gumpAtlas, mobilesAtlas] = await Promise.all([
  readJson(indexPath),
  readJson(resolve(publicRoot, 'assets/tiledata.json')),
  readJson(resolve(publicRoot, 'assets/gump-atlas.json')),
  readJson(resolve(publicRoot, 'assets/mobiles-atlas-index.json')),
]);
if (!isOriginalsRecordMap(index?.paperdollFits) || !Object.keys(index.paperdollFits).length) {
  throw new Error(`Missing paperdoll fits in ${indexPath}`);
}
if (!Array.isArray(tiledata?.statics) || !isOriginalsRecordMap(gumpAtlas?.tiles) || !isOriginalsRecordMap(mobilesAtlas)) {
  throw new Error(`Invalid TileData, gump or mobile atlas under ${publicRoot}`);
}

const assets = {
  graphicsVersion: 'originals', tiledata, gumpAtlas, mobilesAtlas,
  equipmentConversion(wearer, itemId) {
    return resolveEquipmentConversion(this.mobilesAtlas, this.tiledata, this.graphicsVersion, wearer, itemId);
  },
};
const heldLayers = new Set([LAYER_ONE_HANDED, LAYER_TWO_HANDED]);
const items = tiledata.statics.flatMap((tile, itemId) => {
  if (itemId < 1 || itemId > 0xffff || !heldLayers.has(tile?.layer)) return [];
  return [{ itemId, layer: tile.layer, name: typeof tile.name === 'string' ? tile.name.trim() : '' }];
});

async function readFit(wearerKey, descriptor) {
  const wearer = Number(wearerKey);
  const file = descriptor?.file;
  const match = typeof file === 'string' && ORIGINALS_PAPERDOLL_FIT_PATH.exec(file);
  if (!HUMANOID_BODIES.has(wearer) || String(wearer) !== wearerKey || !match || Number(match[1]) !== wearer) {
    throw new Error(`Invalid paperdoll fit descriptor for wearer ${wearerKey}`);
  }
  const localPath = file.slice(1);
  const bytes = await readFile(resolve(dirname(indexPath), localPath)).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return readFile(resolve(publicRoot, localPath));
  });
  const digest = createHash('sha256').update(bytes).digest('hex');
  if (!file.endsWith(`-${digest}.json`)) throw new Error(`Invalid paperdoll fit checksum for wearer ${wearer}`);
  const fit = JSON.parse(bytes.toString('utf8'));
  if (fit?.schemaVersion !== 1 || fit.format !== ORIGINALS_PAPERDOLL_FIT_FORMAT || fit.wearer !== wearer
    || !isCanonicalPaperdollRegistration(fit.registration) || !validOriginalsDyeMix(fit.dyeMix)
    || !isOriginalsRecordMap(fit.paperdolls) || !Object.keys(fit.paperdolls).length
    || !validOriginalsFitItemOverrides(fit.itemOverrides, {}, fit.paperdolls, wearer)) {
    throw new Error(`Invalid paperdoll fit for wearer ${wearer}`);
  }
  return { wearer, fit };
}

const catalog = {};
for (const { wearer, fit } of await Promise.all(Object.entries(index.paperdollFits)
  .map(([wearer, descriptor]) => readFit(wearer, descriptor)))) {
  const routes = catalog[wearer] = {};
  for (const item of items) {
    const nativeGump = equipmentPaperdollGump(assets, wearer, item);
    if (!nativeGump) continue;
    const gump = fit.itemOverrides?.[item.itemId]?.gumpId ?? nativeGump;
    if (!Object.hasOwn(fit.paperdolls, gump)) continue;
    const plate = fit.paperdolls[gump];
    if (plate?.scale !== 4 || plate.w !== 260 || plate.h !== 237
      || typeof plate.file !== 'string' || !ORIGINALS_FILE.test(plate.file)) {
      throw new Error(`Invalid held plate ${gump} for wearer ${wearer}`);
    }
    const route = routes[gump] ??= { shield: false, items: [] };
    // TileData can truncate names, e.g. "Gargish Wooden Shiel".
    route.shield ||= /shield|buckler|shiel$/i.test(item.name);
    route.items.push(item);
  }
}

const json = `${JSON.stringify(catalog, null, 2)}\n`;
if (destination) {
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, json);
} else {
  process.stdout.write(json);
}
