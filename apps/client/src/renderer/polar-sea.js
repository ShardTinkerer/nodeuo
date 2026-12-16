import { Graphics, Rectangle, Sprite, Texture } from 'pixi.js';
import { assets } from '../assets/asset-manager.js';
import { staticEntry } from '../shared/tiledata.js';
import { FLAG_WET } from '../shared/tiledata-flags.js';
import { depthKey, LAYER_LAND, LAYER_STATIC, worldToScreenX, worldToScreenY } from './iso.js';
import { lightPoints } from './light-points.js';
import { coveredWater } from './quay-light.js';

const colors = [0x52ecdf, 0xb697ff, 0xffbc53];
const levels = [0.2, 0.46, 0.72, 1];
const hash = (x, y) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0;
const TAU = Math.PI * 2;
const RADIUS = 17,
  SIDE = RADIUS * 2 + 1;
const HALF = 11,
  STRIDE = HALF * 2 + 2;
export function shine(a, b, t) {
  return 0.84 + 0.16 * Math.sin((a - b) * 0.19 + (a + b) * 0.26 + t * 0.92);
}
export function crystalSprite(w, tiles, p, field) {
  const o = w.items.get(p.serial);
  if (
    !o ||
    o.itemId !== 0x2fe6 ||
    o.hidden ||
    o.parent ||
    (o.map ?? w.mapId) !== w.mapId ||
    o.x !== p.x ||
    o.y !== p.y ||
    o.z !== p.z ||
    field?.covered(p.x, p.y, p.z)
  )
    return;
  const sp = tiles?.items?.get(p.serial)?.sprite;
  return sp?.visible && sp.parent && !sp.destroyed && sp.alpha > 0 ? sp : null;
}
// All wet diamonds share a single atlas. Evaluate the ribbon in projected
// world space so the ripples line up across neighbouring tiles. Leave a
// transparent gutter between frames for linear filtering at low zoom.
function reflectionAtlas() {
  const c = document.createElement('canvas');
  c.width = c.height = SIDE * STRIDE;
  const g = c.getContext('2d');
  const im = g.createImageData(c.width, c.height);
  paintReflections(im);
  g.putImageData(im, 0, 0);
  return Texture.from(c);
}
export function paintReflections(im) {
  const palette = Array.from({ length: 256 }, (_, i) => {
    const t = (i * TAU) / 256;
    const band = 0.5 + 0.5 * Math.cos(t + Math.sin(2 * t) * 0.46);
    const v = (1 - band) ** 2;
    return [
      18 + 156 * v,
      62 + 192 * band,
      175 + 77 * v,
      23 + 177 * band * band + 95 * v + Math.cos(6 * t) * 12,
    ];
  });
  for (let i = 0; i < SIDE; i++)
    for (let j = 0; j < SIDE; j++) {
      if ((i - RADIUS) ** 2 + (j - RADIUS) ** 2 > RADIUS ** 2) continue;
      for (let y = 1; y < STRIDE - 1; y++) {
        const py = (i + j) * HALF + y;
        const bend = 22 * Math.sin(py * 0.029) + 8 * Math.cos(py * 0.066) + (hash(7, py) % 16);
        for (let x = 1; x < STRIDE - 1; x++) {
          const radius = Math.abs(x - HALF - 0.5) + Math.abs(y - HALF - 0.5);
          if (radius > HALF) continue;
          const px = (i - j) * HALF + x;
          const k = ((j * STRIDE + y) * im.width + i * STRIDE + x) * 4;
          const glitter = hash(px >> 3, py) % 61;
          const color = palette[Math.floor((px + bend) * 2.1) & 255];
          im.data[k] = color[0];
          im.data[k + 1] = color[1];
          im.data[k + 2] = color[2];
          // The edge pixels are shared by exactly two diamonds.
          im.data[k + 3] =
            (radius === HALF ? 0.5 : 1) * (color[3] * (0.34 + glitter * 0.014) + (glitter < 4 ? 85 : 0));
        }
      }
    }
}
export function surfaceAt(tiles, data, x, y, field) {
  const chunk = tiles.visuals.get(((y >> 3) << 16) | (x >> 3));
  if (!chunk?._active || !chunk.ready) return;
  const stack = chunk.floorTiles?.get((y & 7) * 8 + (x & 7));
  let z,
    layer = LAYER_STATIC,
    water = true;
  for (const t of stack ?? []) {
    const m = staticEntry(data.tiledata, t.id);
    if (m?.flags & FLAG_WET && /^water$/i.test(m.name) && (z == null || z < t.z)) z = t.z;
  }
  if (z == null) {
    const t = data.landAt(x, y);
    if (!t) return;
    water = t.id >= 0xa8 && t.id <= 0xab;
    if (!water && (t.id < 0x11a || t.id > 0x11d)) return;
    z = t.z;
    layer = LAYER_LAND;
  }
  if (coveredWater(tiles, x, y, z, data.tiledata) || field?.covered(x, y, z)) return;
  return { z, water, layer };
}

