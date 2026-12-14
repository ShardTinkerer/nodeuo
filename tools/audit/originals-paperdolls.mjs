#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { assets } from '../../apps/client/src/assets/asset-manager.js';
import { equipmentPaperdollGump } from '../../apps/client/src/assets/equipment-art.js';
import { ORIGINALS_FILE, ORIGINALS_PAPERDOLL_FIT_FORMAT, ORIGINALS_PAPERDOLL_FIT_PATH,
  isCanonicalPaperdollRegistration, originalsOutfitKey, validOriginalsDyeMix } from '../../apps/client/src/assets/original-art-index.js';
import { parseOriginalEquipmentAnimation } from '../../apps/client/src/assets/originals-creature-animations.js';
import { paperdollBodyGump } from '../../apps/client/src/shared/bodies.js';
import { LAYER_ARMS, LAYER_BACKPACK, LAYER_GLOVES, LAYER_HAIR, LAYER_LEGS, LAYER_PANTS, LAYER_SHOES,
  LAYER_TALISMAN, LAYER_TORSO, PAPERDOLL_DRAW_ORDER, WORN_LAYERS, paperdollLayerOrder } from '../../apps/client/src/shared/layers.js';
import { paperdollEquipment } from '../../apps/client/src/ui/gumps/paperdoll-gump.js';
import sharp from '../../packages/extractor/safe-sharp.js';

const root = resolve(import.meta.dirname, '../..');
const { values } = parseArgs({ options: {
  public: { type: 'string', default: resolve(root, 'apps/client/public') },
  json: { type: 'string' },
  staged: { type: 'string' },
  'metadata-only': { type: 'boolean' },
  strict: { type: 'boolean' },
} });
const publicRoot = resolve(values.public);
const destination = values.json ? resolve(values.json) : null;
const stagedPath = values.staged ? resolve(values.staged) : null;
if (destination) {
  const path = relative(publicRoot, destination);
  if (!isAbsolute(path) && path !== '..' && !path.startsWith(`..${sep}`)) throw new Error('Write the audit report outside the public asset directory');
  if (stagedPath === destination) throw new Error('Choose a report path separate from the staged bundle');
}
const assetRoot = resolve(publicRoot, 'assets');
const sourceRoot = resolve(root, 'templates/ClassicUO/src/ClassicUO.Client/Game');
const readJson = async path => JSON.parse(await readFile(path, 'utf8'));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const publicPath = url => resolve(publicRoot, url.slice(1));
const stagedRoot = stagedPath && dirname(stagedPath);
const fitPath = /^\/custom\/nodeuo-originals\/fits\/fit-(\d{1,5})-([a-f0-9]{64})\.json$/;
const artDigest = /(?:\/|-)([a-f0-9]{16,64})\.png$/i;
const wearers = [400, 401, 605, 606, 666, 667];
const starterHair = { 400: 0x203b, 401: 0x203b, 605: 0x2fbf, 606: 0x2fc0, 666: 0x4258, 667: 0x4261 };
const layers = new Set([...WORN_LAYERS, LAYER_BACKPACK]);
const problems = [];
const pngCache = new Map(), nativeCache = new Map();
const dimensions = { w: 260, h: 237, scale: 4 };
const count = (rows, getKey) => rows.reduce((totals, row) => {
  const key = getKey(row);
  totals[key] = (totals[key] ?? 0) + 1;
  return totals;
}, {});

