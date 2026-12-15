// Incremental index of runtime door items over their canonical closed tiles.
// Chunk rendering uses it to suppress the matching sta*.mul door without
// scanning every world item. No Pixi dependency; ownership stays explicit.

import { doorPiece } from './door-pieces.js';

export const OPEN_OFFSETS_BY_PIECE = Object.freeze([
  { dx: -1, dy: 0 },
  { dx: 1, dy: -1 },
  { dx: -1, dy: 1 },
  { dx: 1, dy: 1 },
  { dx: 1, dy: 1 },
  { dx: 1, dy: -1 },
  { dx: 0, dy: 0 },
  { dx: 0, dy: -1 },
]);

export class DoorTileIndex {
  constructor({ resolveDoorPiece, chunkSize = 8 }) {
    this.doorPiece = resolveDoorPiece;
    this.chunkSize = chunkSize;
    this.bySerial = new Map();
    this.byThreshold = new Map();
  }

  chunkKey(x, y) {
    return (Math.floor(y / this.chunkSize) << 16) | (Math.floor(x / this.chunkSize) & 0xffff);
  }

  tileKey(x, y) {
    return ((y & 0xffff) << 16) | (x & 0xffff);
  }

  graphicState(itemId) {
    const piece = doorPiece(itemId | 0, this);
    if (!piece) return null;
    piece.openId = piece.closedId + 1;
    piece.offset = OPEN_OFFSETS_BY_PIECE[piece.info.pieceIdx & 7];
    return piece;
  }

  // Open graphics can be one tile over a chunk boundary. Match the hinge
  // on the same storey so that an upstairs door is never hidden downstairs.
  _threshold(state, x, y, z = 0) {
    if (state.isOpen) {
      x -= state.offset.dx;
      y -= state.offset.dy;
    }
    const tile = this.tileKey(x, y);
    const key = tile * 256 + z;
    let entry = this.byThreshold.get(key);
    if (!entry) {
      entry = { key, tile, chunk: this.chunkKey(x, y), count: 0, sprites: new Set() };
      this.byThreshold.set(key, entry);
    }
    return entry;
  }

  // Bind after all asynchronous static texture work. Either side may
  // arrive first or disappear while the other side is still loading.
  trackStatic(id, x, y, z, sprite) {
    const state = this.graphicState(id);
    if (!state) return null;
    const entry = this._threshold(state, x, y, z);
    entry.sprites.add(sprite);
    sprite.renderable = !entry.count;
    return () => {
      sprite.renderable = true;
      entry.sprites.delete(sprite);
      if (!entry.count && !entry.sprites.size && this.byThreshold.get(entry.key) === entry)
        this.byThreshold.delete(entry.key);
    };
  }

  register(item, state = this.graphicState(item?.itemId)) {
    if (!item) return null;
    const serial = item.serial >>> 0;
    if (!state || item.parent || item.multiId != null) {
      this.unregister(serial);
      return null;
    }
    const entry = this._threshold(state, item.x, item.y, item.z);
    const old = this.bySerial.get(serial);
    if (old === entry) return entry.chunk;
    if (old) this.unregister(serial);
    this.bySerial.set(serial, entry);
    if (++entry.count === 1) for (const sprite of entry.sprites) sprite.renderable = false;
    return entry.chunk;
  }

  unregister(serial) {
    const key = serial >>> 0;
    const entry = this.bySerial.get(key);
    if (!entry) return null;
    this.bySerial.delete(key);
    if (--entry.count === 0) {
      if (!entry.sprites.size) this.byThreshold.delete(entry.key);
      else for (const sprite of entry.sprites) sprite.renderable = true;
    }
    return entry.chunk;
  }

  has(serial) { return this.bySerial.has(serial >>> 0); }
  chunkFor(serial) { return this.bySerial.get(serial >>> 0)?.chunk; }

  // Diagnostic snapshot only. Rendering uses direct threshold lookups.
  tilesForChunkKey(chunkKey) {
    const tiles = new Set();
    for (const entry of this.byThreshold.values()) {
      if (entry.chunk === chunkKey && entry.count) tiles.add(entry.tile);
    }
    return tiles;
  }

  clear() {
    for (const entry of this.byThreshold.values()) {
      for (const sprite of entry.sprites) sprite.renderable = true;
    }
    this.bySerial.clear();
    this.byThreshold.clear();
  }
}
