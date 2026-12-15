// Terrain, statics and live land edits share one set of caches per map facet.
import { bus } from '../core/event-bus.js';
import { fetchBinary, fetchBinaryRange } from './asset-fetch.js';

const BASE = '/assets';
const BLOCK_BYTES = 196; // 4-byte header + 64×3 LandTile
const MAP_BLOCK_CACHE_MAX = 16_384;
const STATIC_BLOCK_CACHE_MAX = 16_384;
const RANGE_BLOCK_GROUP_MAX = 64;
const STATIC_RANGE_GROUP_MAX_BYTES = 512 * 1024;
const STATIC_RANGE_MERGE_GAP_BYTES = 1024;
const OVERLAY_KEY_FACET = 0x100000000;
const OVERLAY_KEY_AXIS = 0x10000;

function packedFacetXY(facet, x, y) {
  return ((facet & 0xff) * OVERLAY_KEY_FACET)
       + ((y & 0xffff) * OVERLAY_KEY_AXIS)
       + (x & 0xffff);
}

function unpackFacetXY(key) {
  const facet = Math.floor(key / OVERLAY_KEY_FACET) & 0xff;
  const rem = key - facet * OVERLAY_KEY_FACET;
  return {
    facet,
    x: rem & 0xffff,
    y: Math.floor(rem / OVERLAY_KEY_AXIS) & 0xffff,
  };
}

export class FacetAssets {
  constructor() {
    /** Multi-facet support — one entry per facet (0=Felucca .. 5=TerMur).
     *  Each entry holds the loaded binaries + meta JSON. Loaded lazily:
     *  the *current* facet is fetched in init(); others materialise on the
     *  first `setFacet(n)` call. Missing facets stay null silently.
     *  @type {Record<number, any>} */
    this._facets = Object.create(null);
    /** Currently-selected facet (matches `world.player.map`). */
    this.currentFacet = 0;
    /** Backwards-compat aliases — point at the *current* facet's data so
     *  existing callers (`assets.mapMeta`, `assets.fetchBlock(cx,cy)`) work
     *  unchanged. Updated by `setFacet()`. */
    this.mapMeta = null;
    this.staticsMeta = null;
    /** Backwards-compat aliases — point at the *current* facet's slabs.
     *  Updated by `setFacet()`. New callers should go through facet methods. */
    this._staidx = null;
    this._mapData = null;
    this._staticsData = null;
    this._staticCache = new Map();
  }

  // ---------------------------------------------------------------------
  // Map blocks (8×8 land tiles per chunk) — multi-facet aware

  /** Stream the binary terrain + statics slabs for `facet` into memory.
   *  Idempotent (no-op when already cached). */
  async _loadFacetBins(facet, onProgress = () => {}) {
    const slot = this._facets[facet];
    if (!slot) return null;
    const terrainReady = !slot.mapMeta || !!slot.mapData || slot.mapRangeReady;
    const staticsReady = !slot.staticsMeta
      || (!!slot.staidx && (!!slot.staticsData || slot.staticsRangeReady));
    if (terrainReady && staticsReady) return slot;
    // WorldMap, facet-change and the renderer may request the same facet in
    // the same frame. Share one complete fetch instead of racing 2-3 binary
    // downloads whose partial completions could make an early map render see
    // terrain without statics (or vice versa).
    if (slot.loadPromise) return slot.loadPromise;
    slot.loadPromise = this._loadFacetBinsOnce(facet, slot, onProgress);
    try { return await slot.loadPromise; }
    finally { slot.loadPromise = null; }
  }

