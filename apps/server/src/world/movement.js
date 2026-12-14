import { createMovement } from './movement-core.js';
import { landProvider } from './land-provider.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_TILEDATA = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..', '..', '..', 'client', 'public', 'assets', 'tiledata.json',
);

let TILEDATA = null;
export async function preloadTileData(file = DEFAULT_TILEDATA) {
  if (TILEDATA !== null) return TILEDATA;
  try { TILEDATA = JSON.parse(await fs.promises.readFile(file, 'utf8')); }
  catch { TILEDATA = { land: [], statics: [] }; }
  return TILEDATA;
}
function loadTileData() {
  if (TILEDATA !== null) return TILEDATA;
  try {
    TILEDATA = JSON.parse(fs.readFileSync(DEFAULT_TILEDATA, 'utf8'));
  } catch {
    TILEDATA = { land: [], statics: [] };
  }
  return TILEDATA;
}

/** Public accessor for the static height table — used by LOS. */
export function staticHeightFor(tileId) {
  const td = loadTileData();
  return td.statics?.[tileId]?.height | 0;
}

/** Expose the parsed tiledata table for admin tools (search palette,
 *  inspector). The two arrays are large (16384 land + 65536 statics)
 *  so callers should paginate or filter at use time, not iterate raw. */
export function tileDataTable() {
  return loadTileData();
}

/** Public accessor for the static weight table — used by inventory
 *  load calc. Tiledata weights are byte values 0..255. ServUO treats
 *  255 as "non-pickupable" (sentinel for unmovables); we surface that
 *  via 0 so totalWeight rolls up the rest cleanly. */
export function staticWeightFor(tileId) {
  const td = loadTileData();
  const w = td.statics?.[tileId]?.weight | 0;
  return w === 255 ? 0 : w;
}

// Share the resolver with isolated editor sessions without exposing the live providers.
export const { setRuntimeSolidAt, setRuntimeSurfaceAt, findStandingZ, resolveStandingZ, resolveStep } =
  createMovement(landProvider, loadTileData);
