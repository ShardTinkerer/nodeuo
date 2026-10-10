// Persistent inventory and transactional import for BUILT-IN Imagegen.
// This CLI does not call a model, and never counts neural upscales as Imagegen.
import { readFile, writeFile, mkdir, rename, copyFile, access, readdir } from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import sharp from './safe-sharp.js';
import { withImagegenCliLock } from './gfxv2-imagegen-cli-lock.mjs';
import { imagegenShardKey, validImagegenShardPath } from '../../apps/client/src/assets/gfxv2-imagegen-index.js';

const root = resolve(import.meta.dirname, '../..');
const assets = resolve(root, 'apps/client/public/assets');
const workspace = resolve(root, '.profiles/gfxv2-imagegen-library');
const art = resolve(root, 'apps/client/art/custom/gfxv2/imagegen-library');
const runtime = resolve(root, 'apps/client/public/custom/gfxv2/imagegen-library');
// Explicitly reviewed tiny utensil family; other static assets retain normal fitting.
const thinStaticContourKeys = new Set(['49f4', '49f5', '49f6', '49f7', '49f8', '49f9']
  .map(id => `static/${id}.png`));
const json = async path => JSON.parse(await readFile(path, 'utf8'));
const hash = buffer => createHash('sha256').update(buffer).digest('hex');
async function atomicJson(path, value) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(`${path}.next`, JSON.stringify(value, null, 2));
  await rename(`${path}.next`, path);
}
function safeKey(key) {
  if (!/^(land|static|gump|texmap|mobiles)\/(?:\d{3}\/)?[a-z0-9-]+\.png$/.test(key)) throw new Error(`Invalid asset key: ${key}`);
  return key;
}
function queueFile(key) {
  const parts = safeKey(key).split('/');
  return resolve(workspace, 'queue', parts.length === 3 ? `${parts[0]}-${parts[1]}.jsonl` : `${parts[0]}.jsonl`);
}
async function findJob(key) {
  for await (const line of createInterface({ input: createReadStream(queueFile(key)), crlfDelay: Infinity })) {
    const job = JSON.parse(line);
    if (job.key === key) return job;
  }
  throw new Error(`Asset is absent from inventory: ${key}`);
}
async function runtimeIndex() {
  try { return await json(resolve(runtime, 'index.json')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  return { schemaVersion: 1, format: 'nodeuo.imagegen-library', totalSprites: 0,
    completedSprites: 0, replacements: {} };
}
async function readShard(index, source) {
  const key = imagegenShardKey(source, index.mobilePageBuckets);
  if (!key) throw new Error(`Cannot shard asset: ${source}`);
  const descriptor = index.shards?.[key];
  if (!descriptor) return { schemaVersion: 1, format: 'nodeuo.imagegen-shard', key, replacements: {} };
  if (!validImagegenShardPath(descriptor.file)) throw new Error(`Invalid Imagegen shard path: ${descriptor.file}`);
  return json(resolve(runtime, descriptor.file.replace('/custom/gfxv2/imagegen-library/', '')));
}
async function writeShard(index, shard) {
  const buffer = Buffer.from(JSON.stringify(shard));
  const file = `manifests/${shard.key.replace('/', '-')}-${hash(buffer).slice(0, 16)}.json`;
  await mkdir(resolve(runtime, 'manifests'), { recursive: true });
  await writeFile(resolve(runtime, `${file}.next`), buffer);
  await rename(resolve(runtime, `${file}.next`), resolve(runtime, file));
  index.shards[shard.key] = { file: `/custom/gfxv2/imagegen-library/${file}`,
    count: Object.keys(shard.replacements).length };
  index.completedSprites = Object.values(index.shards).reduce((total, row) => total + row.count, 0);
}
async function ensureSharded(index) {
  if (index.schemaVersion === 2) return index;
  if (index.schemaVersion !== 1) throw new Error('Unsupported Imagegen manifest version');
  const migrated = { ...index, schemaVersion: 2, shards: {} };
  delete migrated.replacements;
  const groups = new Map();
  for (const [source, replacement] of Object.entries(index.replacements)) {
    const key = imagegenShardKey(source);
    if (!key) throw new Error(`Cannot shard asset: ${source}`);
    if (!groups.has(key)) groups.set(key, { schemaVersion: 1, format: 'nodeuo.imagegen-shard', key, replacements: {} });
    groups.get(key).replacements[source] = replacement;
  }
  for (const shard of groups.values()) await writeShard(migrated, shard);
  // Keep a reviewable snapshot of the old catalog; publish the new root last.
  await mkdir(runtime, { recursive: true });
  await writeFile(resolve(runtime, 'index-v1-before-shards.json'), JSON.stringify(index, null, 2), { flag: 'wx' })
    .catch(error => { if (error.code !== 'EEXIST') throw error; });
  await atomicJson(resolve(runtime, 'index.json'), migrated);
  return migrated;
}
async function splitMobilePages(index) {
  const mobilePageBuckets = {};
  for (const file of await readdir(resolve(workspace, 'queue'))) {
    const match = /^mobiles-(\d{3})\.jsonl$/.exec(file);
    if (!match) continue;
    let records = 0;
    for await (const line of createInterface({ input: createReadStream(resolve(workspace, 'queue', file)), crlfDelay: Infinity }))
      if (line) records++;
    let buckets = 1;
    while (buckets < Math.ceil(records / 256)) buckets *= 2;
    if (buckets > 256) throw new Error(`Animation page ${match[1]} requires a larger bucket range`);
    mobilePageBuckets[match[1]] = buckets;
  }
  if (JSON.stringify(index.mobilePageBuckets) === JSON.stringify(mobilePageBuckets)) return index;
  const current = await readImagegenLibrary();
  const revised = { ...index, mobilePageBuckets,
    shards: Object.fromEntries(Object.entries(index.shards).filter(([key]) => !key.startsWith('mobiles/'))) };
  const groups = new Map();
  for (const [source, replacement] of Object.entries(current.replacements)) {
    if (!source.includes('/mobiles/')) continue;
    const key = imagegenShardKey(source, mobilePageBuckets);
    if (!groups.has(key)) groups.set(key, { schemaVersion: 1, format: 'nodeuo.imagegen-shard', key, replacements: {} });
    groups.get(key).replacements[source] = replacement;
  }
  for (const shard of groups.values()) await writeShard(revised, shard);
  revised.completedSprites = Object.values(revised.shards).reduce((sum, row) => sum + row.count, 0);
  await atomicJson(resolve(runtime, 'index.json'), revised);
  return revised;
}
async function replacementFor(index, source) {
  return index.schemaVersion === 1 ? index.replacements[source] : (await readShard(index, source)).replacements[source];
}
async function publishReplacement(index, source, replacement) {
  const shard = await readShard(index, source);
  shard.replacements[source] = replacement;
  await writeShard(index, shard);
}
// Offline review tools may enumerate approved images; the browser never does.
export async function readImagegenLibrary(directory = runtime) {
  const index = await json(resolve(directory, 'index.json'));
  if (index.schemaVersion === 1) return index;
  if (index.schemaVersion !== 2 || index.format !== 'nodeuo.imagegen-library') throw new Error('Invalid Imagegen library');
  const replacements = {};
  for (const [key, row] of Object.entries(index.shards)) {
    if (!validImagegenShardPath(row.file)) throw new Error(`Invalid Imagegen shard path: ${row.file}`);
    const shard = await json(resolve(directory, row.file.replace('/custom/gfxv2/imagegen-library/', '')));
    if (shard.key !== key || shard.format !== 'nodeuo.imagegen-shard') throw new Error(`Wrong Imagegen shard: ${key}`);
    Object.assign(replacements, shard.replacements);
  }
  if (Object.keys(replacements).length !== index.completedSprites) throw new Error('Imagegen catalog count does not match its shards');
  return { ...index, replacements };
}
function promptFor(job) {
  const common = 'Use case: precise-object-edit. Asset type: artistic HD remaster of an existing Ultima Online game asset. Image 1 is the EDIT TARGET; any additional images are supporting style/identity references only. Artistically redraw and beautify the SAME asset, with refined painted materials, clean readable detail, soft coherent upper-left lighting and mature atmospheric fantasy craftsmanship. Preserve the exact subject, pose, camera, proportions, original silhouette, occupied position, perspective, palette and all negative spaces. Improve the artwork rather than only enlarging pixels. No extra subjects, ornaments, scenery, text, watermark, new shadows, cropping or changed design. The output must overlay the source at its original logical size.';
  const byKind = {
    static: `Subject: ${job.label || 'isometric world object or architectural tile'}. Preserve modular connections and object contact points. Transparent background. Keep all originally neutral dyeable material neutral grayscale.`,
    gump: 'Subject: the exact paperdoll/equipment layer or UI image shown in the target. For equipment, preserve every joint and opening so the layer fits the body; render only this layer, no mannequin or new body. For UI, preserve all borders, cutouts, text and functional marks verbatim. Keep dyeable material neutral grayscale. Preserve original transparency.',
    land: 'Subject: one isometric terrain tile. Keep its exact diamond footprint, edge colors, directional shading and terrain pattern. Add restrained natural material detail, with no extra raised objects. Preserve continuity with neighboring tiles and original transparency.',
    texmap: 'Subject: one top-down repeating terrain/material texture. Retain the exact material, palette and edge continuity. Richer refined painted texture, seamless on all four edges, no raised objects, directional cast shadows or transparent holes.',
    mobiles: `Subject: one exact animation frame, ${job.label}. Keep the precise pose, body identity, limb lengths, equipment, frame silhouette and foot contact points. No pose correction or added costume. Match supporting frames' anatomy, face, materials and lighting exactly; do not redesign each frame independently. All source neutral skin/dyeable materials remain neutral grayscale. Transparent background.`,
  };
  return `${common}\n${byKind[job.kind]}\nLogical canvas: ${job.w} by ${job.h}; preserve its composition. Final client density: 4x.`;
}

export async function normalizeImagegenAsset(original, generated, { kind, scale = 4,
  restoreThinStaticContour = false } = {}) {
  const source = await sharp(original).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = source.info;
  let left = width, top = height, right = -1, bottom = -1, transparentSourcePixels = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (source.data[(y * width + x) * 4 + 3] < 128) transparentSourcePixels++;
    if (source.data[(y * width + x) * 4 + 3]) {
      left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y);
    }
  }
  if (right < left) throw new Error('Cannot generate an empty source asset');
  if (kind === 'mobiles' && transparentSourcePixels) {
    const generatedMetadata = await sharp(generated).metadata();
    if (!generatedMetadata.hasAlpha)
      throw new Error('Generated animation has an opaque backdrop; regenerate with genuine transparent alpha');
    const generatedStats = await sharp(generated).stats();
    if (generatedStats.channels.at(-1).min > 127)
      throw new Error('Generated animation has an opaque backdrop; regenerate with genuine transparent alpha');
  }
  const w = (right - left + 1) * scale, h = (bottom - top + 1) * scale;
  const fitSize = (size, zoom) => Math.ceil(size * zoom - 1e-9);
  const fitBoundaryShift = zoom => Math.ceil(Math.max(fitSize(w, zoom) - w, fitSize(h, zoom) - h) / 2);
  const render = async zoom => {
    const rw = fitSize(w, zoom), rh = fitSize(h, zoom);
    const replacement = await sharp(generated).trim({ background: '#00000000' })
      .resize(rw, rh, { fit: 'fill' })
      .extract({ left: Math.floor((rw - w) / 2), top: Math.floor((rh - h) / 2), width: w, height: h })
      .ensureAlpha().raw().toBuffer();
    const pixels = Buffer.alloc(width * height * scale * scale * 4);
    for (let y = 0; y < h; y++) replacement.copy(pixels,
      ((top * scale + y) * width * scale + left * scale) * 4, y * w * 4, (y + 1) * w * 4);
    return pixels;
  };
  const maskCoverage = (pixels, offsetX = 0, offsetY = 0) => {
    let originalOpaque = 0, covered = 0;
    for (let y = 0; y < height * scale; y++) for (let x = 0; x < width * scale; x++) {
      const s = (Math.floor(y / scale) * width + Math.floor(x / scale)) * 4 + 3;
      if (source.data[s] > 127) {
        originalOpaque++;
        const gx = x - offsetX, gy = y - offsetY;
        if (gx >= 0 && gy >= 0 && gx < width * scale && gy < height * scale
          && pixels[(gy * width * scale + gx) * 4 + 3] > 127) covered++;
      }
    }
    return covered / Math.max(1, originalOpaque);
  };
  let rgba = await render(1), alignmentScale = 1, alignmentOffsetX = 0, alignmentOffsetY = 0;
  const initialOpaqueCoverage = maskCoverage(rgba);
  if (kind === 'mobiles' && initialOpaqueCoverage < .9) {
    // A smooth generated contour may recede just inside the coarse original
    // pixel silhouette. Register it by at most one SOURCE pixel at any boundary;
    // retain the original canvas, anchor, gaps and strict coverage threshold.
    const limit = Math.min(1.03, 1 + scale * 2 / Math.max(w, h));
    let bestCoverage = initialOpaqueCoverage;
    for (const zoom of [Math.min(1.015, limit), limit]) {
      const candidate = await render(zoom), coverage = maskCoverage(candidate);
      if (coverage > bestCoverage) { rgba = candidate; alignmentScale = zoom; bestCoverage = coverage; }
      if (bestCoverage >= .9) break;
    }
    if (bestCoverage < .9) {
      // Try small translations as well as centered fits, without increasing
      // the combined one-source-pixel limit. The canvas and anchor stay fixed.
      const originalFit = await render(1);
      const candidates = [];
      for (const zoom of new Set([1, Math.min(1.005, limit), Math.min(1.01, limit), Math.min(1.015, limit), limit])) {
        const boundaryShift = fitBoundaryShift(zoom);
        const margin = Math.min(2, Math.max(0, scale - boundaryShift));
        for (let dy = -margin; dy <= margin; dy++) for (let dx = -margin; dx <= margin; dx++) {
          if (!dx && !dy) continue;
          candidates.push({ zoom, dx, dy, movement: boundaryShift + Math.max(Math.abs(dx), Math.abs(dy)) });
        }
      }
      candidates.sort((a, b) => a.movement - b.movement || Math.abs(a.dx) + Math.abs(a.dy) - Math.abs(b.dx) - Math.abs(b.dy));
      const fits = new Map([[1, originalFit]]);
      for (const { zoom, dx, dy } of candidates) {
        if (!fits.has(zoom)) fits.set(zoom, await render(zoom));
        const pixels = fits.get(zoom), coverage = maskCoverage(pixels, dx, dy);
        if (coverage <= bestCoverage) continue;
        bestCoverage = coverage; alignmentScale = zoom;
        alignmentOffsetX = dx; alignmentOffsetY = dy;
        rgba = Buffer.alloc(pixels.length);
        for (let y = Math.max(0, dy); y < Math.min(height * scale, height * scale + dy); y++) {
          const x = Math.max(0, dx), count = width * scale - Math.abs(dx);
          pixels.copy(rgba, (y * width * scale + x) * 4,
            ((y - dy) * width * scale + x - dx) * 4,
            ((y - dy) * width * scale + x - dx + count) * 4);
        }
        if (bestCoverage >= .9) break;
      }
    }
  }
  let restoredMobileContourPixels = 0, mobileContourRadius = 0;
  let restoredStaticContourPixels = 0, staticContourRadius = 0;
  const contourThreshold = kind === 'mobiles' ? .9 : .75;
  const allowStaticContour = kind === 'static' && restoreThinStaticContour;
  if ((kind === 'mobiles' || allowStaticContour) && maskCoverage(rgba) < contourThreshold) {
    // Smooth AI edges can stop just inside a coarse source pixel. Extend only
    // generated colors along the original connected boundary, never across
    // transparent gaps or into an interior hole. Registration plus extension
    // stays within one source pixel; missing limbs still fail strict coverage.
    const outputWidth = width * scale, outputHeight = height * scale;
    const count = outputWidth * outputHeight;
    const nativeAlpha = i => source.data[(Math.floor(Math.floor(i / outputWidth) / scale) * width
      + Math.floor((i % outputWidth) / scale)) * 4 + 3];
    const neighbours = i => {
      const x = i % outputWidth, y = Math.floor(i / outputWidth), result = [];
      if (x) result.push(i - 1);
      if (x + 1 < outputWidth) result.push(i + 1);
      if (y) result.push(i - outputWidth);
      if (y + 1 < outputHeight) result.push(i + outputWidth);
      return result;
    };
    const extendContour = (pixels, radius) => {
      const result = Buffer.from(pixels), distance = new Int16Array(count).fill(-1);
      const donor = new Int32Array(count).fill(-1), queue = new Int32Array(count);
      let head = 0, tail = 0, restored = 0;
      for (let i = 0; i < count; i++) if (nativeAlpha(i) > 127 && pixels[i * 4 + 3] > 127) {
        distance[i] = 0; donor[i] = i; queue[tail++] = i;
      }
      while (head < tail) {
        const i = queue[head++];
        if (distance[i] >= radius) continue;
        for (const n of neighbours(i)) if (distance[n] < 0 && nativeAlpha(n) > 127) {
          distance[n] = distance[i] + 1; donor[n] = donor[i]; queue[tail++] = n;
        }
      }
      for (let i = 0; i < count; i++) {
        if (distance[i] <= 0 || distance[i] > radius || pixels[i * 4 + 3] > 127) continue;
        const x = i % outputWidth, y = Math.floor(i / outputWidth);
        let atBoundary = false;
        for (let dy = -radius; dy <= radius && !atBoundary; dy++) {
          for (let dx = -radius; dx <= radius; dx++) {
            if (Math.abs(dx) + Math.abs(dy) > radius) continue;
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= outputWidth || ny >= outputHeight
              || nativeAlpha(ny * outputWidth + nx) <= 127) { atBoundary = true; break; }
          }
        }
        if (!atBoundary) continue;
        const p = i * 4, d = donor[i] * 4;
        if (allowStaticContour || pixels[p + 3] < 16)
          for (let c = 0; c < 3; c++) result[p + c] = pixels[d + c];
        result[p + 3] = nativeAlpha(i); restored++;
      }
      return { pixels: result, restored, coverage: maskCoverage(result) };
    };
    const movement = fitBoundaryShift(alignmentScale)
      + Math.max(Math.abs(alignmentOffsetX), Math.abs(alignmentOffsetY));
    const radius = Math.max(0, scale - movement);
    let best = extendContour(rgba, radius);
    let contourRadius = radius;
    if (best.coverage < contourThreshold && movement) {
      const unregistered = extendContour(await render(1), scale);
      if (unregistered.coverage > best.coverage) {
        best = unregistered; alignmentScale = 1; alignmentOffsetX = alignmentOffsetY = 0;
        contourRadius = scale;
      }
    }
    rgba = best.pixels;
    if (allowStaticContour) {
      restoredStaticContourPixels = best.restored; staticContourRadius = contourRadius;
    } else {
      restoredMobileContourPixels = best.restored; mobileContourRadius = contourRadius;
    }
  }
  let originalOpaque = 0, targetOpaque = 0, outside = 0, preservedTerrainEdgePixels = 0;
  for (let y = 0; y < height * scale; y++) for (let x = 0; x < width * scale; x++) {
    const p = (y * width * scale + x) * 4;
    const s = (Math.floor(y / scale) * width + Math.floor(x / scale)) * 4;
    const a = source.data[s + 3];
    rgba[p + 3] = Math.min(rgba[p + 3], a);
    let edgeDistance = Infinity;
    if (a && (kind === 'land' || kind === 'texmap')) {
      const px = Math.floor(x / scale), py = Math.floor(y / scale);
      edgeDistance = Math.min(px, py, width - 1 - px, height - 1 - py);
      if (kind === 'land') for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const nx = px + dx, ny = py + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || !source.data[(ny * width + nx) * 4 + 3])
          edgeDistance = Math.min(edgeDistance, Math.max(Math.abs(dx), Math.abs(dy)) - 1);
      }
      // Canonical rasterized diamond edges are wider than a mathematically
      // straight generated diamond. Keep their alpha and junction colors;
      // holes in the generated interior still fail the coverage check.
      if (edgeDistance <= 1 && rgba[p + 3] < a) {
        if (rgba[p + 3] < 16) for (let c = 0; c < 3; c++) rgba[p + c] = source.data[s + c];
        rgba[p + 3] = a; preservedTerrainEdgePixels++;
      }
    }
    if (!rgba[p + 3]) { rgba[p] = rgba[p + 1] = rgba[p + 2] = 0; continue; }
    const gray = Math.max(source.data[s], source.data[s + 1], source.data[s + 2])
      - Math.min(source.data[s], source.data[s + 1], source.data[s + 2]) <= 10;
    if (gray && ['gump', 'mobiles', 'static'].includes(kind)) {
      const luminance = Math.round(rgba[p] * .2126 + rgba[p + 1] * .7152 + rgba[p + 2] * .0722);
      rgba[p] = rgba[p + 1] = rgba[p + 2] = luminance;
    }
    // Hold terrain junction colors stable while repainting the interior.
    if (kind === 'land' || kind === 'texmap') {
      const mix = Math.max(0, Math.min(1, edgeDistance / 2));
      for (let c = 0; c < 3; c++) rgba[p + c] = Math.round(source.data[s + c] * (1 - mix) + rgba[p + c] * mix);
    }
  }
  for (let y = 0; y < height * scale; y++) for (let x = 0; x < width * scale; x++) {
    const s = (Math.floor(y / scale) * width + Math.floor(x / scale)) * 4 + 3;
    const p = (y * width * scale + x) * 4 + 3;
    if (source.data[s] > 127) originalOpaque++;
    if (rgba[p] > 127) targetOpaque++;
    if (!source.data[s] && rgba[p]) outside++;
  }
  const coverage = targetOpaque / Math.max(1, originalOpaque);
  const required = kind === 'mobiles' ? .9 : kind === 'land' || kind === 'texmap' ? .98 : .75;
  if (coverage < required) throw new Error(`Generated silhouette coverage ${coverage.toFixed(3)} < ${required}; inspect and regenerate`);
  const buffer = await sharp(rgba, { raw: { width: width * scale, height: height * scale, channels: 4 } }).png().toBuffer();
  return { buffer, quality: { width: width * scale, height: height * scale, sourceWidth: width,
    sourceHeight: height, outsideNativeMask: outside, originalOpaqueCoverage: coverage, preservedTerrainEdgePixels,
    initialOpaqueCoverage, alignmentScale, alignmentOffsetX, alignmentOffsetY,
    restoredMobileContourPixels, mobileContourRadius,
    restoredStaticContourPixels, staticContourRadius,
    staticContourPolicy: allowStaticContour ? 'reviewed-thin-utensils-generated-color-one-source-pixel' : null,
    alignmentMaxPixelShift: fitBoundaryShift(alignmentScale)
      + Math.max(Math.abs(alignmentOffsetX), Math.abs(alignmentOffsetY)) } };
}