  async _loadFacetBinsOnce(facet, slot, onProgress = () => {}) {
    onProgress(0.0, `facet ${facet} loading`);
    // Probe byte ranges instead of materialising the full 90 MB map and
    // 20 MB statics slabs. A server that ignores Range returns HTTP 200;
    // in that compatibility case we retain the complete response and use
    // the legacy in-memory path. Native NodeUO/Vite respond with 206.
    const mapJob = slot.mapMeta && !slot.mapData && !slot.mapRangeReady
      ? fetchBinaryRange(`${BASE}/map${facet}.bin`, 0, BLOCK_BYTES).catch((e) => {
          console.warn(`[assets] map${facet}.bin load failed`, e); return null;
        })
      : Promise.resolve(null);
    const idxJob = slot.staticsMeta && !slot.staidx
      ? fetchBinary(`${BASE}/staidx${facet}.bin`).catch((e) => {
          console.warn(`[assets] staidx${facet}.bin load failed`, e); return null;
        })
      : Promise.resolve(null);
    const datJob = slot.staticsMeta && !slot.staticsData && !slot.staticsRangeReady
      ? fetchBinaryRange(`${BASE}/statics${facet}.bin`, 0, 1).catch((e) => {
          console.warn(`[assets] statics${facet}.bin load failed`, e); return null;
        })
      : Promise.resolve(null);
    const [mapResult, idxAb, datResult] = await Promise.all([mapJob, idxJob, datJob]);
    const expectedMapBytes = (slot.mapMeta?.totalBlocks | 0) * (slot.mapMeta?.blockBytes | 0);
    if (mapResult?.status === 206 && mapResult.buffer.byteLength === BLOCK_BYTES) {
      slot.mapRangeReady = true;
      slot.mapBlockCache.set(0, new DataView(mapResult.buffer));
    } else if (mapResult?.buffer?.byteLength >= expectedMapBytes) {
      slot.mapData = new DataView(mapResult.buffer);
    } else if (mapResult?.buffer) {
      console.warn(`[assets] map${facet}.bin truncated: ${mapResult.buffer.byteLength}/${expectedMapBytes}B`);
    }
    onProgress(0.5, `facet ${facet} terrain`);
    const expectedIdxBytes = (slot.staticsMeta?.totalBlocks | 0) * 8;
    if (idxAb && idxAb.byteLength >= expectedIdxBytes) slot.staidx = new Uint8Array(idxAb);
    else if (idxAb) console.warn(`[assets] staidx${facet}.bin truncated: ${idxAb.byteLength}/${expectedIdxBytes}B`);
    if (datResult?.status === 206) slot.staticsRangeReady = true;
    else if (datResult?.buffer) slot.staticsData = new DataView(datResult.buffer);
    onProgress(1.0, `facet ${facet} ready`);
    return slot;
  }

  /** Switch the active facet — loads bins on demand and re-points the
   *  legacy aliases so existing callers see the new map. Callers should
   *  invalidate downstream caches (chunk visuals, mobile sectors) when
   *  this resolves; tile-renderer listens on `bus.emit('facet:changed')`. */
  async setFacet(facet) {
    facet = facet | 0;
    if (facet < 0 || facet > 5) return false;
    if (this.currentFacet === facet
        && (this._mapData || this._facets[facet]?.mapRangeReady)) return true;
    const slot = await this._loadFacetBins(facet);
    if (!slot || (!slot.mapData && !slot.mapRangeReady)) return false;
    this.currentFacet = facet;
    this.activeFacet  = facet;        // alias used by landAt overlay key
    this.mapMeta     = slot.mapMeta;
    this.staticsMeta = slot.staticsMeta;
    this._mapData    = slot.mapData;
    this._staidx     = slot.staidx;
    this._staticsData = slot.staticsData;
    this._staticCache = slot.staticCache;
    // Pull any admin Map Editor overlay edits for this facet so the
    // chunk renderer paints the live tiles instead of the disk version.
    // Cheap (sparse JSON, typically <1 KB) — fire-and-forget; missing
    // admin server (UO_ADMIN_PORT off) is tolerated silently.
    this.fetchLandOverlay(facet).catch(() => {});
    return true;
  }

