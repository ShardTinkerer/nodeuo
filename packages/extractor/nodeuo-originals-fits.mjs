import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { ORIGINALS_FILE, ORIGINALS_ROOT, isOriginalsRecordMap, validOriginalsDyeMix } from '../../apps/client/src/assets/original-art-index.js';
import { validOriginalsDirectEquipmentActions, validOriginalsFitActionEquipment, validOriginalsFitEquipmentActionOverrides,
  validOriginalsMountedRider } from '../../apps/client/src/assets/originals-fit-action-equipment.js';
import { validOriginalsFitSupplementalActions } from '../../apps/client/src/assets/originals-fit-supplemental-actions.js';
import { validOriginalsFitItemOverrides } from '../../apps/client/src/assets/originals-fit-item-overrides.js';
import sharp from './safe-sharp.js';

const manifestPattern = /^\/custom\/nodeuo-originals\/fits\/fit-(\d{1,5})-([a-f0-9]{16,64})\.json$/;
const assetPattern = /[/-]([a-f0-9]{16,64})\.png$/;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const valid = (value, low, high) => Number.isInteger(value) && value >= low && value <= high;

export function fitLocalPath(runtime, file) {
  return resolve(runtime, file.slice(ORIGINALS_ROOT.length));
}

export async function writableFitLocalPath(runtime, file) {
  const path = fitLocalPath(runtime, file);
  await mkdir(dirname(path), { recursive: true });
  return path;
}

/** Check metadata and enumerate the scoped rows before adding public pointers. */
export async function readWearableFit(runtime, wearer, descriptor) {
  const file = descriptor?.file;
  const match = typeof file === 'string' && manifestPattern.exec(file);
  if (!valid(wearer, 1, 65535) || !match || Number(match[1]) !== wearer) throw new Error(`Invalid fit path for ${wearer}`);
  const bytes = await readFile(fitLocalPath(runtime, file));
  if (!digest(bytes).startsWith(match[2])) throw new Error(`Fit descriptor changed: ${file}`);
  const fit = JSON.parse(bytes);
  if (fit?.schemaVersion !== 1 || fit.format !== 'nodeuo.original-wearable-fit' || fit.complete !== true
      || fit.wearer !== wearer || !isOriginalsRecordMap(fit.frames) || !isOriginalsRecordMap(fit.frames[wearer])
      || !isOriginalsRecordMap(fit.paperdolls)
      || !validOriginalsFitActionEquipment(fit.requiredEquipment, fit.frames, wearer)
      || !validOriginalsFitEquipmentActionOverrides(fit.equipmentActionOverrides, fit.frames, wearer)
      || !validOriginalsDirectEquipmentActions(fit.directEquipmentActions, fit.frames, wearer)
      || !validOriginalsMountedRider(fit.mountedRider, fit.frames, wearer, fit.requiredEquipment, fit.mountedRiderTracks)
      || !validOriginalsFitSupplementalActions(fit.supplementalActions, fit.frames, wearer)
      || !validOriginalsFitItemOverrides(fit.itemOverrides, fit.frames, fit.paperdolls, wearer, fit.directEquipmentActions)
      || !validOriginalsDyeMix(fit.dyeMix)) {
    throw new Error(`Invalid fit descriptor ${file}`);
  }
  const images = new Map();
  function add(row, mobile) {
    if (!row || row.scale !== 4 || !ORIGINALS_FILE.test(row.file) || !assetPattern.test(row.file)
        || !valid(row.w, 1, 4096) || !valid(row.h, 1, 4096)
        || (mobile ? !valid(row.cx, -4096, 4096) || !valid(row.cy, -4096, 4096) : row.w !== 260 || row.h !== 237)) {
      throw new Error(`Invalid artwork in fit ${wearer}`);
    }
    const previous = images.get(row.file);
    if (previous && (previous.w !== row.w || previous.h !== row.h)) throw new Error(`Conflicting fit dimensions for ${row.file}`);
    images.set(row.file, row);
  }
  let animationRows = 0;
  for (const [body, actions] of Object.entries(fit.frames)) {
    if (!valid(Number(body), 1, 65535) || !isOriginalsRecordMap(actions)) throw new Error(`Invalid fit body ${body}`);
    for (const [action, directions] of Object.entries(actions)) {
      if (!valid(Number(action), 0, 255) || !isOriginalsRecordMap(directions)) throw new Error(`Invalid fit action ${action}`);
      for (const [direction, rows] of Object.entries(directions)) {
        if (!valid(Number(direction), 0, 4) || !Array.isArray(rows) || rows.length < 1 || rows.length > 64) {
          throw new Error(`Invalid direction ${direction} in fit ${wearer}`);
        }
        for (const row of rows) add(row, true);
        animationRows += rows.length;
      }
    }
  }
  for (const [id, row] of Object.entries(fit.paperdolls)) {
    if (!valid(Number(id), 1, 65535)) throw new Error(`Invalid fit paperdoll ${id}`);
    add(row, false);
  }
  if (!animationRows || !Object.keys(fit.paperdolls).length) throw new Error(`Fit ${wearer} is empty`);
  return { file, bytes, fit, images, animationRows };
}

export async function verifyWearableFitImage(runtime, row) {
  const bytes = await readFile(fitLocalPath(runtime, row.file));
  if (!digest(bytes).startsWith(assetPattern.exec(row.file)?.[1] ?? '-')) throw new Error(`Fit PNG changed: ${row.file}`);
  const metadata = await sharp(bytes).metadata();
  if (metadata.format !== 'png' || !metadata.hasAlpha || metadata.width !== row.w * 4 || metadata.height !== row.h * 4) {
    throw new Error(`Invalid 4× geometry for ${row.file}`);
  }
  return bytes;
}