function drawCrown(g, sp, p, n, now, active, phase) {
  const x = worldToScreenX(p.x, p.y),
    y = worldToScreenY(p.x, p.y, p.z);
  const peak = y - Math.min(104, Math.max(46, (sp.texture?.height || 90) - 24));
  const color = colors[n];
  g.zIndex = sp.zIndex + 0.24;
  const f = active ? 1 : 0.32 + phase * 0.14;
  const h = peak - 17 + Math.sin(now * 1.7 + n) * 2;
  const a = 0.52 + 0.28 * f;
  for (const r of [12, 7, 3]) g.circle(x, h, r).fill({ color, alpha: f * 0.14 });
  g.poly([x, h - 9, x + 5, h, x, h + 9, x - 5, h], true).stroke({ color, alpha: a, width: 1.3 });
  g.poly([x, h - 5, x + 2, h, x, h + 5, x - 2, h], true).fill(0xfffce6);
  for (let i = 0; i < 8; i++) {
    const k = (i * 0.382 + now * 0.16) % 1;
    const dx = Math.cos(i * 2.7 + now * 0.65) * (9 + 11 * k);
    const py = peak + 42 - 69 * k;
    g.circle(x + dx, py, 1.3).fill({ color, alpha: f * Math.sin(k * Math.PI) });
  }
  for (let i = 0; i < 3; i++)
    g.ellipse(x, y - 2, 18 + i * 5, 9 + i * 2.5).stroke({
      color,
      width: i === 1 ? 1.5 : 1,
      alpha: a * (i === 1 ? 0.92 : 0.4),
    });
  for (let i = 0; i < 12; i++) {
    const angle = (i * TAU) / 12 + now * 0.11;
    g.circle(x + 23 * Math.cos(angle), y - 2 + 11.5 * Math.sin(angle), i % 3 ? 1 : 1.8).fill({
      color: 0xfffce1,
      alpha: a,
    });
  }
}

// Only instantiated during a negotiated circle. Keep the effects in normal
// world depth order and never request an extra chunk or a land texture.
export class PolarSea {
  constructor(tiles) {
    this.tiles = tiles;
    this.pool = [];
    this.frames = [];
    this.posts = [];
    this.next = 0;
  }
  sample(a, field, now) {
    this.next = now + 1200;
    let i = 0;
    this.water = 0;
    for (let dx = -RADIUS; dx <= RADIUS; dx++)
      for (let dy = -RADIUS; dy <= RADIUS; dy++) {
        const d = dx * dx + dy * dy;
        if (d > RADIUS * RADIUS) continue;
        const x = a.x + dx,
          y = a.y + dy;
        if (x < 0 || y < 0) continue;
        const m = surfaceAt(this.tiles, assets, x, y, field);
        if (!m || Math.abs(m.z - a.z) > 8) continue;
        const index = dx + RADIUS + (dy + RADIUS) * SIDE;
        this.atlas ??= reflectionAtlas();
        const texture = (this.frames[index] ??= new Texture({
          source: this.atlas.source,
          frame: new Rectangle((dx + RADIUS) * STRIDE, (dy + RADIUS) * STRIDE, STRIDE, STRIDE),
        }));
        const slot = (this.pool[i] ??= { sp: this.tiles.parent.addChild(new Sprite(texture)) });
        const sp = slot.sp;
        sp.eventMode = 'none';
        sp.blendMode = 'add';
        sp.texture = texture;
        sp.visible = true;
        sp.scale.set(2);
        sp.position.set(worldToScreenX(x, y) - STRIDE, worldToScreenY(x, y, m.z) - STRIDE);
        sp.zIndex = depthKey(x, y, m.z, m.layer) + 0.35;

        if (m.water) this.water++;
        slot.k = (m.water ? 1 : 0.19) * Math.min(1, (RADIUS * RADIUS - d) / 139);
        slot.x = dx;
        slot.y = dy;
        i++;
      }
    this.used = i;
    for (; i < this.pool.length; i++) this.pool[i].sp.visible = false;
  }
  tick(w, now, field, still, enhanced) {
    const a = w.aurora;
    const t = still ? 0 : now * 0.001;
    for (let n = 0; n < 3; n++) {
      const p = a.stones[n],
        sp = crystalSprite(w, this.tiles, p, field);
      let post = this.posts[n];
      if (post && (!sp || post.serial !== p.serial || sp !== post.sp)) {
        lightPoints.remove(post.id);
        post.g.destroy();
        post = this.posts[n] = null;
      }
      if (!sp) continue;
      if (!post) {
        const g = this.tiles.parent.addChild(new Graphics());
        g.eventMode = 'none';
        const id = lightPoints.add({
          x: p.x,
          y: p.y,
          z: p.z,
          radius: 3,
          color: colors[n],
          sprite: sp,
          screenOffsetY: -27,
        });
        post = this.posts[n] = { g, id, serial: p.serial, sp };
      }
      const active = a.note === n;
      const radius = active ? 5.25 : 2.4 + a.phase * 0.55;
      if (radius !== post.r) {
        lightPoints.update(post.id, { radius });
        post.r = radius;
      }
      if (
        !still ||
        post.time !== t ||
        post.phase !== a.phase ||
        post.active !== active ||
        post.depth !== sp.zIndex
      ) {
        drawCrown(post.g.clear(), sp, p, n, t, active, a.phase);
        post.time = t;
        post.active = active;
        post.phase = a.phase;
        post.depth = sp.zIndex;
      }
    }
    const power = enhanced
      ? levels[a.phase] * a.intensity * Math.min(1, Math.max(0, (w.lightLevel - 5) / 10))
      : 0;
    const refresh = power && (now >= this.next || this.origin !== a.stones[0].serial);
    if (refresh) {
      this.origin = a.stones[0].serial;
      this.sample(a, field, now);
    } else if ((!power || this.time === t) && this.power === power) return;
    this.time = t;
    this.power = power;
    for (let i = 0; i < this.used; i++) {
      const tile = this.pool[i];
      tile.sp.alpha = power * tile.k * shine(tile.x, tile.y, t);
    }
  }
  destroy() {
    for (const p of this.posts)
      if (p) {
        p.g.destroy();
        lightPoints.remove(p.id);
      }
    for (const tile of this.pool) tile.sp.destroy();
    for (const tex of this.frames) tex?.destroy();
    this.atlas?.destroy(true);
  }
}
