// Path panoramas sample the visible canvas only on an explicit walk.
// Use the rounded world transform to align frames, including a change in
// elevation. Never request additional map data for a picture.
export const PANORAMA_SIZE = [3072, 2048];
export const ALBUM_LIMIT = 6;
const MAX_SHOTS = 56;
const [width, height] = PANORAMA_SIZE;
export function framePlan(camera, position) {
  const scale = 1 / camera.zoom;
  return {
    x: (camera.viewX - position.x) * scale,
    y: (camera.viewY - position.y) * scale,
    w: camera.viewW * scale,
    h: camera.viewH * scale,
  };
}

export function alignedRect(anchor, frame) {
  const scale = Math.min(780 / anchor.w, 540 / anchor.h, 0.9);
  return {
    x: Math.round(width / 2 + (frame.x - anchor.x - anchor.w / 2) * scale),
    y: Math.round(height / 2 + (frame.y - anchor.y - anchor.h / 2) * scale),
    w: Math.round(frame.w * scale),
    h: Math.round(frame.h * scale),
  };
}
const intersects = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function frameDecision(shots, next) {
  if (shots.length >= MAX_SHOTS) return 'full';
  if (!intersects(next, { x: 0, y: 0, w: width, h: height })) return 'edge';
  if (!shots.length) return 'add';
  if (!shots.some((s) => intersects(s, next))) return 'gap';
  if (shots.some((s) => Math.abs(s.x - next.x) < s.w * 0.21 && Math.abs(s.y - next.y) < s.h * 0.24))
    return 'covered';
  return 'add';
}
const canvas = (w, h) => {
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  return out;
};
export class PathPanorama {
  constructor(map) {
    this.map = map;
    this.shots = [];
    this.sheet = canvas(width, height);
    this.thumb = canvas(196, 104);
    this.thumb.setAttribute('aria-label', 'Live panorama');
  }
  append(frame, getSource) {
    this.anchor ??= frame;
    const rect = alignedRect(this.anchor, frame);
    const state = frameDecision(this.shots, rect);
    if (state !== 'add') return state;
    const source = getSource();
    const ctx = this.sheet.getContext('2d');
    const { x, y, w, h } = rect;
    // Fill empty pixels first. Then feather the outer twelve percent of
    // the new exposure across the older frame, without seams at the edge.
    ctx.globalCompositeOperation = 'destination-over';
    ctx.drawImage(source, x, y, w, h);
    ctx.globalCompositeOperation = 'source-over';
    if (this.shots.length) {
      const scratch = source.getContext('2d');
      scratch.globalCompositeOperation = 'destination-in';
      for (const [u, v] of [
        [source.width, 0],
        [0, source.height],
      ]) {
        const mask = scratch.createLinearGradient(0, 0, u, v);
        for (const [at, color] of [
          [0, 'transparent'],
          [0.12, 'black'],
          [0.88, 'black'],
          [1, 'transparent'],
        ])
          mask.addColorStop(at, color);
        scratch.fillStyle = mask;
        scratch.fillRect(0, 0, source.width, source.height);
      }
      ctx.drawImage(source, x, y, w, h);
    }
    source.width = source.height = 1;
    this.shots.push(rect);
    this.bounds = {
      x1: Math.max(0, Math.min(x, this.bounds?.x1 ?? width)),
      y1: Math.max(0, Math.min(y, this.bounds?.y1 ?? height)),
      x2: Math.min(width, Math.max(x + w, this.bounds?.x2 ?? 0)),
      y2: Math.min(height, Math.max(y + h, this.bounds?.y2 ?? 0)),
    };
    const preview = this.thumb.getContext('2d');
    preview.clearRect(0, 0, 196, 104);
    preview.drawImage(this.sheet, 0, 0, 196, 104);
    preview.strokeStyle = '#e8cc80';
    preview.strokeRect((x * 196) / width, (y * 104) / height, (w * 196) / width, (h * 104) / height);
    return 'add';
  }
  image() {
    if (!this.bounds) return null;
    const { x1, y1, x2, y2 } = this.bounds;
    const result = canvas(x2 - x1, y2 - y1);
    result.getContext('2d').drawImage(this.sheet, -x1, -y1);
    return result;
  }
  destroy() {
    this.sheet.width = this.sheet.height = this.thumb.width = this.thumb.height = 1;
    this.shots.length = 0;
    this.bounds = this.anchor = null;
  }
}

export function encodeImage(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(Error('Could not encode the image.'))),
      'image/png',
    );
  });
}

// Keep the album in the character's local browser profile. A write
// transaction protects the album limit across simultaneous tabs.
export async function album(scope, action = 'list', value) {
  if (!scope || !globalThis.indexedDB) throw Error('Browser storage unavailable. Export a PNG instead.');
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('nodeuo.walks', 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore('pictures', { keyPath: 'id' }).createIndex('owner', 'scope');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => resolve(req.result);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('pictures', action === 'list' ? 'readonly' : 'readwrite');
      const table = tx.objectStore('pictures'),
        req = table.index('owner').getAll(scope, ALBUM_LIMIT);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error ?? Error('Album unavailable.'));
      req.onsuccess = () => {
        result = req.result;
        if (action === 'delete' && result.some((e) => e.id === value)) table.delete(value);
        if (action === 'save') {
          if (result.length >= ALBUM_LIMIT)
            return reject(Error('Album full. Remove one of your six pictures first.'));
          const now = Date.now();
          const item = {
            id: scope + ':' + now,
            scope,
            created: now,
            map: value.map,
            frames: value.frames,
            blob: value.blob,
          };
          table.add(item);
          result = item;
        }
      };
    });
  } finally {
    db.close();
  }
}