  /** Load a facet's terrain/static buffers without switching the live
   * game renderer to it. WorldMap uses this when the user previews a
   * different facet; calling setFacet() from a UI combobox previously
   * changed the actual world underneath the player and rendered one frame
   * from whichever facet happened to finish loading first. */
  async ensureFacetLoaded(facet) {
    facet = facet | 0;
    if (facet < 0 || facet > 5) return false;
    const slot = await this._loadFacetBins(facet);
    return !!slot && (!!slot.mapData || slot.mapRangeReady);
  }

  /** Resolve a {meta, mapData, staidx, staticsData, staticCache} slot for a
   *  given facet, falling back to the active facet. Used by methods that
   *  want explicit per-facet access without changing global state. */
  _facetSlot(facet) {
    if (facet == null || facet === this.currentFacet) {
      return this._facets[this.currentFacet] ?? null;
    }
    return this._facets[facet] ?? null;
  }

  /** Look up the LandTile at world coords. Returns { id, z } or null if
   *  map data isn't loaded yet (rare; init() awaits it).
   *
   *  Consults the live edit overlay BEFORE the on-disk mapData buffer
   *  so admin Map Editor saves take effect in-game without a relog.
   *  The overlay is populated by `applyOverlayEdits()` (called from
   *  the WS push or boot-time `fetchLandOverlay()`). */
  landAt(tx, ty, facet) {
    const slot = this._facetSlot(facet);
    if (!slot?.mapMeta || (!slot.mapData && !slot.mapBlockCache)) return null;
    if (this._landOverlay?.size) {
      const fkey = (facet ?? this.activeFacet ?? 0) | 0;
      const ov = this._landOverlay.get(packedFacetXY(fkey, tx, ty));
      if (ov) return { id: ov.tileId, z: ov.z };
    }
    const cx = Math.floor(tx / 8), cy = Math.floor(ty / 8);
    if (cx < 0 || cy < 0 || cx >= slot.mapMeta.blocksWide || cy >= slot.mapMeta.blocksTall) return null;
    const block = cx * slot.mapMeta.blocksTall + cy;
    const ix = (tx % 8), iy = (ty % 8);
    const dv = slot.mapData ?? slot.mapBlockCache.get(block);
    if (!dv) return null;
    const off = slot.mapData
      ? block * BLOCK_BYTES + 4 + (iy * 8 + ix) * 3
      : 4 + (iy * 8 + ix) * 3;
    const id = dv.getUint16(off, true);
    const z  = dv.getInt8(off + 2);
    return { id, z };
  }

  /** Resolve the chunk-block DataView (slice of the active facet's map.bin).
   *  Returns the RAW disk buffer — overlay edits apply only to per-tile
   *  `landAt` reads (cheaper than rewriting the buffer for every paint
   *  stroke). The renderer composes a chunk by calling `landAt` for each
   *  of the 8×8 tiles, so overlay edits land naturally during chunk
   *  re-mount. */
  async fetchBlock(cx, cy, facet) {
    const slot = this._facetSlot(facet);
    if (!slot?.mapMeta || (!slot.mapData && !slot.mapRangeReady)) return null;
    if (cx < 0 || cy < 0 || cx >= slot.mapMeta.blocksWide || cy >= slot.mapMeta.blocksTall) return null;
    const block = cx * slot.mapMeta.blocksTall + cy;
    const offset = block * BLOCK_BYTES;
    if (slot.mapData) {
      if (offset < 0 || offset + BLOCK_BYTES > slot.mapData.byteLength) return null;
      return new DataView(slot.mapData.buffer, slot.mapData.byteOffset + offset, BLOCK_BYTES);
    }
    const cached = slot.mapBlockCache.get(block);
    if (cached) {
      slot.mapBlockCache.delete(block);
      slot.mapBlockCache.set(block, cached);
      return cached;
    }
    const loading = slot.mapBlockLoads.get(block);
    if (loading) return loading;
    let resolveLoad;
    const promise = new Promise((resolve) => { resolveLoad = resolve; });
    slot.mapBlockLoads.set(block, promise);
    slot.mapBlockPending.set(block, resolveLoad);
    if (!slot.mapFlushQueued) {
      slot.mapFlushQueued = true;
      queueMicrotask(() => this._flushMapBlockRanges(slot, facet ?? this.currentFacet));
    }
    return promise;
  }