const [index, catalog, tiledata, gumpAtlas, mobileAtlas, orderSource, layerSource, dollSource, configured, types] = await Promise.all([
  readJson(resolve(publicRoot, 'custom/nodeuo-originals/index.json')),
  readJson(resolve(assetRoot, 'nodeuo-originals-support/index.json')),
  readJson(resolve(assetRoot, 'tiledata.json')),
  readJson(resolve(assetRoot, 'gump-atlas.json')),
  readJson(resolve(assetRoot, 'mobiles-atlas-index.json')),
  readFile(resolve(sourceRoot, 'Data/PaperdollOrder.cs'), 'utf8'),
  readFile(resolve(sourceRoot, 'Data/Layers.cs'), 'utf8'),
  readFile(resolve(sourceRoot, 'UI/Controls/PaperDollInteractable.cs'), 'utf8'),
  readJson(resolve(root, 'apps/scripts/src/data/config/items.json')),
  readJson(resolve(root, 'apps/scripts/src/data/config/item-types.json')),
]);
const nativeGumps = (await readJson(resolve(assetRoot, catalog.metadata.gump))).tiles;
const staged = stagedPath && await readJson(stagedPath);
if (staged && (staged.schemaVersion !== 1 || staged.staged !== true || !staged.paperdollFits)) throw new Error('Invalid staged paperdoll bundle');
Object.assign(assets, {
  graphicsVersion: 'originals', tiledata, gumpAtlas, mobilesAtlas: mobileAtlas,
  _originalEquipmentAnimations: new Map(Object.entries(index.equipmentAnimations ?? {}).map(([id, entry]) =>
    [Number(id), parseOriginalEquipmentAnimation(Number(id), entry)]).filter(([, entry]) => entry)),
});

function referenceOrder() {
  const ids = Object.fromEntries([...layerSource.matchAll(/(\w+)\s*=\s*(0x[0-9A-Fa-f]+)/g)]
    .map(([, name, id]) => [name, Number(id)]));
  const tables = Object.fromEntries([...orderSource.matchAll(/\b(T[123])\s*=\s*\{([^}]+)}/g)]
    .map(([, name, body]) => [name, [...body.matchAll(/Layer\.(\w+)/g)].map(([, layer]) => ids[layer])]));
  assert.ok(tables.T1?.length && tables.T2?.length && tables.T3?.length, 'Cannot read the Classic layer-order tables');
  const built = {
    T1: paperdollLayerOrder(layer => layer === LAYER_ARMS ? 0x210 : 0, false),
    T2: paperdollLayerOrder(() => 0, false),
    T3: paperdollLayerOrder(layer => layer === LAYER_TORSO ? 0x399 : 0, true),
  };
  return {
    references: ['Data/PaperdollOrder.cs', 'Data/Layers.cs', 'UI/Controls/PaperDollInteractable.cs'],
    tables,
    runtimeBaseTableMatches: Object.fromEntries(Object.entries(built).map(([name, order]) =>
      [name, isDeepStrictEqual(tables[name].filter(layer => layer && layer !== LAYER_BACKPACK), order)])),
    defaultWearOrderMatches: isDeepStrictEqual(tables.T2.filter(layer => layer && layer !== LAYER_BACKPACK && layer !== LAYER_TALISMAN),
      PAPERDOLL_DRAW_ORDER.filter(layer => layer !== LAYER_BACKPACK && layer !== LAYER_TALISMAN)),
    absoluteOrigin: /new GumpPic\(0, 0, body, hue\)/.test(dollSource) && /equipItem\.Serial,\s*0,\s*0,/m.test(dollSource),
    partialHueFromTiledata: /IsPartialHue\s*=\s*equipItem\.ItemData\.IsPartialHue/.test(dollSource),
    graphicDependentOrder: /PaperdollOrder\.GraphicsFromEntity/.test(dollSource) && /MoveAfter|MoveTo/.test(orderSource),
  };
}

async function signedFit(wearer, file, compact, base = publicRoot) {
  const match = (compact ? ORIGINALS_PAPERDOLL_FIT_PATH : fitPath).exec(file);
  if (!match || Number(match[1]) !== wearer) throw new Error('Invalid manifest path');
  const bytes = await readFile(resolve(base, file.slice(1)));
  const digest = /-([0-9a-f]{64})\.json$/.exec(file)?.[1];
  if (sha(bytes) !== digest) throw new Error('Invalid manifest checksum');
  const fit = JSON.parse(bytes);
  if (fit.schemaVersion !== 1 || fit.format !== (compact ? ORIGINALS_PAPERDOLL_FIT_FORMAT : 'nodeuo.original-wearable-fit')
    || fit.wearer !== wearer || !Object.keys(fit.paperdolls ?? {}).length || !validOriginalsDyeMix(fit.dyeMix)) {
    throw new Error('Invalid manifest fields');
  }
  return fit;
}

