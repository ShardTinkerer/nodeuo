import { FLAG_WET } from '../shared/tiledata-flags.js';
import { landEntry, staticEntry } from '../shared/tiledata.js';
import { depthKey, LAYER_STATIC, worldToScreenX, worldToScreenY } from './iso.js';
import { spriteLeaseValid } from './sprite-pool.js';
import { liveWick, sweepAngle } from './signal-wick.js';

const key = (x, y) => (y << 16) | (x & 65535);
const stackAt = (tiles, x, y) =>
  tiles?.visuals?.get(key(x >> 3, y >> 3))?.floorTiles?.get((y & 7) * 8 + (x & 7));

// A static deck can sort below the surface overlay despite being
// physically higher. Test the actual floor stack, including low bridges.
export function coveredWater(tiles, x, y, z, tiledata) {
  const stack = stackAt(tiles, x, y);
  if (!stack) return false;
  for (const t of stack) {
    if (t.z + (t.height || 0) < z) continue;
    const floor = staticEntry(tiledata, t.id);
    if (floor && !(floor.flags & FLAG_WET) && !/water|foam|wave/i.test(floor.name ?? '')) return true;
  }
  return false;
}

export function signalTarget(w, tiles, field) {
  const watch = w.signalWatch;
  if (!watch || !w.player || w.playerIndoors || watch.lights?.length !== 3) return;
  const lamp = watch.complete ? watch.lights[2] : watch.lights.find((l) => !l.lit);
  if (
    !liveWick(w, watch, lamp) ||
    Math.abs(lamp.z - w.player.z) > 10 ||
    field?.covered(lamp.x, lamp.y, lamp.z)
  )
    return;
  const sp = tiles?.items?.get(lamp.serial)?.sprite;
  if (!sp?.visible || sp.destroyed || !sp.parent || sp.alpha === 0) return;
  return { lamp, sp, done: watch.complete };
}

// Draw in the fixture's depth row. The three brass facets remain
// readable with effects turned off. There is no interactive hit area.
export function signalRune(g, { lamp, sp, done }, time, still) {
  const x = worldToScreenX(lamp.x, lamp.y);
  const y = worldToScreenY(lamp.x, lamp.y, lamp.z) - Math.max(79, (sp.texture?.height || 113) - 12);
  const h = y - 25 + (still ? 0 : Math.sin(time * 0.0027) * 1.47);
  const gold = 0xffd485,
    ink = 0x171c22,
    pale = 0xfff3c2,
    teal = 0x71edd6;
  g.zIndex = sp.zIndex + 0.23;
  g.moveTo(x - 3, h + 11)
    .lineTo(x, h + 16)
    .lineTo(x + 3, h + 11)
    .fill(gold);
  g.circle(x, h, 10.5).fill({ color: ink, alpha: 0.96 }).stroke({ width: 1.55, color: 0x684425 });
  g.circle(x, h, 9.3).stroke({ width: 1, color: done ? teal : gold });
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4,
      r = i % 2 ? 3 : done ? 8 : i === 4 ? 8 : 6;
    const px = x + Math.sin(a) * r,
      py = h - Math.cos(a) * r;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.lineTo(x, h - (done ? 8 : 6)).fill(done ? teal : gold);
  g.circle(x, h, 2).fill(pale);
  if (done) {
    const t = still ? 0.5 : 0.5 + 0.5 * Math.sin(time * 0.0024);
    for (const s of [-1, 1]) {
      g.moveTo(x + 12 * s, h)
        .lineTo(x + (21 + 3 * t) * s, h)
        .stroke({ color: gold, width: 1.3, alpha: 0.92 });
      g.circle(x + 16 * s, h, 1.8).fill(pale);
    }
  }
}

function open(t) {
  return (
    t &&
    !t.puddle &&
    (!t.sprite ||
      (t.sprite.visible &&
        t.sprite.parent &&
        !t.sprite.destroyed &&
        (t.lease == null || spriteLeaseValid(t.sprite, t.lease))))
  );
}

