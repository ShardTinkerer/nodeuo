import { boatOffset } from '../managers/boat-motion.js';

// Rendering only. Resolve the world position afresh after a scene rebase.
// The shard owns the event, never infer a vessel from a name or a hue.
export function ghostWaters(world, model, now) {
  const ship = world?.maritime?.ghostShip;
  if (
    !ship ||
    !model ||
    ship.map !== model.map ||
    model.underground ||
    !Number.isFinite(ship.x + ship.y + ship.z + ship.intensity) ||
    !(ship.intensity > 0)
  )
    return;
  const hull = world.items?.get(ship.serial);
  if (hull?.multiId == null || hull.hidden || hull.parent || (hull.map ?? model.map) !== model.map) return;
  if (Math.abs(hull.x - ship.x) > 3 || Math.abs(hull.y - ship.y) > 3) return;
  const drift = Number.isFinite(now) ? boatOffset(hull, now) : null;
  const x = hull.x - model.ox + (drift?.x ?? 0),
    z = hull.y - model.oz + (drift?.y ?? 0);
  if (x * x + z * z > 36 * 36) return;
  return [x, (ship.z - model.height + (drift?.z ?? 0)) / 7, z, Math.min(1, ship.intensity)];
}

// Never infer speed from packet deltas. Only an in-flight 0xF6 step has
// a directional trail. Use a compact replay sample at the stern.
export function movingKeels(model, world, now) {
  let wakes;
  for (const h of model.houses ?? []) {
    if (!h.boat || !h.serial) continue;
    const item = world.items?.get(h.serial);
    if (!item || item.hidden || item.parent || item.multiId !== h.id || (item.map ?? model.map) !== model.map)
      continue;
    const drift = boatOffset(item, now);
    if (!drift) continue;
    const length = Math.hypot(drift.x, drift.y);
    if (length < 0.0001 || length > 6) continue;
    const dx = drift.x / length,
      dz = drift.y / length;
    const aft = 0.4 * Math.max(Math.abs(h.w * dx), Math.abs(h.d * dz));
    const x = item.x + drift.x - model.ox + dx * aft + h.x - (h.originX ?? h.x);
    const z = item.y + drift.y - model.oz + dz * aft + h.z - (h.originZ ?? h.z);
    if (x * x + z * z > 324) continue;
    const angle = Math.round((Math.atan2(-dz, -dx) * 128) / Math.PI) & 255;
    (wakes ??= []).push([
      x,
      ((item.z ?? 0) + drift.z - model.height) / 7,
      z,
      Math.min(3, 0.39 * Math.max(Math.abs(h.w * dz), Math.abs(h.d * dx))),
      angle,
    ]);
    if (wakes.length >= 3) break;
  }
  return wakes;
}

export function waterParticles(view, soil, out, count, limit) {
  if (view.still || !soil) return count;
  limit = Math.min(limit, out.length >> 2);
  const write = (x, y, z, token) => {
    if (count >= limit || !Number.isFinite(x + y + z + token) || Math.abs(x) > 27 || Math.abs(z) > 27) return;
    const k = 4 * ((Math.round(z) + 32) * 64 + Math.round(x) + 32);
    if (soil[k] !== 2 || soil[k + 3] === 255) return;
    const j = count++ * 4;
    out[j] = x;
    out[j + 1] = y;
    out[j + 2] = z;
    out[j + 3] = token;
  };
  if (view.ghostShip?.[3] > 0) {
    const [x, y, z] = view.ghostShip;
    for (let i = 0; i < 7 && count < limit; i++) {
      const a = i * 2.39996,
        r = 2.57 + i * 0.442;
      write(x + Math.cos(a) * r, y + 0.43, z + Math.sin(a) * r, 31 + 64 * i * 131);
    }
  }
  for (const [x, y, z, span, angle] of view.keels ?? []) {
    if (count >= limit) break;
    const u = Math.cos((angle * Math.PI) / 128),
      v = Math.sin((angle * Math.PI) / 128);
    for (const side of [-1, 1])
      for (let i = 0; i < 3; i++) {
        const d = (span + 0.277 * i) * side;
        write(
          x + v * d - u * 0.717 * i,
          y + 0.057,
          z - u * d - v * 0.717 * i,
          32 + 64 * (i * 321 + angle * 1024),
        );
      }
  }
  return count;
}

