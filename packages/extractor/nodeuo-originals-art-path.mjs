import { createHash } from 'node:crypto';
import { existsSync, globSync } from 'node:fs';
import { resolve } from 'node:path';
import { ORIGINALS_FILE, ORIGINALS_ROOT } from '../../apps/client/src/assets/original-art-index.js';

export const ORGANIZED_ORIGINALS_LAYOUT = 'organized-v1';
export const LEGACY_ORIGINALS_ARCHIVE = 'public/custom/nodeuo-originals/.sources/archive/previous-public-layout';
const artRoot = `${ORIGINALS_ROOT}art/`;
const directories = { land: 'lands', static: 'statics', gump: 'gumps', texmap: 'texmaps' };

export function originalsPublishedArtPath(filename, directory) {
  if (typeof filename !== 'string' || filename.trim() !== filename || !/^[a-z0-9_-]+\.png$/i.test(filename)) {
    throw new TypeError('Expected an Originals PNG basename');
  }
  if (directory !== undefined) {
    if (typeof directory !== 'string' || !/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/.test(directory)) {
      throw new TypeError('Expected a relative Originals art directory');
    }
    return `${artRoot}${directory}/${filename}`;
  }
  if (/^[0-9a-f]{64}\.png$/i.test(filename)) {
    return `${ORIGINALS_ROOT}art/catalog/${filename.slice(0, 2).toLowerCase()}/${filename}`;
  }
  const bucket = createHash('sha256').update(filename, 'utf8').digest('hex').slice(0, 2);
  return `${ORIGINALS_ROOT}art/authored/${bucket}/${filename}`;
}

export function matchesOriginalsArtPath(file, filename) {
  return typeof file === 'string' && ORIGINALS_FILE.test(file) && file.slice(file.lastIndexOf('/') + 1) === filename;
}

export function originalsCatalogDirectory(source, mobileRoutes) {
  const tile = /^gfxv2\/ai4x\/hd\/(land|static|gump|texmap)\/([a-f0-9]{2,6})[a-f0-9]{2}\.png$/.exec(source);
  if (tile) return `${directories[tile[1]]}/${tile[2]}`;
  const page = /^gfxv2\/ai4x\/hd\/mobiles\/(\d{3})\//.exec(source);
  if (page) return mobileRoutes?.get(source) ?? `mobiles/unmapped/page-${page[1]}`;
  throw new TypeError(`Invalid Originals catalog key: ${source}`);
}

export function existingOriginalsArtPath(publicRoot, filename) {
  const file = originalsPublishedArtPath(filename);
  const legacy = `${ORIGINALS_ROOT}art/${filename}`;
  for (const candidate of [file, legacy]) {
    const path = resolve(publicRoot, candidate.slice(1));
    if (existsSync(path)) return path;
  }
  const archive = resolve(publicRoot, '..', LEGACY_ORIGINALS_ARCHIVE, file.slice(artRoot.length));
  if (existsSync(archive)) return archive;
  const active = resolve(publicRoot, artRoot.slice(1));
  if (existsSync(active)) {
    const matches = globSync(`**/${filename}`, { cwd: active });
    if (matches.length) return resolve(active, matches[0]);
  }
  return resolve(publicRoot, file.slice(1));
}
