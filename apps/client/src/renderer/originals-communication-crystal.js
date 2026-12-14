import { ORIGINALS_FILE } from '../assets/original-art-index.js';

export function isDormantOriginalCommunicationCrystal(id, graphicsVersion, texture, itemFlags) {
  const movable = ((itemFlags | 0) & 0x20) !== 0;
  return movable && id === 0x1ed0 && graphicsVersion === 'originals'
    && texture?.width === 17 && texture.height === 24
    && ORIGINALS_FILE.test(texture._uoGfxV2File ?? '');
}
