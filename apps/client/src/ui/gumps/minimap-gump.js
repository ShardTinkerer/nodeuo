// Local 64 × 64 tile radar. Scroll the canvas in two-pixel increments
// and paint only newly uncovered tiles as the player walks.
import { Texture } from 'pixi.js';
import { Gump } from '../gump.js';
import { BRASS, FACETS, IVORY, JADE, addHudFrame, fitHud, fitHudLabel, hudViewport, playerPin, watchHudLayout } from './hud-frame.js';
import { Label } from '../controls/label.js';
import { world } from '../../world/world.js';
import { assets } from '../../assets/asset-manager.js';
import { packCanvasColor, packedLandRadarColor } from '../../shared/radar-color.js';
import { acquireUiSprite, releaseUiSprite } from '../../renderer/sprite-pool.js';

const RADIUS_TILES = 32;     // 64×64 tiles around the player
const PX_PER_TILE  = 2;      // each tile = 2px square (so map is 128×128)
const TILE_COUNT    = RADIUS_TILES * 2;
const SIZE_PX      = RADIUS_TILES * 2 * PX_PER_TILE;

function paintDot2(pixels, x, y, packed) {
  if (x < 0 || y < 0 || x + 1 >= SIZE_PX || y + 1 >= SIZE_PX) return;
  const row = y * SIZE_PX + x;
  pixels[row] = packed;
  pixels[row + 1] = packed;
  pixels[row + SIZE_PX] = packed;
  pixels[row + SIZE_PX + 1] = packed;
}

export class MinimapGump extends Gump {
  constructor() {
    super();
    const w = SIZE_PX + 28, h = SIZE_PX + 59;
    const frame = addHudFrame(this, w, h, 'Minimap');
    frame.rect(12, 27, SIZE_PX + 4, SIZE_PX + 4)
      .fill(0x0b1417).stroke({ width: 1, color: BRASS });
    // Eight-tile divisions use the margin so no terrain is obscured.
    for (let i = 0; i <= SIZE_PX; i += 16) {
      const len = i % 32 ? 3 : 6;
      frame.moveTo(14 + i, 159).lineTo(14 + i, 159 + len)
        .moveTo(12, 29 + i).lineTo(12 - len, 29 + i)
        .moveTo(w - 12, 29 + i).lineTo(w - 12 + len, 29 + i)
        .stroke({ color: BRASS, width: 1, alpha: .8 });
    }
    const north = this.add(new Label('N', { font: 'Georgia', fontWeight: 700, fontSize: 11, hue: IVORY }));
    fitHudLabel(north, w - 24, 6, 12, 15);
    this.setPosition(hudViewport(this).width - w - 10, 64);
    fitHud(this);
    this._unwatch = watchHudLayout(this, () => fitHud(this));

    if (typeof OffscreenCanvas !== 'undefined') {
      this._canvas = new OffscreenCanvas(SIZE_PX, SIZE_PX);
    } else {
      this._canvas = document.createElement('canvas');
      this._canvas.width = SIZE_PX;
      this._canvas.height = SIZE_PX;
    }
    this._ctx = this._canvas.getContext('2d');
    this._img = this._ctx?.createImageData(SIZE_PX, SIZE_PX) ?? null;
    this._pixelsU32 = this._img ? new Uint32Array(this._img.data.buffer) : null;
    this._texture = Texture.from(this._canvas);
    this._sprite = acquireUiSprite(this._texture);
    this._sprite.position.set(14, 29);
    this.node.addChild(this._sprite);

    this._playerDot = playerPin();
    this._playerDot.position.set(14 + SIZE_PX / 2 + 1, 29 + SIZE_PX / 2 + 1);
    this.node.addChild(this._playerDot);

    this._lastRender = Infinity;
    this._terrainAge = Infinity;
    this._terrainMap = null;
    this._terrainCx = 0;
    this._terrainCy = 0;
    this._basePixels = null;
    this._terrainScratch = null;
    this._facetLbl = this.add(new Label('', { font: 'Georgia', fontSize: 12, hue: JADE }));
    this._coordLbl = this.add(new Label('', { fontSize: 11, hue: IVORY }));
  }

  get type() { return 'minimap'; }

  dispose() {
    this._unwatch();
    releaseUiSprite(this._sprite);
    this._texture.destroy(true);
    this._sprite = null;
    super.dispose?.();
  }