  async _flushMapBlockRanges(slot, facet) {
    slot.mapFlushQueued = false;
    const pending = slot.mapBlockPending;
    slot.mapBlockPending = new Map();
    const blocks = [...pending.keys()].sort((a, b) => a - b);
    const groups = [];
    for (const block of blocks) {
      const last = groups.at(-1);
      if (last && block === last.at(-1) + 1 && last.length < RANGE_BLOCK_GROUP_MAX) last.push(block);
      else groups.push([block]);
    }
    await Promise.all(groups.map(async (group) => {
      const first = group[0];
      try {
        const result = await fetchBinaryRange(
          `${BASE}/map${facet | 0}.bin`, first * BLOCK_BYTES, group.length * BLOCK_BYTES,
        );
        if (result.status === 200) {
          const expected = (slot.mapMeta.totalBlocks | 0) * BLOCK_BYTES;
          if (result.buffer.byteLength >= expected) slot.mapData = new DataView(result.buffer);
        } else if (result.buffer.byteLength === group.length * BLOCK_BYTES) {
          for (let i = 0; i < group.length; i++) {
            const block = group[i];
            const dv = new DataView(result.buffer, i * BLOCK_BYTES, BLOCK_BYTES);
            slot.mapBlockCache.set(block, dv);
          }
          this._trimOldest(slot.mapBlockCache, MAP_BLOCK_CACHE_MAX);
        }
      } catch (e) {
        console.warn(`[assets] map${facet | 0}.bin range failed`, e?.message ?? e);
      }
      for (const block of group) {
        const dv = slot.mapData
          ? new DataView(slot.mapData.buffer, slot.mapData.byteOffset + block * BLOCK_BYTES, BLOCK_BYTES)
          : (slot.mapBlockCache.get(block) ?? null);
        pending.get(block)?.(dv);
        slot.mapBlockLoads.delete(block);
      }
    }));
    if (slot.mapBlockPending.size && !slot.mapFlushQueued) {
      slot.mapFlushQueued = true;
      queueMicrotask(() => this._flushMapBlockRanges(slot, facet));
    }
  }

  _trimOldest(cache, max) {
    if (cache.size <= max) return;
    const remove = cache.size - Math.floor(max * 0.875);
    const it = cache.keys();
    for (let i = 0; i < remove; i++) cache.delete(it.next().value);
  }

  isMapRegionLoaded(cx0, cy0, cx1, cy1, facet) {
    const slot = this._facetSlot(facet);
    if (!slot?.mapMeta) return false;
    if (slot.mapData) return true;
    for (let cx = Math.max(0, cx0 | 0); cx <= Math.min(slot.mapMeta.blocksWide - 1, cx1 | 0); cx++) {
      for (let cy = Math.max(0, cy0 | 0); cy <= Math.min(slot.mapMeta.blocksTall - 1, cy1 | 0); cy++) {
        if (!slot.mapBlockCache.has(cx * slot.mapMeta.blocksTall + cy)) return false;
      }
    }
    return true;
  }

  async fetchBlockRegion(cx0, cy0, cx1, cy1, facet) {
    const jobs = [];
    for (let cx = cx0 | 0; cx <= (cx1 | 0); cx++) {
      for (let cy = cy0 | 0; cy <= (cy1 | 0); cy++) jobs.push(this.fetchBlock(cx, cy, facet));
    }
    await Promise.all(jobs);
  }