async function readFit(wearer, name, descriptor, canonical = false) {
  if (!descriptor) return null;
  try {
    const fit = await signedFit(wearer, descriptor.file, canonical, canonical && staged ? stagedRoot : publicRoot);
    const compact = canonical ? fit : descriptor.paperdoll ? await signedFit(wearer, descriptor.paperdoll, true) : null;
    if (canonical && !isCanonicalPaperdollRegistration(fit.registration)) {
      problems.push({ wearer, name, problem: 'invalid-canonical-registration' });
    }
    if (canonical && !fit.paperdolls[paperdollBodyGump(wearer)]) problems.push({ wearer, name, problem: 'missing-canonical-body' });
    if (!canonical && !compact) problems.push({ wearer, name, problem: 'missing-compact-fit' });
    if (compact && !canonical) {
      const aliases = Object.fromEntries(Object.entries(fit.itemOverrides ?? {}).map(([id, { gumpId }]) => [id, { gumpId }]));
      if (!isDeepStrictEqual(fit.paperdolls, compact.paperdolls)
        || !isDeepStrictEqual(aliases, compact.itemOverrides ?? {}) || fit.dyeMix !== compact.dyeMix) {
        problems.push({ wearer, name, problem: 'compact-full-fit-mismatch' });
      }
    }
    const selected = compact ?? fit;
    for (const [itemId, { gumpId }] of Object.entries(selected.itemOverrides ?? {})) {
      if (gumpId === paperdollBodyGump(wearer) || !selected.paperdolls[gumpId]) {
        problems.push({ wearer, name, itemId: Number(itemId), gumpId, problem: 'invalid-item-alias-target' });
      }
    }
    return { ...selected, name: canonical ? selected.registration ?? name : name,
      file: descriptor.paperdoll ?? descriptor.file, compact: Boolean(compact),
      pose: fit.leafWardrobeRegistration ?? fit.paperdollRegistration ?? null };
  } catch (error) {
    problems.push({ wearer, name, problem: 'manifest-read', reason: error.message });
    return null;
  }
}

function inspectRaster(data, w, h) {
  const mask = new Uint8Array(w * h);
  let neutral = 0, visible = 0, keyColor = 0;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let p = 0; p < mask.length; p++) {
    const offset = p * 4;
    if (data[offset + 3] < 64) continue;
    const r = data[offset], g = data[offset + 1], b = data[offset + 2];
    mask[p] = 1;
    visible++;
    if (Math.max(r, g, b) - Math.min(r, g, b) <= 10) neutral++;
    if (Math.min(r, b) >= 145 && Math.min(r, b) - g >= 95) keyColor++;
    const x = p % w, y = Math.floor(p / w);
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return { mask, visible, neutral, keyColor, bounds: visible ? [x0, y0, x1, y1] : null,
    edge: visible > 0 && (x0 === 0 || y0 === 0 || x1 === w - 1 || y1 === h - 1) };
}