  /** Called from GameScene.update with `dt` so we can throttle redraws. */
  tick(dt) {
    if (!world.player) return;
    this._lastRender += dt;
    this._terrainAge += dt;
    if (this._lastRender < 0.25) return; // 4 Hz
    this._lastRender = 0;
    const facet = world.player.map ?? world.mapId ?? 0;
    if (this._facet !== facet) {
      this._facet = facet;
      this._facetLbl.setText(FACETS[facet] ?? `Facet ${facet}`);
      fitHudLabel(this._facetLbl, 11, 165, 59, 15, 'left');
    }
    const coord = `${world.player.x}, ${world.player.y}`;
    if (this._coordText !== coord) {
      this._coordText = coord;
      this._coordLbl.setText(coord);
      fitHudLabel(this._coordLbl, 71, 165, 74, 15, 'right');
    }
    this._render(this._terrainAge >= 2);
  }

  _render(forceTerrain = false) {
    if (!this._ctx || !world.player) return;
    const cx = world.player.x | 0, cy = world.player.y | 0;
    const map = world.player.map ?? world.mapId ?? 0;
    const mobileRev = world._mobileSpatialRevision ?? 0;
    const radarRev = assets.radarcol?.land?.length ?? 0;
    forceTerrain ||= radarRev !== this._lastFrameRadarRev;
    if (!forceTerrain
        && cx === this._lastFrameCx
        && cy === this._lastFrameCy
        && map === this._lastFrameMap
        && mobileRev === this._lastFrameMobileRev
        && radarRev === this._lastFrameRadarRev) return;
    this._lastFrameCx = cx;
    this._lastFrameCy = cy;
    this._lastFrameMap = map;
    this._lastFrameMobileRev = mobileRev;
    this._lastFrameRadarRev = radarRev;
    this._warmTerrain(cx, cy, map);
    const img = this._img ?? (this._img = this._ctx.createImageData(SIZE_PX, SIZE_PX));
    const pixels = this._pixelsU32 ?? (this._pixelsU32 = new Uint32Array(img.data.buffer));
    if (!this._basePixels || this._basePixels.length !== pixels.length) {
      this._basePixels = new Uint32Array(pixels.length);
    }
    if (forceTerrain || this._terrainMap !== map) {
      this._paintFullTerrain(this._basePixels, cx, cy, map);
      this._terrainMap = map;
      this._terrainCx = cx;
      this._terrainCy = cy;
      this._terrainAge = 0;
    } else {
      const dx = cx - this._terrainCx;
      const dy = cy - this._terrainCy;
      if (dx !== 0 || dy !== 0) {
        if (Math.abs(dx) < TILE_COUNT && Math.abs(dy) < TILE_COUNT) {
          this._scrollTerrain(this._basePixels, dx, dy, cx, cy, map);
        } else {
          this._paintFullTerrain(this._basePixels, cx, cy, map);
        }
        this._terrainCx = cx;
        this._terrainCy = cy;
        this._terrainAge = 0;
      }
    }
    pixels.set(this._basePixels);
    // Mobile dots — CUO `MiniMapGump.cs` iterates `World.Mobiles` and
    // paints a 2×2 notoriety-coloured rect per nearby mob (player gold,
    // party blue, criminal grey, murderer red…). Without this the
    // minimap was just a terrain-radar with no situational awareness.
    const paintMobile = (m) => {
      if ((m.map ?? map) !== map) return;
      const dx = (m.x | 0) - cx;
      const dy = (m.y | 0) - cy;
      if (dx < -RADIUS_TILES || dx >= RADIUS_TILES) return;
      if (dy < -RADIUS_TILES || dy >= RADIUS_TILES) return;
      const px = (dx + RADIUS_TILES) * PX_PER_TILE;
      const py = (dy + RADIUS_TILES) * PX_PER_TILE;
      let color = NOTO_COLOR[m.notoriety ?? 1] ?? 0xc0c0c0;
      if (m.serial === world.player.serial) color = 0xffffff;
      else if (m._party) color = 0x80c0ff;
      paintDot2(pixels, px, py, packCanvasColor(color));
    };
    if (typeof world.forEachMobileNear === 'function') {
      world.forEachMobileNear(cx, cy, map, RADIUS_TILES, true, paintMobile);
    } else {
      const nearby = world.mobilesNear
        ? world.mobilesNear(cx, cy, map, RADIUS_TILES, true)
        : world.mobiles.values();
      for (const m of nearby) paintMobile(m);
    }
    this._ctx.putImageData(img, 0, 0);
    this._texture.source.update();
  }