async function inventory() {
  const catalog = await json(resolve(assets, 'gfxv2/index.json'));
  if (!catalog.complete || catalog.scale !== 4) throw new Error('Requires the completed original GFX v2 AI 4x library');
  await mkdir(resolve(workspace, 'queue'), { recursive: true });
  const streams = new Map(), seen = new Set(), counts = {};
  const tiledata = await json(resolve(assets, 'tiledata.json'));
  const emit = async job => {
    if (seen.has(job.sourceFile)) return;
    seen.add(job.sourceFile); counts[job.kind] = (counts[job.kind] ?? 0) + 1;
    const path = queueFile(job.key);
    if (!streams.has(path)) streams.set(path, createWriteStream(path));
    const stream = streams.get(path);
    if (!stream.write(`${JSON.stringify(job)}\n`)) await once(stream, 'drain');
  };
  try {
    for (const kind of ['land', 'static', 'gump', 'texmap']) {
      const metadata = await json(resolve(assets, catalog.metadata[kind]));
      for (const [id, tile] of Object.entries(metadata.tiles)) {
        const label = kind === 'static' ? tiledata.statics[Number(id) - 0x4000]?.name
          : kind === 'land' ? tiledata.land[Number(id)]?.name : `${kind} ${id}`;
        await emit({ key: tile.file.replace('gfxv2/ai4x/hd/', ''), kind, id: Number(id), label,
          sourceFile: tile.file, originalFile: tile.originalFile, w: tile.w, h: tile.h, scale: 4 });
      }
    }
    const mobileIndex = await json(resolve(assets, catalog.mobileIndex));
    for (const row of Object.values(mobileIndex.shards)) {
      const shard = await json(resolve(assets, row.file));
      for (const [bodyId, body] of Object.entries(shard.bodies)) for (const [actionId, action] of Object.entries(body.actions))
        for (const [direction, frames] of Object.entries(action.dirs)) for (const [frameIndex, frame] of frames.entries()) {
          if (!frame?.customFile) continue;
          const key = frame.customFile.replace('gfxv2/ai4x/hd/', '');
          await emit({ key, kind: 'mobiles', label: `body ${bodyId}, action ${actionId}, direction ${direction}, frame ${frameIndex}`,
            body: Number(bodyId), action: Number(actionId), direction: Number(direction), frameIndex,
            cx: frame.cx, cy: frame.cy, sourceFile: frame.customFile,
            originalFile: `gfxv2/original/${key}`, w: frame.w, h: frame.h, scale: 4 });
        }
    }
  } finally { await Promise.all([...streams.values()].map(async stream => { stream.end(); await once(stream, 'finish'); })); }
  if (seen.size !== catalog.totalSprites) throw new Error(`Inventory ${seen.size} does not match ${catalog.totalSprites}`);
  const index = await splitMobilePages(await ensureSharded(await runtimeIndex()));
  const existingMasters = await json(resolve(root, 'apps/client/art/custom/gfxv2/provenance.json'));
  for (const [kind, source] of [['static', 'gfxv2-art.json'], ['gump', 'gfxv2-paperdoll-art.json']]) {
    const existing = await json(resolve(root, 'apps/client/src/assets', source));
    for (const [id, variants] of Object.entries(existing)) {
      const tile = variants.variant4x ?? variants;
      if (tile.scale !== 4) continue;
      const key = `${kind}/${Number(id).toString(16).padStart(4, '0')}.png`;
      const master = existingMasters.assets.find(item => Number(kind === 'gump' ? item.gumpId : item.id) === Number(id));
      const source = `gfxv2/ai4x/hd/${key}`;
      if (master && !await replacementFor(index, source)) await publishReplacement(index, source, {
        file: tile.file, w: tile.w, h: tile.h, scale: 4, tool: 'built-in image_gen.imagegen',
        provenance: 'apps/client/art/custom/gfxv2/provenance.json', master: master.master });
    }
  }
  Object.assign(index, { totalSprites: seen.size,
    updatedAt: new Date().toISOString() });
  await atomicJson(resolve(runtime, 'index.json'), index);
  await atomicJson(resolve(workspace, 'inventory.json'), { generatedAt: index.updatedAt, totalSprites: seen.size,
    counts, sourceRevision: catalog.finishedAt, queueFormat: 'one JSONL record per unique physical source PNG',
    generationRunning: false, note: 'This inventory/import utility does not execute Imagegen. Generation requires actual built-in tool calls.' });
  console.log(JSON.stringify({ total: seen.size, counts, completedImagegen: index.completedSprites }));
}
async function prepare(key, customPrompt, references = [], revise = false) {
  const job = await findJob(key), folder = resolve(art, key.replace(/\.png$/, ''));
  await mkdir(folder, { recursive: true });
  const prompt = customPrompt ? await readFile(resolve(customPrompt), 'utf8') : promptFor(job);
  await copyFile(resolve(assets, job.originalFile), resolve(folder, 'target-original.png'));
  const index = await runtimeIndex();
  if (await replacementFor(index, job.sourceFile) && !revise) throw new Error('Already completed in Imagegen; use a pending asset or --revise for a targeted correction');
  const prepared = { ...job, tool: 'built-in image_gen.imagegen', prompt, preparedAt: new Date().toISOString(),
    target: resolve(folder, 'target-original.png'), references: references.map(path => resolve(path)),
    sourceHash: hash(await readFile(resolve(assets, job.originalFile))) };
  await atomicJson(resolve(folder, 'job.json'), prepared);
  console.log(JSON.stringify(prepared));
}
async function accept(key, image) {
  const folder = resolve(art, safeKey(key).replace(/\.png$/, ''));
  const job = await json(resolve(folder, 'job.json'));
  const original = await readFile(resolve(assets, job.originalFile));
  if (hash(original) !== job.sourceHash) throw new Error('Original changed after prepare; inspect the new source first');
  const generated = await readFile(resolve(image));
  let result;
  try { result = await normalizeImagegenAsset(original, generated, { kind: job.kind,
    restoreThinStaticContour: thinStaticContourKeys.has(key) }); }
  catch (error) {
    await reject(key, image, error.message);
    throw error;
  }
  const stem = key.split('/').slice(1).join('-').replace(/\.png$/, '');
  const digest = hash(generated), normalizedHash = hash(result.buffer);
  const name = `${stem}-${digest.slice(0, 16)}-${normalizedHash.slice(0, 16)}-4x.png`;
  const relative = `${job.kind}/${name}`;
  await mkdir(resolve(runtime, job.kind), { recursive: true });
  const master = resolve(folder, `master-${digest.slice(0, 16)}.png`);
  await access(resolve(image));
  await writeFile(master, generated);
  await writeFile(resolve(runtime, `${relative}.next`), result.buffer);
  await rename(resolve(runtime, `${relative}.next`), resolve(runtime, relative));
  const completed = { ...job, master: master.replace(`${root}\\`, '').replaceAll('\\', '/'),
    generatedHash: digest, normalizedHash, completedAt: new Date().toISOString(), quality: result.quality,
    file: `/custom/gfxv2/imagegen-library/${relative}`, w: job.w, h: job.h, scale: 4 };
  try {
    const previous = await json(resolve(folder, 'completed.json'));
    const previousNormalizedHash = previous.normalizedHash
      ?? hash(await readFile(resolve(root, 'apps/client/public', previous.file.replace(/^\//, ''))));
    await atomicJson(resolve(folder, `completed-${previous.generatedHash.slice(0, 16)}-${previousNormalizedHash.slice(0, 16)}.json`),
      { ...previous, normalizedHash: previousNormalizedHash });
    await atomicJson(resolve(folder, `completed-${previous.generatedHash.slice(0, 16)}.json`), previous);
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  await atomicJson(resolve(folder, `completed-${digest.slice(0, 16)}.json`), completed);
  await atomicJson(resolve(folder, `completed-${digest.slice(0, 16)}-${normalizedHash.slice(0, 16)}.json`), completed);
  await atomicJson(resolve(folder, 'completed.json'), completed);
  const index = await ensureSharded(await runtimeIndex());
  await publishReplacement(index, job.sourceFile, { file: completed.file, w: job.w, h: job.h, scale: 4,
    tool: completed.tool, generatedHash: digest, normalizedHash, completedAt: completed.completedAt });
  index.updatedAt = completed.completedAt;
  await atomicJson(resolve(runtime, 'index.json'), index);
  console.log(JSON.stringify({ key, file: completed.file, quality: completed.quality,
    completed: index.completedSprites, total: index.totalSprites }));
}
async function reject(key, image, reason) {
  if (!reason?.trim()) throw new Error('reject requires a specific --reason');
  const folder = resolve(art, safeKey(key).replace(/\.png$/, ''));
  const job = await json(resolve(folder, 'job.json'));
  const generated = await readFile(resolve(image)), digest = hash(generated);
  const master = resolve(folder, `rejected-master-${digest.slice(0, 16)}.png`);
  await writeFile(master, generated);
  await atomicJson(resolve(folder, `rejected-${digest.slice(0, 16)}.json`), {
    ...job, status: 'rejected', reason, rejectedAt: new Date().toISOString(), generatedHash: digest,
    master: master.replace(`${root}\\`, '').replaceAll('\\', '/'), published: false,
  });
  console.log(JSON.stringify({ key, rejected: true, reason, published: false }));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const option = name => { const position = process.argv.indexOf(`--${name}`); return position < 0 ? null : process.argv[position + 1]; };
  await withImagegenCliLock({ workspace, command: process.argv[2], key: option('key') }, async () => {
  switch (process.argv[2]) {
    case 'inventory': await inventory(); break;
    case 'shard': { const index = await splitMobilePages(await ensureSharded(await runtimeIndex()));
      console.log(JSON.stringify({ completed: index.completedSprites, shards: Object.keys(index.shards).length })); break; }
    case 'prepare': await prepare(option('key'), option('prompt-file'), process.argv.flatMap((value, i) =>
      value === '--reference' ? [process.argv[i + 1]] : []), process.argv.includes('--revise')); break;
    case 'accept': if (!option('image')) throw new Error('accept requires --image, the actual built-in generated output');
      await accept(option('key'), option('image')); break;
    case 'reject': if (!option('image')) throw new Error('reject requires --image');
      await reject(option('key'), option('image'), option('reason')); break;
    case 'status': { const index = await runtimeIndex(); console.log(JSON.stringify({ completed: index.completedSprites,
      total: index.totalSprites, pending: index.totalSprites - index.completedSprites, updatedAt: index.updatedAt,
      generationRunning: false })); break; }
    default: throw new Error('Use inventory | prepare --key kind/asset.png [--prompt-file file] | accept --key kind/asset.png --image file | status');
  }
  });
}