function detachedFragments({ mask, visible }) {
  const { w } = dimensions;
  const visited = mask.slice(), queue = new Int32Array(visible);
  const islands = [];
  for (let origin = 0; origin < visited.length; origin++) {
    if (!visited[origin]) continue;
    queue[0] = origin;
    visited[origin] = 0;
    let length = 1, left = w, top = dimensions.h, right = 0, bottom = 0;
    for (let cursor = 0; cursor < length; cursor++) {
      const p = queue[cursor], x = p % w, y = Math.floor(p / w);
      left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y);
      for (let row = y - 1; row <= y + 1; row++) {
        for (let col = Math.max(0, x - 1); col <= Math.min(w - 1, x + 1); col++) {
          const next = row * w + col;
          if (!visited[next]) continue;
          visited[next] = 0;
          queue[length++] = next;
        }
      }
    }
    islands.push({ area: length, bounds: [left, top, right, bottom] });
  }
  const large = islands.filter(island => island.area >= Math.max(12, visible * .06));
  const gap = ([l, t, r, b], [otherL, otherT, otherR, otherB]) =>
    Math.max(otherL - r, l - otherR, otherT - b, t - otherB, 0);
  return islands.filter(fragment => !large.includes(fragment) && large.length
    && large.every(island => gap(fragment.bounds, island.bounds) >= 4));
}

async function plateRaster(row) {
  if (!pngCache.has(row.file)) {
    pngCache.set(row.file, (async () => {
      const bytes = await readFile(publicPath(row.file)).catch(error => {
        if (error.code !== 'ENOENT' || !stagedRoot) throw error;
        return readFile(resolve(stagedRoot, row.file.slice(1)));
      });
      const digest = artDigest.exec(row.file)?.[1];
      if (!digest || !sha(bytes).startsWith(digest)) throw new Error('Invalid PNG checksum');
      const source = sharp(bytes);
      const metadata = await source.metadata();
      const { w, h, scale } = dimensions;
      if (metadata.format !== 'png' || !metadata.hasAlpha || metadata.width !== w * scale || metadata.height !== h * scale) {
        throw new Error(`Expected ${w * scale}×${h * scale} PNG with alpha`);
      }
      if (values['metadata-only']) return null;
      const pixels = await source.toColourspace('srgb').ensureAlpha().resize(w, h, { kernel: 'nearest' }).raw().toBuffer();
      const raster = inspectRaster(pixels, w, h);
      return { ...raster, fragments: detachedFragments(raster) };
    })());
  }
  return pngCache.get(row.file);
}

async function nativeRaster(gumpId) {
  if (!nativeCache.has(gumpId)) nativeCache.set(gumpId, (async () => {
    const row = nativeGumps[gumpId];
    if (!row?.originalFile || row.w !== dimensions.w || row.h !== dimensions.h) return null;
    const bytes = await readFile(resolve(assetRoot, row.originalFile)).catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (!bytes) return null;
    const raster = inspectRaster(await sharp(bytes).toColourspace('srgb').ensureAlpha().raw().toBuffer(), row.w, row.h);
    return { ...raster, fragments: detachedFragments(raster) };
  })());
  return nativeCache.get(gumpId);
}

function layout(plate, native) {
  if (!plate?.bounds || native?.visible < 16 || !native?.bounds) return null;
  let intersection = 0;
  for (let i = 0; i < plate.mask.length; i++) intersection += plate.mask[i] & native.mask[i];
  const [l, t, r, b] = plate.bounds;
  const [nl, nt, nr, nb] = native.bounds;
  const shift = Math.hypot((l + r - nl - nr) / 2, (t + b - nt - nb) / 2);
  return { overlap: Number((intersection / (plate.visible + native.visible - intersection)).toFixed(3)),
    centerShift: Number(shift.toFixed(2)), areaRatio: Number((plate.visible / native.visible).toFixed(2)) };
}

function route(wearer, itemId) {
  const tile = tiledata.statics[itemId];
  return equipmentPaperdollGump(assets, wearer, { itemId, layer: tile?.layer });
}