  /** Apply / merge overlay edits. Each edit is `{facet, x, y, tileId, z}`.
   *  Affected chunks are emitted via `bus.emit('chunk:invalidate', {cx, cy, facet})`
   *  so the tile renderer can tear them down + re-mount with new tiles. */
  applyOverlayEdits(edits) {
    if (!Array.isArray(edits) || edits.length === 0) return 0;
    if (!this._landOverlay) this._landOverlay = new Map();
    const dirtyChunks = new Set();
    for (const e of edits) {
      if (!Number.isFinite(e?.x) || !Number.isFinite(e?.y)) continue;
      const f = (e.facet ?? 0) | 0;
      const k = packedFacetXY(f, e.x | 0, e.y | 0);
      this._landOverlay.set(k, { tileId: e.tileId | 0, z: e.z | 0 });
      const tx = e.x | 0, ty = e.y | 0;
      const cx = Math.floor(tx / 8), cy = Math.floor(ty / 8);
      dirtyChunks.add(packedFacetXY(f, cx, cy));
      // A land Z is also a corner of the west, north and north-west tiles.
      // When an edit lands on a chunk boundary those neighbours must rebuild
      // their stretched meshes too, otherwise a permanent crack remains at
      // the 8×8 seam until the player leaves the area.
      const onWestEdge = (tx & 7) === 0;
      const onNorthEdge = (ty & 7) === 0;
      if (onWestEdge && cx > 0) dirtyChunks.add(packedFacetXY(f, cx - 1, cy));
      if (onNorthEdge && cy > 0) dirtyChunks.add(packedFacetXY(f, cx, cy - 1));
      if (onWestEdge && onNorthEdge && cx > 0 && cy > 0) {
        dirtyChunks.add(packedFacetXY(f, cx - 1, cy - 1));
      }
    }
    // Client audit #4 H2 — was lazy `import('../core/event-bus.js')`
    // with a Promise.then that arrived AFTER the first burst of map
    // edits. That first call silently dropped the chunk:invalidate
    // events. Static import on top guarantees the bus is ready.
    if (bus?.emit) {
      for (const k of dirtyChunks) {
        const { facet, x: cx, y: cy } = unpackFacetXY(k);
        bus.emit('chunk:invalidate', { facet, cx, cy });
      }
    }
    return dirtyChunks.size;
  }

  /** Boot-time fetch of every overlay edit for a facet. Called after
   *  asset init so the player sees admin map paints immediately on
   *  login (without this they'd see disk tiles until manual [resync). */
  async fetchLandOverlay(facet) {
    try {
      // Rehearsals receive live map edits on their own game socket. Never
      // contact the primary shard's admin listener with the player's cookies.
      if (new URLSearchParams(location.search).has('gmLand')) return 0;
      const r = await fetch(`http://${location.hostname}:2596/api/map/overlay?facet=${facet | 0}`, {
        credentials: 'include',
      });
      if (!r.ok) return 0;
      const j = await r.json();
      return this.applyOverlayEdits(j.edits ?? []);
    } catch {
      return 0;     // admin server not reachable; ignore
    }
  }

  // ---------------------------------------------------------------------
  // Statics per block

  staticsAt(cx, cy, facet) {
    const slot = this._facetSlot(facet);
    if (!slot?.staticsMeta || !slot.staidx) return null;
    if (cx < 0 || cy < 0 || cx >= slot.staticsMeta.blocksWide || cy >= slot.staticsMeta.blocksTall) return null;
    const block = cx * slot.staticsMeta.blocksTall + cy;
    return slot.staticCache.get(block) ?? null;
  }

