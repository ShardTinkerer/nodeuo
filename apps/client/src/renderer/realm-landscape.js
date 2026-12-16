import { Sprite, Texture } from 'pixi.js';
import { assets } from '../assets/asset-manager.js';
import { Frost, windbreaks, localCover, snowDepth, driftMask, driftWeight } from './seasonal-ground.js';
import { cycleAt } from '../world/realm-cycle.js';
import { world } from '../world/world.js';
import { landEntry } from '../shared/tiledata.js';
import { FLAG_WET } from '../shared/tiledata-flags.js';
import { spriteLeaseValid, acquireLandMesh, releaseLandMesh } from './sprite-pool.js';

const steps = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
const kindColors = [0, 0x5c6924, 0xa96a31, 0x716966, 0xccac74];
const noise = (x, y) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0;
export function landMaterial(id, meta) {
  const n = meta?.name ?? '';
  if (
    id < 3 ||
    meta?.flags & FLAG_WET ||
    /water|swamp|marsh|void|lava|acid|mountain|snow|cliff|rock|cave/i.test(n)
  )
    return 0;
  if ((id >= 3 && id <= 6) || /grass|meadow|forest|leaves|moss/i.test(n)) return 1;
  if (/sand|desert|dune/i.test(n)) return 4;
  if (/stone|pav|road|cobble|flagstone|brick|street/i.test(n)) return 3;
  return /soil|dirt|path|earth|trail|mud|gravel|furrow/i.test(n) ? 2 : 0;
}
export function edgeWeight(dir, x, y, jitter) {
  if (Math.abs(x) + Math.abs(y) > 22) return 0;
  const d = 22 - [x + y, y - x, -x - y, x - y][dir];
  const t = Math.max(0, 1 - d / (10 + 12 * jitter));
  // Both neighbours feather toward the join. Keep each below half or
  // the two surfaces swap colours along the centreline.
  return 0.416 * t * t * (3 - 2 * t);
}

// A small, reusable feather cut from a resident land texture. No source
// readback, no network fetches and no duplicate atlas pages on the GPU.
function cut(material, dir, frame, seed, mask) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 44;
  const g = canvas.getContext('2d');
  if (!g) return;
  const image = g.createImageData(44, 44);
  for (let y = 0; y < 44; y++)
    for (let x = 0; x < 44; x++) {
      const dx = x - 21.5,
        dy = y - 21.5;
      if (Math.abs(dx) + Math.abs(dy) > 22) continue;
      const i = 4 * (y * 44 + x);
      const grain = (noise(x + seed, y * 97) % 257) / 257;
      const patch = (noise((x >> 2) + seed, y >> 2) % 131) / 131;
      const a =
        dir < 0 ? 0.65 + 0.24 * grain + 0.11 * patch : edgeWeight(dir, dx, dy, 0.55 * patch + 0.45 * grain);
      const pigment = dir < 0 ? 0xffffff : kindColors[material];
      const grainFactor = dir < 0 ? 0.89 + 0.11 * grain : 0.73 + 0.49 * grain;
      image.data[i] = (pigment >> 16) * grainFactor;
      image.data[i + 1] = ((pigment >> 8) & 255) * grainFactor;
      image.data[i + 2] = (pigment & 255) * grainFactor;
      const shade = mask ? driftWeight(mask, 0.5 + (dx + dy) / 44, 0.5 + (dy - dx) / 44) : 1;
      image.data[i + 3] = 255 * a * shade;
    }
  g.putImageData(image, 0, 0);
  if (dir >= 0) {
    g.globalCompositeOperation = 'source-atop';
    g.globalAlpha = 0.54;
    const src = frame.texture?.source?.resource,
      rect = frame.texture?.frame;
    try {
      if (src && rect) g.drawImage(src, rect.x, rect.y, rect.width, rect.height, 0, 0, 44, 44);
    } catch {
      // Compressed textures can lack a canvas-readable source. Keep the mineral pigment.
    }
  } else if (dir === -3) {
    g.clearRect(0, 0, 44, 44);
    for (let i = 0; i < 17; i++) {
      const u = (noise(i + seed, 47) % 19) - 9,
        v = (noise(37, i + seed) % 20) - 10;
      g.fillStyle = ['#bd5823', '#e5a041', '#754025', '#ecba57'][i % 4];
      g.beginPath();
      g.ellipse(22 + u - v, 22 + u + v, 1.9, 0.94, i * 1.4, 0, Math.PI * 2);
      g.fill();
    }
  } else if (dir === -2) {
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = 'black';
    g.fillRect(0, 0, 44, 44);
    g.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 5; i++) {
      const x = 12 + (noise(i, seed) % 20),
        y = 13 + (noise(seed, i) % 17);
      g.fillStyle = '#405a2c';
      g.fillRect(x, y, 1, 3);
      g.fillStyle = i & 1 ? '#ffeaa4' : '#f3d9fa';
      g.fillRect(x - 1, y - 1, 2, 2);
    }
  }
  return Texture.from(canvas);
}

