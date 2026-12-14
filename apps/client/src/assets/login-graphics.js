import { gfxV2Catalog, originalArtCatalog, saveGraphicsVersion, usesGfxV2 } from './gfxv2.js';
import { ORIGINALS_ROOT } from './original-art-index.js';

// The art index can exceed 80 MB. Check its headers before requesting even
// the small support catalog, and leave the full download until sign-in.
export async function probeLoginGraphics() {
  const controller = new AbortController();
  let deadline;
  const timeout = new Promise((resolve) => {
    deadline = setTimeout(() => { controller.abort(); resolve(null); }, 5000);
  });
  const check = async () => {
    const response = await fetch(`${ORIGINALS_ROOT}index.json`, {
      method: 'HEAD', cache: 'no-cache', signal: controller.signal,
    });
    const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (!response.ok || response.status === 204 || response.headers.get('content-length') === '0'
      || (mime !== 'application/json' && mime !== 'text/json' && !mime?.endsWith('+json'))) return null;
    const catalog = await gfxV2Catalog();
    if (catalog?.scale !== 4) return null;
    const stamp = response.headers.get('etag') || response.headers.get('last-modified');
    return { catalog, stamp };
  };
  try { return await Promise.race([check(), timeout]); }
  catch { return null; }
  finally { clearTimeout(deadline); }
}

export function restoreClassicGraphics(manager) {
  if (!usesGfxV2(manager.graphicsVersion)) return;
  manager.graphicsVersion = 'classic';
  saveGraphicsVersion('classic');
}

/** Recheck revisions at sign-in and share verified indexes with character
 * creation and world initialization. Never cache a failed catalog fetch. */
export async function prepareLoginGraphics(manager, probe = probeLoginGraphics()) {
  const available = await probe;
  if (!available) return 'classic';
  const { catalog, stamp } = available;
  const revision = catalog.finishedAt ?? catalog.startedAt ?? '';
  if (manager._gfxV2Revision && manager._gfxV2Revision !== revision) return 'reload';
  const art = stamp && manager._originalArtStamp === stamp && manager._originalArtPromise
    ? manager._originalArtPromise : originalArtCatalog();
  const originals = await art;
  if (!originals) return 'classic';
  if (manager._originalArt && manager._originalArt.updatedAt !== originals.updatedAt) return 'reload';
  manager._gfxV2IndexPromise = Promise.resolve(catalog);
  manager._originalArtPromise = art;
  manager._originalArtStamp = stamp;
  return 'originals';
}