async function inspectFit(fit) {
  const aliasRoutes = Object.entries(fit.itemOverrides ?? {}).map(([itemId, { gumpId }]) => ({ itemId: Number(itemId),
    nativeGump: route(fit.wearer, Number(itemId)), gumpId, dyeMode: fit.paperdolls[gumpId]?.dyeMode ?? null }));
  const result = { name: fit.name, file: fit.file, pose: fit.pose, registration: fit.registration ?? null,
    rows: Object.keys(fit.paperdolls).length, aliases: Object.keys(fit.itemOverrides ?? {}).length,
    aliasRoutes, dyeModes: count(Object.values(fit.paperdolls), row => row.dyeMode ?? 'authored-rgb'), findings: [] };
  const aliases = Object.groupBy(Object.entries(fit.itemOverrides ?? {}), ([, row]) => row.gumpId);
  const entries = Object.entries(fit.paperdolls).values();
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (const [id, row] of entries) {
      const gumpId = Number(id);
      if (!Number.isInteger(gumpId) || gumpId < 1 || gumpId > 65535 || !ORIGINALS_FILE.test(row?.file) || row.w !== dimensions.w
        || row.h !== dimensions.h || row.scale !== dimensions.scale || ![undefined, 'full', 'partial', 'skin'].includes(row.dyeMode)) {
        problems.push({ wearer: fit.wearer, name: fit.name, gumpId, problem: 'invalid-absolute-plate-fields' });
        continue;
      }
      try {
        const plate = await plateRaster(row);
        if (!plate) continue;
        const candidates = [...new Set((aliases[gumpId] ?? []).map(([itemId]) => route(fit.wearer, Number(itemId))).filter(Boolean))];
        const reference = nativeGumps[gumpId] ? gumpId : candidates.length === 1 ? candidates[0] : null;
        const native = reference === null ? null : await nativeRaster(reference);
        const position = fit.registration === 'front' ? null : layout(plate, native);
        const flags = [];
        if (plate.visible === 0 && native?.visible) flags.push('empty-visible-plate');
        if (plate.edge) flags.push('reaches-canvas-edge');
        if (plate.fragments.length) flags.push('detached-small-alpha');
        if (plate.keyColor && !native?.keyColor) flags.push('possible-color-key-residue');
        if (position && (position.centerShift > 12 || position.overlap < .20)) flags.push('layout-review');
        if (fit.registration !== 'front' && gumpId === paperdollBodyGump(fit.wearer) && plate.bounds && native?.bounds
          && plate.bounds[3] < native.bounds[3] - 12) flags.push('body-lower-range-shorter-than-reference');
        if (row.dyeMode === 'full' && plate.visible > 16 && plate.neutral / plate.visible < .98) flags.push('non-neutral-full-dye');
        if (flags.length) result.findings.push({ gumpId, file: row.file, flags, reference, position, bounds: plate.bounds,
          fragments: plate.fragments.slice(0, 8), keyColorPixels: plate.keyColor,
          nativeEdge: native?.edge ?? false,
          matchingNativeFragments: plate.fragments.filter(fragment => native?.fragments.some(candidate =>
            fragment.bounds.every((coordinate, i) => Math.abs(coordinate - candidate.bounds[i]) <= 2))).length,
          fragmentCount: plate.fragments.length });
      } catch (error) {
        problems.push({ wearer: fit.wearer, name: fit.name, gumpId, problem: 'plate-read', reason: error.message });
      }
    }
  }));
  result.findings.sort((a, b) => a.gumpId - b.gumpId);
  result.findingCounts = count(result.findings.flatMap(row => row.flags), flag => flag);
  return result;
}

function equipmentRoutes(fit, input) {
  return input.map(({ itemId, gumpId, layer }) => {
    const selected = fit?.itemOverrides?.[itemId]?.gumpId ?? gumpId;
    const row = fit?.paperdolls?.[selected];
    return { itemId, layer, gumpId, selected, file: row?.file ?? null, dyeMode: row?.dyeMode ?? null,
      native: Boolean(gumpAtlas.tiles?.[gumpId]) };
  });
}