const key = (x, y) => (y << 16) | (x & 65535);
const multiply = (c, r, g, b) =>
  (Math.round((c >> 16) * r) << 16) | (Math.round(((c >> 8) & 255) * g) << 8) | Math.round((c & 255) * b);
export class Landscape {
  constructor(tiles, renderer) {
    this.tiles = tiles;
    this.layers = new Map();
    this.cache = new Map();
    this.pool = [];
    this.sample = 0;
    this.categories = new Map();
    this.frost = new Frost(renderer);
  }
  material(id) {
    let m = this.categories.get(id);
    if (m == null) {
      m = landMaterial(id, landEntry(assets.tiledata, id));
      this.categories.set(id, m);
    }
    return m;
  }
  stamp(batch, sp, material, dir, frame, alpha, tint = 0xffffff, mask = 0) {
    const variant = (sp._worldX + sp._worldY * 5) & 1;
    const id = mask ? 128 + mask : material * 16 + (dir + 2) * 2 + variant;
    if (!this.cache.has(id)) this.cache.set(id, cut(material, dir, frame, variant + 3, mask));
    const tex = this.cache.get(id);
    if (!tex || !sp.parent) return;
    if (sp._uoKind === 'land-mesh') {
      // Follow the existing tessellation, using independent buffers so a
      // pooled land mesh can be reused before its old overlay is retired.
      if (dir !== -1) return;
      const v = sp.geometry?.getBuffer?.('aPosition')?.data;
      if (!v) return;
      const side = Math.sqrt(v.length / 2);
      if (!Number.isInteger(side) || side < 2) return;
      const uv = new Float32Array(v.length);
      for (let j = 0; j < side * side; j++) {
        const u = (j % side) / (side - 1),
          w = Math.floor(j / side) / (side - 1);
        uv[j * 2] = 0.5 + 0.47 * (u - w);
        uv[j * 2 + 1] = 0.03 + 0.47 * (u + w);
      }
      const slope = acquireLandMesh(tex, v.slice(), uv, sp.geometry.indexBuffer.data.slice());
      slope.autoUpdate = false;
      slope.onRender = null;
      slope.alpha = alpha;
      slope.tint = tint;
      slope.position.copyFrom(sp.position);
      slope.zIndex = sp.zIndex + 0.37;
      slope.eventMode = 'none';
      sp.parent.addChild(slope);
      batch.sprites.push(slope);
      return;
    }
    const shade = this.pool.pop() ?? new Sprite();
    shade.texture = tex;
    shade.anchor.set(0.5);
    shade.position.copyFrom(sp.position);
    shade.scale.set(dir < 0 && assets.graphicsVersion === 'originals' ? 46 / 44 : 1);
    shade.zIndex = sp.zIndex + (dir < 0 ? 0.37 : 0.25);
    shade.eventMode = 'none';
    shade.tint = tint;
    shade.alpha = alpha;
    sp.parent.addChild(shade);
    batch.sprites.push(shade);
    if (dir >= 0) batch.edges++;
  }
  drop(chunk, batch) {
    for (const entry of batch.snow ?? []) entry.cap.destroy();
    for (const s of batch.sprites) {
      s.removeFromParent();
      if (s._uoLandMeshPool) {
        releaseLandMesh(s);
        continue;
      }
      s.texture = Texture.EMPTY;
      if (this.pool.length < 256) this.pool.push(s);
      else s.destroy();
    }
    for (const l of batch.tints) {
      const sp = l.sprite;
      if (!sp.destroyed && spriteLeaseValid(sp, l.lease)) {
        if (sp.tint === l.color) sp.tint = l.base;
        if (sp._uoBaseTintForRange === l.color) sp._uoBaseTintForRange = l.base;
      }
    }
    this.layers.delete(chunk);
  }
  build(chunk, c, phase) {
    const batch = { phase, sprites: [], tints: [], edges: 0 };
    this.layers.set(chunk, batch);
    const wind = c.winter > 0.02 || c.autumn > 0.1 ? windbreaks(this.tiles, chunk) : null;
    for (const sp of chunk._sprites ?? []) {
      if (c.winter > 0.03 && sp._uoKind === 'static') this.frost.add(batch, sp, c.winter);
      if (sp._uoKind === 'land-mesh') {
        if (!c.strength || sp._uoLandCornerDelta > 6) continue;
      } else if (sp._uoKind !== 'land' || sp._uoLandTextureMode !== 'flat-art') continue;
      const x = sp._worldX,
        y = sp._worldY,
        z = sp._worldZ,
        tile = assets.landAt(x, y);
      const m = tile && this.material(tile.id);
      if (!m) {
        if (
          c.winter > 0.3 &&
          tile &&
          tile.id >= 0xa8 &&
          tile.id <= 0xab &&
          !sp._uoLandCornerDelta &&
          sp._uoKind === 'land' &&
          steps.some(([u, v]) => this.material(assets.landAt(x + u, y + v)?.id ?? 0))
        )
          this.stamp(batch, sp, 0, -1, null, 0.34 * c.winter, 0xace2f4);
        continue;
      }
      const h = noise(x, y);
      if (sp._uoKind === 'land' && !sp._uoLandCornerDelta)
        for (let d = 0; d < 4; d++) {
          const [u, v] = steps[d],
            nx = x + u,
            ny = y + v;
          const other = assets.landAt(nx, ny);
          if (!other || other.z !== z || tile.id === other.id) continue;
          const next = this.material(other.id);
          if (!next || m === next) continue;
          const source = this.tiles.visuals.get(key(nx >> 3, ny >> 3));
          if (!source?.ready) {
            batch.missing = true;
            continue;
          }
          const frame = source._sprites?.find(
            (s) => s._uoKind === 'land' && s._worldX === nx && s._worldY === ny,
          );
          if (!frame || frame._uoLandCornerDelta || frame._uoLandTextureMode !== 'flat-art') continue;
          this.stamp(batch, sp, next, d, frame, assets.graphicsVersion === 'originals' ? 1 : 0.53);
        }
      if (!c.strength) continue;
      const grass = m === 1;
      const shelter = localCover(wind, x, y);
      if (c.autumn > 0.1 && shelter > 0.1) this.stamp(batch, sp, 0, -3, null, c.autumn * 0.91);
      if (grass && c.spring > 0.08 && h % 7 === 0) this.stamp(batch, sp, 0, -2, null, c.spring);
      if (grass && c.summer + c.autumn > 0.02)
        this.stamp(
          batch,
          sp,
          0,
          -1,
          null,
          (0.16 * c.summer + 0.35 * c.autumn) * (0.64 + (h % 31) * 0.012),
          c.autumn > c.summer ? 0xc47724 : 0xd9b64d,
        );
      if (c.winter > 0.02 && m !== 4)
        this.stamp(
          batch,
          sp,
          0,
          -1,
          null,
          c.winter * (grass ? 0.82 : m === 2 ? 0.61 : 0.24) * snowDepth(x, y, 0),
          0xd7eaf2,
          driftMask(wind, x, y),
        );
    }
    this.frost.sync(batch);
    if (!c.strength) return;
    for (const leaf of chunk._foliage ?? []) {
      const sp = leaf.sprite;
      if (!sp?.visible || sp.destroyed || sp._uoBaseTintForRange != null) continue;
      const a = c.autumn * (0.55 + (noise(leaf.x, leaf.y) % 16) * 0.03);
      const color = multiply(
        sp.tint,
        1 - 0.16 * c.spring - 0.18 * c.winter,
        1 - 0.54 * a - 0.08 * c.summer - 0.08 * c.winter,
        1 - 0.65 * a - 0.22 * c.summer - 0.2 * c.spring,
      );
      if (color !== sp.tint) {
        batch.tints.push({ sprite: sp, lease: sp._uoPoolGeneration, base: sp.tint, color });
        sp.tint = color;
      }
    }
  }
  tick(p, tier, now) {
    const c = cycleAt(world),
      phase = c.strength ? Math.round(c.phase * 16) : -1;
    if (this.map !== world.mapId || this.pack !== assets.graphicsVersion) {
      this.clear();
      this.map = world.mapId;
      this.pack = assets.graphicsVersion;
    }
    if (c.winter > 0.02) for (const batch of this.layers.values()) if (batch.snow) this.frost.sync(batch);
    if (this.sample > now && this.phase === phase && Math.abs(p.x - this.x) < 3 && Math.abs(p.y - this.y) < 3)
      return;
    this.x = p.x;
    this.y = p.y;
    this.phase = phase;
    const r = tier.id === 'cinematic' || c.winter > 0.02 ? 28 : 19;
    const visible = (chunk) =>
      chunk._active &&
      chunk.ready &&
      Math.abs(chunk.cx * 8 + 4 - p.x) < r + 4 &&
      Math.abs(chunk.cy * 8 + 4 - p.y) < r + 4;
    for (const [chunk, b] of this.layers)
      if (!visible(chunk) || (b.missing && now >= b.retry)) this.drop(chunk, b);
    let work = 0;
    const queue = [];
    for (const chunk of this.tiles.visuals.values()) {
      if (!visible(chunk) || chunk._landReveal || this.layers.get(chunk)?.phase === phase) continue;
      queue.push(chunk);
    }
    const distance = (t) => Math.max(Math.abs(t.cx * 8 + 4 - p.x), Math.abs(t.cy * 8 + 4 - p.y));
    queue.sort((a, b) => distance(a) - distance(b));
    for (const chunk of queue) {
      if (this.layers.has(chunk)) this.drop(chunk, this.layers.get(chunk));
      this.build(chunk, c, phase);
      this.layers.get(chunk).retry = now + 1800;
      if (++work >= (tier.surfaces ? 5 : 3)) break;
    }
    this.sample = now + (work === queue.length ? 320 : 45);
  }
  clear() {
    for (const [chunk, batch] of this.layers) this.drop(chunk, batch);
    for (const t of this.cache.values()) t?.destroy(true);
    this.cache.clear();
    this.frost.clear();
    this.categories.clear();
    this.sample = 0;
  }
  destroy() {
    this.clear();
    for (const s of this.pool) s.destroy();
    this.pool.length = 0;
  }
}