// Marker in the positive, otherwise unused normal slot of a rigid fitting.
// The vertex pass follows one analytic swell. CPU hulls, picking and the
// player's feet retain the same source vertices throughout a server step.
export function markHull(part, spectral = false) {
  const { data } = part;
  for (let i = 7; i < data.length; i += 9) {
    if (data[i + 1] === 46) {
      if (spectral) data[i + 1] = 47;
      continue;
    }
    if (data[i] === 1) data[i] = 20;
    if (spectral && data[i] >= 20 && data[i] <= 22) data[i] += 40;
  }
  part.animated = true;
}

export function stays(g, at, deck, height, span, aft, width, bow) {
  if (g.remaining < 264) return;
  // Two shrouds on each side, a backstay and the ratlines between.
  const hemp = 0x886445,
    pitch = 0x49332a;
  const line = (a, b, r, tone) => {
    const o = [r, 0, 0],
      v = [0, r, r];
    const p = (pt, d, k) => pt.map((n, i) => n + d[i] * k);
    for (const axis of [o, v])
      g.quad(p(a, axis, 1), p(a, axis, -1), p(b, axis, -1), p(b, axis, 1), tone, 1, 15);
  };
  const top = at(0, height - 0.15, 0);
  line(top, at(0, deck + 0.27, aft), 0.021, pitch);
  const tip = at(0, deck + 0.94, bow + 0.22);
  line(at(0, deck + 0.24, bow * 0.66), tip, 0.064, pitch);
  line(tip, top, 0.019, hemp);
  for (const s of [-1, 1]) {
    const heel = s * Math.min(span * 0.87, width * 0.88);
    const before = at(heel, deck + 0.19, -0.68);
    const after = at(heel, deck + 0.19, 0.39);
    line(before, top, 0.019, pitch);
    line(after, top, 0.019, pitch);
    const steps = Math.min(13, Math.floor((height - deck) * 1.8));
    for (let j = 1; j < steps; j++) {
      const lerp = (p) => p.map((c, i) => c + ((top[i] - c) * j * 0.71) / steps);
      line(lerp(before), lerp(after), 0.012, hemp);
    }
    line(
      at(s * span, height - (height - deck) * 0.11, s * span * 0.42),
      at(0, height + 0.022, 0),
      0.014,
      hemp,
    );
  }
  // Cant the spars to the wind so a side view still shows the sail.
  for (const fraction of [0.33, 0.89]) {
    const atY = deck + fraction * (height - deck);
    const point = (s, v, w) => at(s * span * 1.074, atY + v, s * span * 0.451 + w);
    const p0 = point(-1, -0.054, -0.051),
      p1 = point(1, -0.054, -0.051);
    const p2 = point(-1, 0.054, -0.051),
      p3 = point(1, 0.054, -0.051);
    const p4 = point(-1, -0.054, 0.051),
      p5 = point(1, -0.054, 0.051);
    const p6 = point(-1, 0.054, 0.051),
      p7 = point(1, 0.054, 0.051);
    for (const face of [
      [p0, p1, p3, p2],
      [p4, p5, p7, p6],
      [p2, p3, p7, p6],
      [p0, p1, p5, p4],
      [p0, p2, p6, p4],
      [p1, p3, p7, p5],
    ])
      g.quad(...face, 0x684022, 0.92, 3);
  }
  if (bow < 2.2) return;
  // The head of the jib is fixed to the forestay. Its leech can move,
  // while the base clears the forward deck and passengers.
  const edge = (t, f) => {
    const reef = Math.max(0.31, Math.min(0.51, 2.03 / (height - deck)));
    const h = (reef + (0.82 - reef) * t) * (height - deck) + deck;
    const front = ((bow + 0.22) * (height - 0.15 - h)) / (height - 0.15 - deck - 0.94);
    const p = at(0.347 * Math.sin(f * Math.PI) * (1 - t), h, front * (0.32 + 0.68 * f + 0.64 * (1 - f) * t));
    p[7] = 21 + Math.sin(f * Math.PI) * (1 - t) * 0.69;
    return p;
  };
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 4; j++)
      g.quad(
        edge(i / 5, j / 4),
        edge(i / 5, (j + 1) / 4),
        edge((i + 1) / 5, (j + 1) / 4),
        edge((i + 1) / 5, j / 4),
        0xd6c59c,
        1,
        15,
      );
}
