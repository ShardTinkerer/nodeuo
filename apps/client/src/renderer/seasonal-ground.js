import { Sprite, Texture, Container, ColorMatrixFilter, Rectangle } from 'pixi.js';
import { assets } from '../assets/asset-manager.js';
import { staticEntry } from '../shared/tiledata.js';
import { spriteLeaseValid } from './sprite-pool.js';

const key = (x, y) => (y << 16) | (x & 65535);
const cache = new Map();
export function coverFor(id, data) {
  const n = staticEntry(data, id)?.name ?? '';
  if (/\b(?:tree|trunk|pine|oak|willow|yew|cedar|cypress|walnut|palm)s?\b/i.test(n)) return 2;
  return /plant|grass|flower|fern|bush|shrub|leaves|foliage|mushroom|weed|sapling|hedge|thistle|bulrush|cattail/i.test(
    n,
  )
    ? 1
    : 0;
}
function type(sp) {
  const id = sp?._uoStaticArt;
  if (!Number.isInteger(id)) return 0;
  if (!cache.has(id)) cache.set(id, coverFor(id, assets.tiledata));
  return cache.get(id);
}
// Sample the one-tile border as well so that a trunk at x=7 shades both chunks.
export function windbreaks(tiles, chunk) {
  const cells = new Set(),
    walls = new Set(),
    cx = chunk.cx,
    cy = chunk.cy;
  for (let j = cy - 1; j <= cy + 1; j++)
    for (let i = cx - 1; i <= cx + 1; i++) {
      const c = tiles.visuals.get(key(i, j));
      if (!c?.ready) continue;
      for (const t of c._tallStatics ?? []) {
        if (t.z < -3 || t.isRoof) continue;
        if (t.isWall) walls.add(key(t.x, t.y));
        else if (t.isFoliage || type(t.sprite) === 2) cells.add(key(t.x, t.y));
      }
      for (const t of c._foliage ?? []) if (t.sprite?.height >= 48) cells.add(key(t.x, t.y));
    }
  return { cells, walls };
}
export function localCover(a, x, y) {
  if (!a) return 0;
  if (a.cells.has(key(x, y))) return 1;
  let shade = 0;
  for (let j = -1; j < 2; j++)
    for (let i = -1; i < 2; i++) {
      if (!i && !j) continue;
      const n = key(x + i, y + j);
      if (a.cells.has(n)) shade = Math.max(shade, i && j ? 0.25 : 0.52);
      if (a.walls.has(n)) shade = Math.max(shade, i && j ? 0.14 : 0.43);
    }
  return shade;
}
// Make each shared vertex a single sample. Adjacent diamonds then agree
// on the entire edge, even when the sprites belong to different chunks.
export function snowDepth(x, y, shelter) {
  const drift = Math.sin(x * 0.48 + y * 0.12) * Math.sin(y * 0.57 - x * 0.08);
  return Math.max(0.18, Math.min(1, 0.94 + 0.08 * drift - 0.76 * shelter));
}
function corner(a, x, y) {
  const cover = localCover(a, x, y);
  return cover >= 0.75 ? 2 : cover >= 0.38 ? 1 : 0;
}
export function driftMask(a, x, y) {
  return corner(a, x, y) + 3 * corner(a, x + 1, y) + 9 * corner(a, x, y + 1) + 27 * corner(a, x + 1, y + 1);
}
export function driftWeight(mask, u, v) {
  const north = mask % 3,
    east = Math.floor(mask / 3) % 3,
    west = Math.floor(mask / 9) % 3,
    south = Math.floor(mask / 27) % 3;
  const f = u * u * (3 - 2 * u),
    g = v * v * (3 - 2 * v);
  return 1 - 0.32 * ((north * (1 - f) + east * f) * (1 - g) + (west * (1 - f) + south * f) * g);
}
// BC7 atlas pages only exist on the GPU. Build a reusable alpha rim
// there instead of reading pixels back into JavaScript on every new page.
function compressedRim(tex, renderer) {
  if (!renderer?.generateTexture) return null;
  const layer = new Container();
  const face = layer.addChild(new Sprite(tex));
  const snow = new ColorMatrixFilter();
  snow.matrix = [0.18, 0, 0, 0, 0.79, 0, 0.19, 0, 0, 0.84, 0, 0, 0.2, 0, 0.88, 0, 0, 0, 1, 0];
  face.filters = [snow];
  const below = layer.addChild(new Sprite(tex));
  below.y = tex.height < 45 ? 2 : 4;
  below.alpha = tex.height < 38 ? 0.52 : 0.94;
  below.blendMode = 'erase';
  try {
    return renderer.generateTexture({
      target: layer,
      frame: new Rectangle(0, 0, tex.width, tex.height),
      resolution: 1,
    });
  } catch {
    // During GPU context loss let the original foliage render without a cap.
    return null;
  } finally {
    face.filters = null;
    layer.destroy({ children: true });
    snow.destroy();
  }
}
function crust(tex, renderer) {
  const src = tex?.source?.resource,
    rect = tex?.frame;
  if (
    !src ||
    !rect ||
    tex.rotate ||
    tex.trim ||
    rect.width * rect.height > 160000 ||
    rect.width < 3 ||
    rect.height < 3
  )
    return null;
  if (Array.isArray(src) || ArrayBuffer.isView(src)) return compressedRim(tex, renderer);
  const c = document.createElement('canvas'),
    s = tex.source.resolution || 1;
  c.width = rect.width;
  c.height = rect.height;
  const g = c.getContext('2d');
  if (!g) return null;
  const draw = (y) =>
    g.drawImage(src, rect.x * s, rect.y * s, rect.width * s, rect.height * s, 0, y, c.width, c.height);
  try {
    draw(0);
    // A second silhouette shifted down removes protected surfaces without
    // extracting pixels or generating a texture for each tree instance.
    g.globalCompositeOperation = 'destination-out';
    g.globalAlpha = c.height < 38 ? 0.45 : 0.89;
    draw(c.height < 45 ? 2 : 4);
    g.globalCompositeOperation = 'source-in';
    g.globalAlpha = 1;
    const ice = g.createLinearGradient(0, 0, 0, c.height);
    ice.addColorStop(0, '#ffffff');
    ice.addColorStop(0.71, '#cedfe8');
    ice.addColorStop(1, '#9bafbf55');
    g.fillStyle = ice;
    g.fillRect(0, 0, c.width, c.height);
    return Texture.from(c, true);
  } catch {
    return null;
  }
}
export class Frost {
  constructor(renderer) {
    this.renderer = renderer;
    this.textures = new Map();
    this.pixels = 0;
  }
  add(batch, sp, amount) {
    if (sp._uoKind !== 'static' || !sp.parent || !type(sp) || !sp.texture || batch.snow?.length >= 52) return;
    const id = sp._uoStaticArt;
    if (!this.textures.has(id)) {
      if (this.textures.size >= 160 || this.pixels + sp.texture.width * sp.texture.height > 1350000) return;
      const mask = crust(sp.texture, this.renderer);
      this.textures.set(id, mask);
      if (mask) this.pixels += mask.width * mask.height;
    }
    const mask = this.textures.get(id);
    if (!mask) return;
    const cap = new Sprite(mask);
    cap.anchor.copyFrom(sp.anchor);
    cap.position.copyFrom(sp.position);
    cap.scale.copyFrom(sp.scale);
    cap.zIndex = sp.zIndex + 0.06;
    cap.eventMode = 'none';
    sp.parent.addChild(cap);
    const small = sp.height < 44;
    (batch.snow ??= []).push({
      cap,
      sp,
      lease: sp._uoPoolGeneration,
      amount: amount * (small ? 0.94 : 0.77),
    });
  }
  sync(batch) {
    for (const { sp, cap, lease, amount } of batch.snow ?? []) {
      cap.visible = !sp.destroyed && sp.visible && !!sp.parent && spriteLeaseValid(sp, lease);
      if (!cap.visible) continue;
      cap.alpha = sp.alpha * amount;
      cap.skew.x = sp.skew.x;
      cap.rotation = sp.rotation;
    }
  }
  clear() {
    for (const tex of this.textures.values()) tex?.destroy(true);
    this.textures.clear();
    this.pixels = 0;
    cache.clear();
  }
}
