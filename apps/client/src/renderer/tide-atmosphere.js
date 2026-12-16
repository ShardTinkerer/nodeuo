import { world } from '../world/world.js';
import { spriteLeaseValid } from './sprite-pool.js';

// Atmospheric traces only. A server hint never creates a ship or reveals
// a multi outside the local observer's entity list.
export function spectralShip(w) {
  const h = w.maritime?.ghostShip;
  if (!h || w.mapId !== h.map || !w.player || w.playerIndoors || Math.abs(w.player.z - h.z) > 20) return;
  const item = w.items?.get(h.serial);
  if (
    item?.multiId == null ||
    item.hidden ||
    item.parent ||
    (item.map ?? h.map) !== h.map ||
    Math.abs(item.x - h.x) > 3 ||
    Math.abs(item.y - h.y) > 3
  )
    return;
  return item;
}

export function harbourLight(g, project, zoom, time) {
  const ship = spectralShip(world);
  if (!ship) return;
  const t = time * 0.001,
    side = ship.multiId & 1,
    sign = side ? -1 : 1;
  // Soft pools crossing the waterline in isometric space.
  for (let i = -5; i <= 5; i++) {
    const { x, y } = project(ship.x + (side ? i : 0), ship.y + (side ? 0 : i), ship.z);
    for (let j = 0; j < 4; j++) {
      const r = (54 - j * 9 + 5 * Math.sin(i * 12 + t)) * zoom;
      g.ellipse(x, y - 6 * zoom, r, r * 0.49).fill({ color: 0x42c6a9, alpha: 0.023 + j * 0.007 });
    }
    for (let j = 0; j < 3; j++) {
      const p = t * 1.6 + i * 17 + j * 31,
        v = 33 + 8 * Math.sin(p);
      g.ellipse(
        x + zoom * sign * v,
        y + zoom * (v - 16 + j * 4),
        zoom * (5 + 4 * Math.sin(p)),
        zoom * 0.8,
      ).fill({ color: 0x98fbd4, alpha: 0.32 + 0.24 * Math.cos(p) });
    }
  }
  const { x, y } = project(ship.x, ship.y, ship.z);
  for (let i = 0; i < 32; i++) {
    const f = (t * 0.22 + 0.163 * i) % 1,
      dx = sign * (Math.sin(i * 3.1) * 89 + 35 * Math.cos(f * 4 + i)),
      dy = dx * sign - 22 - f * 82;
    const a = Math.sin(f * Math.PI);
    g.circle(x + zoom * dx, y + zoom * dy, zoom * 4.5).fill({ color: 0x53ffca, alpha: a * 0.115 });
    g.circle(x + zoom * dx, y + zoom * dy, zoom * 1.25).fill({ color: 0xceffec, alpha: a * 0.8 });
  }
}
export function birds(habitat, player, now) {
  const fl = habitat.flight;
  if (!fl || now >= fl.until || Math.abs(player.x - fl.x) + Math.abs(player.y - fl.y) > 15) return;
  const t = 1 - (fl.until - now) / 1800;
  const g = habitat.stamp(fl),
    a = Math.min(1, t * 9, (1 - t) * 5);
  for (let i = 0; i < 3; i++) {
    const x = (t * (119 + i * 24) - 13 * i) * fl.sign,
      y = -39 - t * (139 - 24 * i) - i * 2;
    const wing = Math.cos(i * 6.8 - t * 38) * 4;
    g.moveTo(x - 6, y - wing)
      .lineTo(x, y)
      .lineTo(x + 6, y - wing - 1)
      .stroke({ color: 0x172025, width: 1.55, alpha: a * 0.85 });
  }
}
export function embers(habitat, now) {
  for (const f of habitat.hearths ?? []) {
    if (!f.sp.visible || !spriteLeaseValid(f.sp, f.lease)) continue;
    const g = habitat.stamp(f);
    for (let j = 0; j < 6; j++) {
      const k = (j * 0.67 + now * 0.00081 + f.x * 0.32) % 1;
      const x = Math.sin(k * 6 + j * 172) * 7 + 5 * k,
        y = -7 - k * (23 + 4 * j);
      g.ellipse(x, y, 0.76, 1.4).fill({
        color: j % 3 === 0 ? 0xc1b3a5 : 0xffae47,
        alpha: 0.76 * (1 - k * k),
      });
    }
  }
}