  async fetchStatics(cx, cy, facet) {
    const slot = this._facetSlot(facet);
    if (!slot?.staticsMeta || !slot.staidx || (!slot.staticsData && !slot.staticsRangeReady)) return null;
    if (cx < 0 || cy < 0 || cx >= slot.staticsMeta.blocksWide || cy >= slot.staticsMeta.blocksTall) return null;
    const block = cx * slot.staticsMeta.blocksTall + cy;
    let cached = slot.staticCache.get(block);
    if (cached !== undefined) return cached;

    const idxOffset = block * 8;
    if (idxOffset < 0 || idxOffset + 8 > slot.staidx.byteLength) return [];
    const offset = ((slot.staidx[idxOffset + 0]      )
                 | (slot.staidx[idxOffset + 1] << 8 )
                 | (slot.staidx[idxOffset + 2] << 16)
                 | (slot.staidx[idxOffset + 3] << 24)) >>> 0;
    const size   = ((slot.staidx[idxOffset + 4]      )
                 | (slot.staidx[idxOffset + 5] << 8 )
                 | (slot.staidx[idxOffset + 6] << 16)
                 | (slot.staidx[idxOffset + 7] << 24)) >>> 0;
    if (offset === 0xFFFFFFFF || size <= 0) {
      slot.staticCache.set(block, []);
      return [];
    }
    if (!slot.staticsData) {
      const loading = slot.staticLoads.get(block);
      if (loading) return loading;
      let resolveLoad;
      const promise = new Promise((resolve) => { resolveLoad = resolve; });
      slot.staticLoads.set(block, promise);
      slot.staticPending.set(block, { block, offset, size, resolve: resolveLoad });
      if (!slot.staticFlushQueued) {
        slot.staticFlushQueued = true;
        queueMicrotask(() => this._flushStaticRanges(slot, facet ?? this.currentFacet));
      }
      return promise;
    }
    return this._parseStaticBlock(slot, block, slot.staticsData, offset, size);
  }

  _parseStaticBlock(slot, block, dv, offset, size) {
    if (offset < 0 || size < 0 || offset + size > dv.byteLength) {
      console.warn(`[assets] corrupt statics block ${block}: ${offset}+${size} > ${dv.byteLength}`);
      slot.staticCache.set(block, []);
      return [];
    }
    const items = [];
    for (let i = 0; i + 7 <= size; i += 7) {
      const x = dv.getUint8(offset + i + 2);
      const y = dv.getUint8(offset + i + 3);
      if (x >= 8 || y >= 8) continue;
      items.push({
        id:  dv.getUint16(offset + i + 0, true),
        x,
        y,
        z:   dv.getInt8(offset + i + 4),
        hue: dv.getUint16(offset + i + 5, true),
      });
    }
    slot.staticCache.set(block, items);
    this._trimOldest(slot.staticCache, STATIC_BLOCK_CACHE_MAX);
    return items;
  }

  async _flushStaticRanges(slot, facet) {
    slot.staticFlushQueued = false;
    const pending = slot.staticPending;
    slot.staticPending = new Map();
    const rows = [...pending.values()].sort((a, b) => a.offset - b.offset);
    const groups = [];
    for (const row of rows) {
      const last = groups.at(-1);
      const end = row.offset + row.size;
      if (last && row.offset <= last.end + STATIC_RANGE_MERGE_GAP_BYTES
          && end - last.start <= STATIC_RANGE_GROUP_MAX_BYTES) {
        last.rows.push(row);
        last.end = Math.max(last.end, end);
      } else groups.push({ start: row.offset, end, rows: [row] });
    }
    await Promise.all(groups.map(async (group) => {
      let dv = null;
      let base = group.start;
      try {
        const result = await fetchBinaryRange(
          `${BASE}/statics${facet | 0}.bin`, group.start, group.end - group.start,
        );
        if (result.status === 200) {
          slot.staticsData = new DataView(result.buffer);
          dv = slot.staticsData;
          base = 0;
        } else {
          dv = new DataView(result.buffer);
        }
      } catch (e) {
        console.warn(`[assets] statics${facet | 0}.bin range failed`, e?.message ?? e);
      }
      for (const row of group.rows) {
        const items = dv
          ? this._parseStaticBlock(slot, row.block, dv, row.offset - base, row.size)
          : [];
        if (!dv) slot.staticCache.set(row.block, items);
        row.resolve(items);
        slot.staticLoads.delete(row.block);
      }
    }));
    if (slot.staticPending.size && !slot.staticFlushQueued) {
      slot.staticFlushQueued = true;
      queueMicrotask(() => this._flushStaticRanges(slot, facet));
    }
  }
}
