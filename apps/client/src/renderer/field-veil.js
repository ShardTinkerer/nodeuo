// A handful of soft, world-anchored sprites share two small opacity maps.
// Sort each wisp on its own water row. A high bridge deck must draw above
// its river even when the elevation gap excludes it from SurfacePass.
import { Sprite, Texture } from 'pixi.js';
import { world } from '../world/world.js';
import { profile } from '../managers/profile-manager.js';
import { assets } from '../assets/asset-manager.js';
import { staticEntry } from '../shared/tiledata.js';
import { FLAG_FOLIAGE } from '../shared/tiledata-flags.js';
import { spriteLeaseValid } from './sprite-pool.js';
import { depthKey, LAYER_STATIC, LAYER_LAND, worldToScreenX, worldToScreenY } from './iso.js';

const key = (x, y) => (y << 16) | (x & 65535);
const hash = (x, y) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0;

function airTexture(dapple) {
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 88;
  const g = c.getContext('2d');
  // Deterministic clusters, including a transparent guard on all four
  // edges so that repeating the same patch never produces visible seams.
  for (let i = 0; i < (dapple ? 26 : 44); i++) {
    const seed = hash(i + 1, 19);
    const x = 96 + Math.sin(i * 2.7) * (seed % 63);
    const y = 44 + Math.cos(i * 3.71) * (seed % 23);
    const r = dapple ? 3 + (seed % 9) : 13 + (seed % 8);
    const gradient = g.createRadialGradient(x, y, 0, x, y, r);
    gradient.addColorStop(0, dapple ? '#ffffffed' : '#ffffff65');
    gradient.addColorStop(0.55, dapple ? '#ffffffa1' : '#ffffff2e');
    gradient.addColorStop(1, '#ffffff00');
    g.fillStyle = gradient;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  return Texture.from(c, true);
}

export function mistLevel(z, pz, wet, dusk, floors) {
  if (z > pz + 5 || pz - z > 56) return 0;
  // Daylight mist is confined to a sheltered river channel. Fog builds
  // up around open water in the rain and after sunset.
  const gap = floors?.some((f) => f.z - z >= 8 && f.z - z <= 56) || pz - z >= 12;
  return Math.min(0.68, (gap ? 0.34 : 0) + (wet ? 0.25 : 0) + (dusk ? 0.15 : 0));
}

// Looking up a narrow moat from the bridge, the nearest tiles by walking
// distance are often entirely hidden by its opposite bank. Sort by projected
// distance and prefer a visible river surface before filling the budget.
export function mistDistance(t, p, land) {
  const u = t.x - p.x,
    v = t.y - p.y;
  const x = u - v,
    y = u + v + ((p.z - t.z) * 4) / 22;
  const d = (x * x + y * y * 1.6) * 0.5;
  const steps = Math.min(5, Math.ceil((p.z - t.z) / 11));
  for (let i = 1; i <= steps; i++) {
    const bank = land(t.x + i, t.y + i);
    if (bank && bank.z - t.z >= i * 11 - 3) return d + 240;
  }
  return d;
}

export class FieldVeil {
  constructor(tiles) {
    this.tiles = tiles;
    this.pool = [];
    this.river = [];
    this.canopies = [];
  }
  clear() {
    if (this.sample === null && !this.used) return;
    this.used = 0;
    for (const sp of this.pool) sp.visible = false;
    this.sample = null;
    this.river.length = 0;
    this.canopies.length = 0;
    this.clouds = this.beams = this.mists = 0;
  }
  destroy() {
    this.clear();
    for (const sp of this.pool) sp.destroy();
    this.pool.length = 0;
    this.air?.destroy(true);
    this.dapple?.destroy(true);
  }
  draw(t, layer, x, y, w, h, alpha, tint, sun = false) {
    const tex = sun ? (this.dapple ??= airTexture(true)) : (this.air ??= airTexture(false));
    const i = this.used++;
    let sp = this.pool[i];
    if (!sp) {
      sp = this.pool[i] = this.tiles.parent.addChild(new Sprite(tex));
      sp.anchor.set(0.5);
      sp.eventMode = 'none';
    } else sp.texture = tex;
    sp.visible = true;
    // Keep the entire soft edge behind the next diamond. Otherwise front
    // rows crop light into a visible staircase across flat lawns.
    sp.zIndex = depthKey(t.x, t.y + (sun ? 1 : 0), t.z, layer) + 0.69;
    sp.position.set(worldToScreenX(t.x, t.y) + x, worldToScreenY(t.x, t.y, t.z) + y);
    sp.scale.set(w / tex.width, h / tex.height);
    sp.tint = tint;
    sp.alpha = alpha;
    sp.blendMode = sun ? 'add' : 'normal';
  }
  scan(p, pass, samples) {
    this.sample = pass.nextScan;
    const r = pass.tier.radius;
    const at = new Set();
    const land = (x, y) => assets.landAt(x, y);
    this.river.length = 0;
    const add = (t, chunk) => {
      const { x, y, z } = t;
      if (Math.abs(x - p.x) > r || Math.abs(y - p.y) > r || at.has(key(x, y))) return;
      const seed = hash(x, y);
      if (seed % 3 !== 0) return;
      if (t.sprite && /acid|lava/i.test(staticEntry(assets.tiledata, t.id)?.name)) return;
      at.add(key(x, y));
      const floors = chunk?.floorTiles?.get((y & 7) * 8 + (x & 7));
      this.river.push({
        x,
        y,
        z,
        seed,
        floors,
        sprite: t.sprite,
        lease: t.sprite?._uoPoolGeneration,
        d: mistDistance(t, p, land),
      });
    };
    for (let cy = (p.y - r) >> 3; cy <= (p.y + r) >> 3; cy++)
      for (let cx = (p.x - r) >> 3; cx <= (p.x + r) >> 3; cx++) {
        const chunk = this.tiles.visuals.get(key(cx, cy));
        if (!chunk?._active) continue;
        for (const row of chunk._water ?? []) add(row, chunk);
      }
    for (const t of samples)
      if (t.kind === 'water') add(t, this.tiles.visuals.get(key(t.x >> 3, t.y >> 3)));
    this.river.sort((a, b) => a.d - b.d);
    this.canopies.length = 0;
    for (const row of this.tiles._dynamicTallsInBox?.(p.x - r, p.y - r, p.x + r, p.y + r) ?? []) {
      if (this.canopies.length >= 18) break;
      if (!row.sprite?.visible || row.sprite.height < 42 || Math.abs(row.z - p.z) > 7) continue;
      const meta = staticEntry(assets.tiledata, row.id);
      if (!(meta?.flags & FLAG_FOLIAGE) && !/tree|leaves|foliage|palm|cypress|oak|willow/i.test(meta?.name))
        continue;
      this.canopies.push({
        ...row,
        lease: row.sprite._uoPoolGeneration,
        phase: (hash(row.x, row.y) % 256) / 256,
      });
    }
  }
  tick(p, pass, samples, habitat, weather, now) {
    const density = Math.min(1, profile.get('graphics.weatherDensity') ?? 1);
    if (!density || profile.get('graphics.weatherFx') === false) return this.clear();
    if (this.sample !== pass.nextScan) this.scan(p, pass, samples);
    const rich = pass.tier.id === 'cinematic',
      wet = [0, 1, 3].includes(weather),
      dusk = world.lightLevel >= 8;
    this.used = this.mists = this.beams = this.clouds = 0;
    for (const row of this.river) {
      if (this.mists >= (rich ? 20 : 11)) break;
      if (row.sprite && (!row.sprite.visible || !spriteLeaseValid(row.sprite, row.lease))) continue;
      const alpha = mistLevel(row.z, p.z, wet, dusk, row.floors);
      if (!alpha) continue;
      const phase = now * 0.00047 + (row.seed % 37);
      this.draw(
        row,
        LAYER_STATIC,
        Math.sin(phase) * 33,
        -21 + Math.cos(phase * 0.42) * 4,
        197 + (row.seed % 84),
        58 + (row.seed % 13),
        alpha * density * (0.9 + 0.1 * Math.sin(phase * 1.72)),
        dusk ? 0x99b0c9 : 0xc3dce2,
      );
      this.mists++;
    }
    if (!dusk) {
      for (const t of samples) {
        if (this.clouds >= (rich ? 9 : 5)) break;
        if (!['grass', 'sand', 'snow'].includes(t.kind) || t.phase > 0.31 || Math.abs(t.z - p.z) > 7)
          continue;
        // Wind projected onto land, below walls and actors. Fading through
        // the wrap keeps each band travelling in a single direction.
        const f = (t.phase * 3 + now * 0.000043) % 1;
        this.draw(
          t,
          LAYER_LAND,
          380 * f - 190,
          25 * f - 108,
          470,
          218,
          Math.sin(Math.PI * f) * density * (wet ? 0.34 : 0.24),
          0x172b43,
        );
        this.clouds++;
      }
      if (!wet && weather !== 2 && world.sun && !profile.get('ui.hideVegetation')) {
        for (const group of [this.canopies, habitat.sites])
          for (const t of group) {
            if (this.beams >= (rich ? 13 : 7)) break;
            const leaf = t.canopy ?? t;
            if (!leaf?.sprite?.visible || !spriteLeaseValid(leaf.sprite, leaf.lease)) continue;
            const phase = t.phase * 22 + now * 0.0011;
            const sun = world.sun;
            // Keep the cool moving shadow behind the warm gaps in the canopy.
            this.draw(t,LAYER_LAND,17*sun.skew+Math.sin(phase*.6)*4,
              -8+sun.height*12,102,54,density*(.28+.05*Math.sin(phase)),0x112224);
            this.draw(
              t,
              LAYER_LAND,
              26 + Math.cos(phase) * 6,
              -4 + Math.sin(phase * 0.7) * 4,
              137,
              69,
              (0.25 + 0.07 * Math.sin(phase)) * density,
              0xffdd85,
              true,
            );
            this.beams++;
          }
      }
    }
    for (let i = this.used; i < this.pool.length; i++) this.pool[i].visible = false;
  }
}