// Bound a horizontal glint inside its own isometric diamond. Land,
// swimmers and foreground structures keep their original sort order.
function streak(g, tile, x, y, half, h, color, alpha) {
  const extent = tile.rx * (1 - (Math.abs(y) + h) / tile.ry) - Math.abs(x);
  if (extent < 0.65 || alpha < 0.014) return;
  g.ellipse(tile.cx + x, tile.cy + y, Math.min(half, extent), h).fill({ color, alpha: Math.min(0.9, alpha) });
}
function glass(pass, tile, lamp, time) {
  const height = Math.max(26, lamp.elevation) + (lamp.tileZ - tile.z) * 4;
  const dy = tile.cy - lamp.groundY;
  const power = Math.min(1, lamp.strength * 1.65) * (1 - Math.abs(dy - height) / 151);
  if (power < 0.04) return;
  const g = pass.row(tile),
    dx = lamp.groundX - tile.cx;
  const seed = tile.x * 3.1 + tile.y * 1.224;
  for (let j = -3; j <= 3; j++) {
    const wave = Math.sin(seed + j * 2.15 + time * 0.0029);
    const shift = Math.sin(seed * 1.88 + j * 3.48 - time * 0.0022);
    const x = dx * 0.68 + wave * 3.2;
    const y = j * 5.61 + shift * 0.78;
    const strength = power * (0.67 + 0.27 * shift) * (1 - Math.abs(dx) / 30);
    streak(g, tile, x, y, 11 + 3 * wave, 2.1, 0xf5a240, strength * 0.46);
    streak(g, tile, x + shift * 1.4, y, 4.6 + wave * 3.2, 0.89, 0xffdf8a, strength);
  }
}

function plank(pass, l, time, tiledata, rain) {
  const cx = l.tileX,
    cy = l.tileY;
  for (let x = cx - 1; x <= cx + 1; x++)
    for (let y = cy - 1; y <= cy + 1; y++) {
      const stack = stackAt(pass.tiles, x, y);
      if (!stack || pass.field?.covered(x, y, l.tileZ)) continue;
      for (const t of stack) {
        if (
          Math.abs(t.z + (t.height || 0) - l.tileZ) > 2 ||
          !/boards|plank|wood.*floor/i.test(staticEntry(tiledata, t.id)?.name)
        )
          continue;
        const a = Math.min(1, l.strength * 1.44) / (1 + (x - cx) ** 2 + (y - cy) ** 2);
        const ox = worldToScreenX(x, y),
          oy = worldToScreenY(x, y, l.tileZ);
        const g = pass.row({ depth: depthKey(x, y, t.z + 1, LAYER_STATIC) });
        // Three thin elongated strips along the grain of wet planks.
        g.ellipse(ox, oy, 15, 12).fill({ color: 0xe69632, alpha: a * 0.133 });
        if (rain)
          for (let k = -1; k <= 1; k++) {
            const dx = 4 * k,
              length = 5 + Math.sin(0.001 * time + 3 * k + ox) * 2;
            g.moveTo(ox + dx - length, oy - dx - length)
              .lineTo(ox + dx + length, oy - dx + length)
              .stroke({
                width: 1.28,
                color: 0xffdd94,
                alpha: a * 0.28,
              });
          }
        break;
      }
    }
}

export function quayLights(pass, lights, now, tiledata, rain, probe) {
  let reflected = 0,
    probes = 0;
  const budget = probe ? 6 : pass.tier.id === 'cinematic' ? 27 : 14;
  for (const light of lights ?? []) {
    if (!light.streetLamp || !light.strength) continue;
    if (++probes > 9) break;
    const x = light.tileX,
      y = light.tileY;
    if (pass.field?.covered(x, y, light.tileZ)) continue;
    plank(pass, light, now, tiledata, rain);
    // Probe the seven rows facing the eye. No water × lamp scan.
    for (let j = 1; j <= 7; j++) {
      const a = j >> 1,
        b = j - a;
      for (let dx = a; dx <= b; dx++) {
        const tile = probe ? probe(x + dx, y + j - dx) : pass.surfaces.get(key(x + dx, y + j - dx));
        if (!open(tile) || Math.abs(light.tileZ - tile.z) > 10 || pass.field?.covered(tile.x, tile.y, tile.z))
          continue;
        glass(pass, tile, light, now);
        if (++reflected >= budget) return reflected;
      }
    }
  }
  return reflected;
}

