import { ORIGINALS_ROOT, isOriginalsRecordMap } from './original-art-index.js';

export const ORIGINALS_AUXILIARY_ROOT = `${ORIGINALS_ROOT}auxiliary/`;
export const ORIGINALS_AUXILIARY_FORMAT = 'nodeuo.original-auxiliary';
export const ORIGINALS_ACTIVE_LIGHTS = [1, 2, 6, 28, 29];

export const ORIGINALS_CURSOR_ROLES = [
  'default', 'walk-n', 'walk-ne', 'walk-e', 'walk-se', 'walk-s', 'walk-sw', 'walk-w', 'walk-nw',
  'drag-grab', 'drag-grab2', 'drag-grab3', 'drag-hold', 'target-neutral', 'target-harmful',
  'target-beneficial', 'target-self', 'attack', 'hourglass', 'text-edit', 'help',
];
const optionalCursorRoles = new Set(['drag-grab2', 'drag-grab3', 'target-self', 'text-edit']);
export const ORIGINALS_ACTIVE_CURSOR_ROLES = ORIGINALS_CURSOR_ROLES.filter(name => !optionalCursorRoles.has(name));
const cursorRoles = new Set(ORIGINALS_CURSOR_ROLES);
const isInteger = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const hasArea = ({ x, y, w, h }, atlas) => isInteger(x, 0, atlas.w) && isInteger(y, 0, atlas.h)
  && isInteger(w, 1, atlas.w - x) && isInteger(h, 1, atlas.h - y);

function parseAtlas(atlas, kind, accept) {
  const path = new RegExp(`^${ORIGINALS_AUXILIARY_ROOT}${kind}-[a-f0-9]{20}\\.png$`);
  if (typeof atlas?.file !== 'string' || !path.test(atlas.file) || !isInteger(atlas.w, 1, 4096) || !isInteger(atlas.h, 1, 4096)
      || !isOriginalsRecordMap(atlas.cells)) return null;
  const cells = Object.fromEntries(Object.entries(atlas.cells)
    .filter(([id, cell]) => isOriginalsRecordMap(cell) && hasArea(cell, atlas) && accept(id, cell)));
  return Object.keys(cells).length ? { file: atlas.file, w: atlas.w, h: atlas.h, cells } : null;
}

export function parseOriginalsAuxiliary(index) {
  if (index?.schemaVersion !== 1 || index.format !== ORIGINALS_AUXILIARY_FORMAT) return null;
  const scale = index.cursors?.scale;
  const cursors = isInteger(scale, 1, 4) && parseAtlas(index.cursors, 'cursors', (name, cell) =>
    cursorRoles.has(name) && cell.w % scale === 0 && cell.h % scale === 0
    && isInteger(cell.hotspotX, 0, cell.w / scale - 1) && isInteger(cell.hotspotY, 0, cell.h / scale - 1));
  const lights = parseAtlas(index.lights, 'lights', (id, cell) =>
    /^(0|[1-9][0-9]?)$/.test(id) && Number(id) <= 55 && /^[A-Z][a-zA-Z0-9]+$/.test(cell.role)
    && isInteger(cell.radius, 1, Math.max(cell.w, cell.h)) && isInteger(cell.peak, 1, 31)
    && ['emission', 'shade'].includes(cell.polarity));
  return { cursors: cursors ? { ...cursors, scale } : null, lights };
}

export async function loadOriginalsAuxiliary(manager, fetcher = globalThis.fetch) {
  if (manager.graphicsVersion !== 'originals') return null;
  manager._originalsAuxiliaryPromise ??= (async () => {
    try {
      const response = await fetcher(`${ORIGINALS_AUXILIARY_ROOT}index.json`, { cache: 'no-cache' });
      if (!response.ok || !response.headers.get('content-type')?.includes('json')) return null;
      return parseOriginalsAuxiliary(await response.json());
    } catch { return null; }
  })();
  return manager._originalsAuxiliaryPromise;
}