const defined = [...configured, ...Object.values(types)];
const configuredEquipment = new Map();
for (const item of defined) {
  if (!layers.has(item.equipLayer) || !Number.isInteger(item.artId) || item.artId <= 0) continue;
  const { artId: itemId, equipLayer: layer, paperdollGumpId, paperdollMaleGumpId, paperdollFemaleGumpId } = item;
  const route = [itemId, layer, paperdollGumpId, paperdollMaleGumpId, paperdollFemaleGumpId].join(':');
  if (!configuredEquipment.has(route)) configuredEquipment.set(route, { itemId, layer, paperdollGumpId,
    paperdollMaleGumpId, paperdollFemaleGumpId });
}
const rawEquipment = tiledata.statics.flatMap((tile, itemId) => itemId > 0 && layers.has(tile?.layer)
  ? [{ itemId, layer: tile.layer }] : []);

function coverage(wearer, fit, input) {
  const routes = input.map(item => ({ ...item, gumpId: equipmentPaperdollGump(assets, wearer, item) || 0 }));
  const mapped = equipmentRoutes(fit, routes);
  const aliasOnly = mapped.filter(part => !part.native && part.gumpId === 0 && part.file);
  const native = mapped.filter(part => part.native);
  const absolute = native.filter(part => gumpAtlas.tiles[part.gumpId].w === dimensions.w && gumpAtlas.tiles[part.gumpId].h === dimensions.h);
  const ungenerated = native.filter(part => !part.file);
  return { candidates: input.length, nativeRoutes: native.length, nativeAbsoluteRoutes: absolute.length,
    uniqueNativeGumps: new Set(native.map(part => part.gumpId)).size, generatedRoutes: mapped.filter(part => part.file).length,
    missingGeneratedNativeRoutes: ungenerated.length, aliasWithoutNativeId: aliasOnly.length,
    unresolvedArt: mapped.filter(part => !part.native && !part.file).length,
    missingGenerated: ungenerated.map(({ itemId, layer, gumpId }) => ({ itemId, layer, gumpId })),
    aliasOnly: aliasOnly.map(({ itemId, layer, selected }) => ({ itemId, layer, selected })),
  };
}

function visibleParts(wearer, items) {
  const equipment = new Map(items.map(item => [item.layer, item]));
  const parts = paperdollEquipment({ body: wearer, equipment }).map(({ gumpId, eq, layer }) => ({ itemId: eq.itemId, gumpId, layer }));
  return [{ itemId: null, gumpId: paperdollBodyGump(wearer), layer: 0 }, ...parts];
}

function oldAssembly(fit, general, parts) {
  for (const candidate of [...new Set([fit, general])]) {
    if (!candidate) continue;
    const routes = equipmentRoutes(candidate, parts);
    if (routes.every(part => part.file)) return { name: candidate.name, routes };
  }
  return { name: 'catalog', routes: equipmentRoutes(null, parts) };
}

function canonicalAssembly(fit, parts) {
  if (!fit) return null;
  const routes = equipmentRoutes(fit, parts);
  if (fit.registration === 'front' && routes.some(part => part.layer !== LAYER_BACKPACK && !part.file)) {
    return { name: 'catalog', routes: equipmentRoutes(null, parts) };
  }
  return { name: fit.registration, routes };
}

function changedRoutes(before, after) {
  const current = new Map(after.map(part => [part.itemId, part]));
  const stillVisible = before.filter(part => current.has(part.itemId));
  return {
    changedSurvivingPlates: stillVisible.filter(part => (part.file ?? part.gumpId) !==
      (current.get(part.itemId).file ?? current.get(part.itemId).gumpId)).map(part => part.itemId),
    lostGeneratedPlates: stillVisible.filter(part => part.file && !current.get(part.itemId).file).map(part => part.itemId),
    lostVisiblePlates: stillVisible.filter(part => (part.file || part.native) &&
      !(current.get(part.itemId).file || current.get(part.itemId).native)).map(part => part.itemId),
  };
}