export function traceSignal(pass, target, now, night, probe) {
  if (!target?.done || !night || (!pass.water && !probe)) return 0;
  const { x, y, z } = target.lamp;
  const a = sweepAngle(now, false),
    u = Math.cos(a),
    v = Math.sin(a);
  let count = 0;
  const max = probe ? 6 : pass.tier.id === 'cinematic' ? 18 : 10;
  // Sample narrow bands across the beam. A small deduplication set
  // avoids double exposure when the beam is nearly aligned with a row.
  const used = new Set();
  for (let j = 2; j <= 11; j++) {
    const ix = x + Math.round(j * u),
      iy = y + Math.round(j * v);
    if (pass.field?.covered(ix, iy, z)) break;
    if (probe && j < 5) continue;
    for (let k = -1; k <= 1; k++) {
      const keyAt = key(ix + Math.round(k * v), iy - Math.round(k * u));
      if (used.has(keyAt)) continue;
      used.add(keyAt);
      const tile = probe ? probe(keyAt & 65535, keyAt >>> 16) : pass.surfaces.get(keyAt);
      if (!open(tile) || Math.abs(tile.z - z) > 8 || pass.field?.covered(tile.x, tile.y, tile.z)) continue;
      const dx = tile.x - x,
        dy = tile.y - y;
      const cross = dx * v - dy * u,
        along = dx * u + dy * v;
      const reach = Math.max(0, 1 - Math.abs(8 - along) / 6.7);
      const glow = reach * Math.exp((-2.51 * cross * cross) / (0.39 + along * 0.137));
      if (glow < 0.025) continue;
      const g = pass.row(tile);
      g.ellipse(tile.cx, tile.cy, 15, 13).fill({ color: 0xffbf62, alpha: 0.17 * glow });
      for (let i = -3; i <= 3; i++) {
        const shift = Math.sin(timePhase(now, i, dx, dy));
        streak(g, tile, shift * 3, i * 4.49, 8 + 5 * shift, 1.23, 0xffdf8d, glow * (0.49 + 0.32 * shift));
      }
      if (++count >= max) return count;
    }
  }
  return count;
}
const timePhase = (now, i, x, y) => 0.0023 * now + x * 3.717 + y * 2.177 + i * 2.414;

// Under critical frame pressure the regular scene pass is asleep.
// Probe just the three active lantern columns and the signal path.
// Use resident floor metadata, never request a block or mirror a sprite.
export function harbourFallback(pass, w, target, lights, now, assets, field, rain) {
  const active = lights?.filter(
    (l) =>
      l.streetLamp &&
      w.signalWatch?.lights.some(
        (post) =>
          post.lit &&
          post.x === l.tileX &&
          post.y === l.tileY &&
          post.z === l.tileZ &&
          liveWick(w, w.signalWatch, post),
      ),
  );
  if (!active?.length) return;
  const data = assets.tiledata;
  function probe(x, y) {
    const id = key(x, y);
    if (pass.surfaces.has(id)) return pass.surfaces.get(id);
    const chunk = pass.tiles.visuals.get(key(x >> 3, y >> 3));
    if (!chunk?._active || !chunk.ready) return;
    let z,
      layer = LAYER_STATIC;
    for (const t of stackAt(pass.tiles, x, y) ?? []) {
      const meta = staticEntry(data, t.id);
      if (meta?.flags & FLAG_WET && /^water$/i.test(meta.name) && (z == null || t.z > z)) z = t.z;
    }
    if (z == null) {
      const land = assets.landAt(x, y);
      if (!land || !/^water$/i.test(landEntry(data, land.id)?.name)) return;
      z = land.z;
      layer = 0;
    }
    if (coveredWater(pass.tiles, x, y, z, data) || field?.covered(x, y, z)) return;
    const t = {
      x,
      y,
      z,
      depth: depthKey(x, y, z, layer) + 0.5,
      rx: 21.5,
      ry: 21.5,
      cx: worldToScreenX(x, y),
      cy: worldToScreenY(x, y, z),
    };
    pass.surfaces.set(id, t);
    return t;
  }
  pass.field = field;
  pass.lampReflections = quayLights(pass, active, now, data, rain, probe);
  pass.signalReflections = traceSignal(pass, target, now, true, probe);
}
