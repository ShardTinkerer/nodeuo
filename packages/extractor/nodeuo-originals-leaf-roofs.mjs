import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { parseLeafRoofPlacements, validLeafRoofPlacementPath } from '../../apps/client/src/assets/originals-roof-placements.js';
import sharp from './safe-sharp.js';

const pngPattern = /^\/custom\/nodeuo-originals\/art\/leaf-roofs\/([a-f0-9]{64})\.png$/;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

async function verifyNativePlacements(placements, assets, facet) {
  const spec = JSON.parse(await readFile(resolve(assets, 'statics' + facet + '.json'), 'utf8'));
  const { blocksWide, blocksTall, totalBlocks, staticBytes, idxBytesPerBlock, idxFile, datFile } = spec;
  if (![blocksWide, blocksTall].every(n => Number.isSafeInteger(n) && n > 0) || totalBlocks !== blocksWide * blocksTall
    || staticBytes !== 7 || idxBytesPerBlock !== 8 || typeof idxFile !== 'string' || basename(idxFile) !== idxFile
    || typeof datFile !== 'string' || basename(datFile) !== datFile) {
    throw new Error('Invalid installed native leaf roof facet');
  }
  const [index, statics] = await Promise.all([idxFile, datFile].map(file => readFile(resolve(assets, file))));
  if (index.length !== totalBlocks * idxBytesPerBlock) throw new Error('Invalid installed native leaf roof index');
  const parsed = new Map();
  function recordsAt(x, y) {
    const bx = Math.floor(x / 8), by = Math.floor(y / 8);
    if (bx < 0 || bx >= blocksWide || by < 0 || by >= blocksTall) return [];
    const block = bx * blocksTall + by;
    if (!parsed.has(block)) {
      const at = block * idxBytesPerBlock;
      const start = index.readUInt32LE(at), size = index.readUInt32LE(at + 4);
      const cells = Array.from({ length: 64 }, () => []);
      if (start !== 0xffffffff && size !== 0) {
        if (size % staticBytes || start + size > statics.length) throw new Error('Invalid installed leaf roof block ' + block);
        for (let p = start; p < start + size; p += staticBytes) {
          const lx = statics[p + 2], ly = statics[p + 3];
          if (lx < 8 && ly < 8) cells[lx * 8 + ly].push([statics.readUInt16LE(p), statics.readInt8(p + 4)]);
        }
      }
      parsed.set(block, cells);
    }
    return parsed.get(block)[(x % 8) * 8 + y % 8];
  }

  for (const { id, x, y, z, mode } of placements) {
    const presentAt = (dy, height) => recordsAt(x, y + dy).some(([tile, nativeZ]) => tile === id && nativeZ === height);
    if (!presentAt(0, z)) throw new Error('Missing native leaf roof placement ' + [id, x, y, z].join('/'));
    const rise = id === 0x2ba5 ? -3 : 3;
    const level = presentAt(-1, z) || presentAt(1, z);
    const pitch = presentAt(-1, z - rise) || presentAt(1, z + rise);
    if (level === pitch || (mode === 'level') !== level) {
      throw new Error('Unproven native leaf roof role ' + [id, x, y, z, mode].join('/'));
    }
  }
}

export async function readOriginalsLeafRoofBundle(path, assets) {
  const bundle = JSON.parse(await readFile(path, 'utf8'));
  const file = bundle?.leafRoofPlacements?.file;
  if (bundle?.schemaVersion !== 1 || !validLeafRoofPlacementPath(file) || !Array.isArray(bundle.files)
    || !Number.isSafeInteger(bundle.placements) || bundle.placements < 1) throw new Error('Expected a staged Originals leaf roof bundle');

  const read = file => readFile(resolve(dirname(path), file.slice(1)));
  const index = await read(file);
  if (basename(file) !== 'leaf-roofs-' + digest(index).slice(0, 20) + '.json') {
    throw new Error('Originals leaf roof manifest contents changed');
  }
  const doc = JSON.parse(index), rows = parseLeafRoofPlacements(doc);
  if (!rows || rows.size !== bundle.placements) throw new Error('Invalid Originals leaf roof placements');
  const images = new Map([...rows.values()].map(row => [row.file, row]));
  const declared = new Set(bundle.files);
  if (declared.size !== bundle.files.length || declared.size !== images.size + 1
    || !declared.has(file) || [...images.keys()].some(path => !declared.has(path) || !pngPattern.test(path))) {
    throw new Error('Invalid Originals leaf roof bundle file list');
  }

  const [art] = await Promise.all([
    Promise.all([...images].map(async ([path, row]) => {
      const bytes = await read(path);
      if (digest(bytes) !== pngPattern.exec(path)[1]) throw new Error('Originals leaf roof PNG contents changed: ' + path);
      const image = sharp(bytes);
      const metadata = await image.metadata();
      if (metadata.format !== 'png' || !metadata.hasAlpha || metadata.width !== row.width * row.scale
          || metadata.height !== row.height * row.scale) throw new Error('Invalid 4× leaf roof geometry: ' + path);
      await image.raw().toBuffer();
      return [path, bytes];
    })),
    verifyNativePlacements(doc.placements, assets, doc.facet),
  ]);
  return { descriptor: { file }, files: [...art, [file, index]], placements: rows.size, artFiles: images.size };
}