function outfitSwitches(wearer, fit, byOutfit, general, canonical, items) {
  const parts = visibleParts(wearer, items);
  const before = oldAssembly(fit, general, parts);
  const canonicalStart = canonicalAssembly(canonical, parts);
  const occupied = new Set(items.map(item => item.layer));
  const hairId = starterHair[wearer];
  const hair = !occupied.has(LAYER_HAIR) && route(wearer, hairId) && { itemId: hairId, layer: LAYER_HAIR };
  const changes = items.map(item => ({ remove: item.itemId, items: items.filter(entry => entry !== item) }));
  if (hair) changes.push({ add: hair.itemId, items: [...items, hair] });
  const switches = changes.map(change => {
    const key = originalsOutfitKey(change.items.map(item => item.itemId));
    const updated = visibleParts(wearer, change.items);
    const after = oldAssembly(byOutfit.get(key), general, updated);
    const selected = canonicalAssembly(canonical, updated);
    return { add: change.add, remove: change.remove, route: after.name, ...changedRoutes(before.routes, after.routes),
      canonical: canonicalStart && { route: selected.name, ...changedRoutes(canonicalStart.routes, selected.routes) } };
  });
  return { initialRoute: before.name, initialParts: before.routes,
    canonicalRoute: canonicalStart?.name, canonicalParts: canonicalStart?.routes, switches };
}

async function wearContacts(parts) {
  if (values['metadata-only'] || !parts) return null;
  const { w } = dimensions;
  const raster = ids => {
    const row = parts.find(part => ids.includes(part.layer) && part.file);
    return row && pngCache.get(row.file)?.catch(() => null);
  };
  const [shoes, pants, arms, gloves] = await Promise.all([
    raster([LAYER_SHOES]), raster([LAYER_PANTS, LAYER_LEGS]), raster([LAYER_ARMS]), raster([LAYER_GLOVES]),
  ]);
  const wrists = arms && gloves ? arms.mask.reduce((pixels, alpha, i) => pixels + (alpha & gloves.mask[i]), 0) : null;
  if (!shoes?.bounds || !pants?.bounds) return { wrists, cuffs: null };
  const [left, top, right, bottom] = shoes.bounds;
  const middle = Math.floor((left + right) / 2);
  const cuffs = [3, 5, 8].filter(offset => top + offset <= bottom).map(offset => {
    const y = top + offset;
    const sides = [[0, middle], [middle, w]].map(([start, end]) => {
      let pantsPixels = 0, shoePixels = 0, overlap = 0;
      for (let x = start; x < end; x++) {
        const pixel = y * w + x;
        pantsPixels += pants.mask[pixel]; shoePixels += shoes.mask[pixel];
        overlap += pants.mask[pixel] & shoes.mask[pixel];
      }
      return { pants: pantsPixels, shoes: shoePixels, overlap, uncoveredPants: pantsPixels - overlap };
    });
    return { y, left: sides[0], right: sides[1] };
  });
  return { wrists, cuffs };
}

const bodies = [];
for (const wearer of wearers) {
  const general = await readFit(wearer, 'general', index.wearableFits?.[wearer]);
  const canonical = await readFit(wearer, 'classic', (staged?.paperdollFits ?? index.paperdollFits)?.[wearer], true);
  if (!general) problems.push({ wearer, problem: 'missing-general-fit' });
  const outfits = new Map();
  for (const [key, descriptor] of Object.entries(index.wearableOutfits?.[wearer] ?? {})) {
    if (originalsOutfitKey(key.split('-').map(Number)) !== key) problems.push({ wearer, key, problem: 'invalid-outfit-key' });
    const fit = await readFit(wearer, key, descriptor);
    if (fit) outfits.set(key, fit);
  }
  const summary = {
    wearer, bodyGump: paperdollBodyGump(wearer), general: general && await inspectFit(general),
    canonical: canonical && await inspectFit(canonical),
    nativeCoverage: coverage(wearer, general, rawEquipment),
    configuredCoverage: coverage(wearer, general, [...configuredEquipment.values()]),
    canonicalCoverage: canonical && coverage(wearer, canonical, rawEquipment),
    canonicalConfiguredCoverage: canonical && coverage(wearer, canonical, [...configuredEquipment.values()]),
    outfits: [],
  };
  for (const [key, fit] of outfits) {
    const items = key.split('-').map(Number).map(itemId => ({ itemId, layer: tiledata.statics[itemId]?.layer }));
    const invalidLayers = items.filter(item => !layers.has(item.layer));
    const collisions = Object.entries(count(items, item => item.layer)).filter(([, total]) => total > 1).map(([layer]) => Number(layer));
    const switches = invalidLayers.length || collisions.length ? null : outfitSwitches(wearer, fit, outfits, general, canonical, items);
    const plates = await inspectFit(fit);
    summary.outfits.push({ ...plates, items, invalidLayers, collisions, ...switches,
      contactSamples: await wearContacts(switches?.initialParts), canonicalContactSamples: await wearContacts(switches?.canonicalParts) });
  }
  bodies.push(summary);
}

