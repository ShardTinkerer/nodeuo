import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { isOriginalsRecordMap } from '../../apps/client/src/assets/original-art-index.js';
import { ORIGINALS_CURSOR_ROLES, parseOriginalsAuxiliary } from '../../apps/client/src/assets/originals-auxiliary.js';
import sharp from './safe-sharp.js';

export async function readOriginalsAuxiliaryBundle(path, assets) {
  const [index, nativeLights] = await Promise.all([
    readFile(path),
    readFile(resolve(assets, 'lights.json'), 'utf8').then(JSON.parse),
  ]);
  const parsed = parseOriginalsAuxiliary(JSON.parse(index));
  if (!parsed?.cursors || !parsed.lights || !isOriginalsRecordMap(nativeLights.entries)) {
    throw new Error('Missing Originals cursor or light atlas');
  }
  const cursorNames = Object.keys(parsed.cursors.cells);
  const lightIds = Object.keys(parsed.lights.cells).map(Number);
  const lightTargets = Object.keys(nativeLights.entries).map(Number);
  if (cursorNames.length !== ORIGINALS_CURSOR_ROLES.length || !ORIGINALS_CURSOR_ROLES.every(name => cursorNames.includes(name))
      || lightIds.length !== lightTargets.length || !lightTargets.every(id => lightIds.includes(id))) {
    throw new Error('The auxiliary bundle omits a cursor or light role');
  }
  for (const id of lightTargets) {
    const native = nativeLights.entries[id];
    const art = parsed.lights.cells[id];
    if (art.w !== native.w || art.h !== native.h) throw new Error(`Invalid footprint for Originals light ${id}`);
  }
  const files = await Promise.all([parsed.cursors, parsed.lights].map(async atlas => {
    const name = basename(atlas.file);
    const bytes = await readFile(resolve(dirname(path), name));
    const hash = createHash('sha256').update(bytes).digest('hex');
    const metadata = await sharp(bytes).metadata();
    if (!name.endsWith(`-${hash.slice(0, 20)}.png`) || metadata.format !== 'png'
        || metadata.width !== atlas.w || metadata.height !== atlas.h || !metadata.hasAlpha) {
      throw new Error(`Invalid Originals auxiliary atlas ${name}`);
    }
    return [name, bytes];
  }));
  return { index, files, cursorNames, lightIds };
}