  // The world renderer only requests the chunks in its camera. On small
  // screens or at high zoom the radar sees further. Fetch just the missing
  // land blocks and let the next 4 Hz update replace any blank edges.
  _warmTerrain(cx, cy, map) {
    if (this._warming || !assets.isMapRegionLoaded) return;
    const x0 = (cx - RADIUS_TILES) >> 3, y0 = (cy - RADIUS_TILES) >> 3;
    const x1 = (cx + RADIUS_TILES - 1) >> 3, y1 = (cy + RADIUS_TILES - 1) >> 3;
    if (assets.isMapRegionLoaded(x0, y0, x1, y1, map)) return;
    this._warming = true;
    void assets.fetchBlockRegion(x0, y0, x1, y1, map).then(() => {
      if (this._sprite && assets.isMapRegionLoaded(x0, y0, x1, y1, map)) this._terrainAge = Infinity;
    }).catch(() => { /* Keep partial terrain while offline. */ })
      .finally(() => { this._warming = false; });
  }

  _paintFullTerrain(pixels, cx, cy, map) {
    for (let ly = 0; ly < TILE_COUNT; ly++) {
      for (let lx = 0; lx < TILE_COUNT; lx++) {
        this._paintTerrainTile(pixels, lx, ly, cx + lx - RADIUS_TILES, cy + ly - RADIUS_TILES, map);
      }
    }
  }

  _scrollTerrain(pixels, tileDx, tileDy, cx, cy, map) {
    const scratch = this._terrainScratch && this._terrainScratch.length === pixels.length
      ? this._terrainScratch
      : (this._terrainScratch = new Uint32Array(pixels.length));
    scratch.fill(0xff000000);
    const pxDx = tileDx * PX_PER_TILE;
    const pxDy = tileDy * PX_PER_TILE;
    const dstX0 = Math.max(0, -pxDx);
    const dstX1 = Math.min(SIZE_PX, SIZE_PX - pxDx);
    const copyW = dstX1 - dstX0;
    const srcX0 = dstX0 + pxDx;
    for (let y = 0; y < SIZE_PX; y++) {
      const sy = y + pxDy;
      if (sy < 0 || sy >= SIZE_PX) continue;
      if (copyW <= 0) continue;
      const dstRow = y * SIZE_PX;
      const srcRow = sy * SIZE_PX;
      scratch.set(
        pixels.subarray(srcRow + srcX0, srcRow + srcX0 + copyW),
        dstRow + dstX0,
      );
    }
    pixels.set(scratch);
    for (let ly = 0; ly < TILE_COUNT; ly++) {
      for (let lx = 0; lx < TILE_COUNT; lx++) {
        const oldLx = lx + tileDx;
        const oldLy = ly + tileDy;
        if (oldLx >= 0 && oldLx < TILE_COUNT && oldLy >= 0 && oldLy < TILE_COUNT) continue;
        this._paintTerrainTile(pixels, lx, ly, cx + lx - RADIUS_TILES, cy + ly - RADIUS_TILES, map);
      }
    }
  }

  _paintTerrainTile(pixels, lx, ly, tx, ty, map) {
    const land = assets.landAt(tx, ty, map);
    const packed = land ? packedLandRadarColor(land.id) : 0xff000000;
    const pxX = lx * PX_PER_TILE;
    const pxY = ly * PX_PER_TILE;
    paintDot2(pixels, pxX, pxY, packed);
  }
}

// Mirror health-bar-gump's notoriety palette so dots match the bar
// colours overhead — CUO `NotorietyFlag.cs::GetHue`.
const NOTO_COLOR = {
  1: 0x33ccff,   // innocent — cyan (post-2026-05-12 fix)
  2: 0x55ff55,   // ally — green
  3: 0xa0a0a0,   // grey
  4: 0xa0a0a0,   // criminal — grey
  5: 0xff8030,   // enemy — orange
  6: 0xff3030,   // murderer — red
  7: 0xffe060,   // invulnerable — yellow
};