const allOutfits = bodies.flatMap(body => body.outfits);
const allSwitches = allOutfits.flatMap(outfit => outfit.switches ?? []);
const allFindings = bodies.flatMap(body => [body.general, body.canonical, ...body.outfits]
  .filter(Boolean).flatMap(fit => fit.findings));
const report = {
  sourceIndexUpdatedAt: index.updatedAt ?? null,
  stagedCanonicalBundle: stagedPath,
  native: referenceOrder(), bodies, structuralProblems: problems,
  totals: { signedPngs: pngCache.size, exactOutfits: allOutfits.length, testedOutfitChanges: allSwitches.length,
    changedSurvivingAtLeastOnce: allSwitches.filter(change => change.changedSurvivingPlates.length).length,
    legacyFallbackToCatalog: allSwitches.filter(change => change.route === 'catalog').length,
    lostGenerated: allSwitches.filter(change => change.lostGeneratedPlates.length).length,
    lostVisible: allSwitches.filter(change => change.lostVisiblePlates.length).length,
    canonicalOutfitChanges: allSwitches.filter(change => change.canonical).length,
    canonicalFallbackToCatalog: allSwitches.filter(change => change.canonical?.route === 'catalog').length,
    frontalOutfits: allOutfits.filter(outfit => outfit.canonicalRoute === 'front').length,
    canonicalChangedSurviving: allSwitches.filter(change => change.canonical?.changedSurvivingPlates.length).length,
    canonicalLostVisible: allSwitches.filter(change => change.canonical?.lostVisiblePlates.length).length,
    findings: count(allFindings.flatMap(row => row.flags), flag => flag) },
  thresholds: { visibleAlpha: 64, nearNeutralChroma: 10, fragmentDistance: 4, minimumOverlap: .20, maximumCenterShift: 12 },
  notes: [
    'Native and configured coverage are resolver routes, including separate item IDs sharing a gump. They do not assert race eligibility.',
    'Outfit switches model the legacy exact/general/catalog selection, Classic per-layer fallback, and whole-figure fallback for missing frontal plates. Added hair uses the wearer’s starter style.',
    'Sampling and alpha-shape warnings are review candidates. Legitimate dark detail, disconnected paired pieces, and hand occlusion can differ from native art.',
  ],
};
console.table(bodies.map(body => ({ wearer: body.wearer, generalPlates: body.general?.rows ?? 0,
  exactOutfits: body.outfits.length, canonicalPlates: body.canonical?.rows ?? 0, nativeRoutes: body.nativeCoverage.nativeRoutes,
  generalRoutes: body.nativeCoverage.generatedRoutes, canonicalRoutes: body.canonicalCoverage?.generatedRoutes ?? 0 })));
console.log(`Audited ${pngCache.size} distinct PNGs across ${allOutfits.length} exact outfits. Found ${problems.length} structural problems.`);
console.log(`${report.totals.changedSurvivingAtLeastOnce}/${allSwitches.length} legacy outfit changes swapped a surviving plate and ${report.totals.legacyFallbackToCatalog} fell back to the catalog.`);
if (destination) {
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, `${JSON.stringify(report, null, 2)}\n`);
  console.log(destination);
}
if (values.strict && problems.length) process.exitCode = 1;
