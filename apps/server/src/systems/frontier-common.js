// All amounts, positions and interaction tokens are server-owned. Shard state
// is part of the existing town ledger, so snapshots and WipeWorld agree.
import { removeEntity, worldItemSA } from '@uo/protocol';
import {
  clientUpdateRange,
  inRange,
  inWorldLayer,
  nearbyClients,
  MAX_UPDATE_RANGE,
} from '../world/visibility.js';
import { childrenOf } from '../world/items.js';
import { canCarry } from '../world/weight.js';
import { lineOfSight } from '../world/los.js';
import { findStandingZ, resolveStep } from '../world/movement.js';
import { findPath } from '../world/pathfind.js';
import { debitGold } from './economy/auction-house.js';
import { creditGold, notifyInventory, resolveBackpack } from './economy/market-delivery.js';
import { marketBook, resourceStack } from './living-markets.js';
import { showTraveller } from './living-courier.js';

export const point = (x, y, z = 0) => ({ x, y, z, map: 1 });
export const distance = (a, b) =>
  a && b && a.map === b.map && inWorldLayer(a, b)
    ? Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))
    : Infinity;
export const beside = (a, b, radius = 4) =>
  distance(a, b) <= radius && Math.abs(a.z - b.z) <= 8 && lineOfSight(a.map, a, b);
export const clean = (s, length = 28) =>
  String(s ?? '')
    .replace(/[{}<>\x00-\x1f]/g, '')
    .trim()
    .slice(0, length);
export const where = (p) => `${p.x}, ${p.y}`;
export const alive = (a) => a && !a.ghost && !a.dead && a.hp > 0;
export const online = (w, m) =>
  !!m?.isPlayer && m.client?.mobile === m && !m.client._closed && w.mobiles.get(m.serial) === m;
export const citizen = (m) => ((m._annals ??= {}).frontier ??= {});
export const changed = (world) => world.mutationJournal?.markMetaDirty?.();
export const mark = (world, mob) => world.markEntityProperties?.(mob, 'mobile');
export const transaction = (world, fn) =>
  world.mutationJournal?.withWorldMeta ? world.mutationJournal.withWorldMeta(fn) : fn();
export function ledger(world) {
  return (marketBook(world).frontier ??= { version: 1, next: 1 });
}
export function pay(world, actor, gold) {
  return (
    Number.isSafeInteger(gold) && gold > 0 && !!resolveBackpack(world, actor) && debitGold(world, actor, gold)
  );
}
export function consume(w, a, index, serial) {
  if (!serial) return false;
  const it = resourceStack(w, a, index, serial);
  if (!it) return false;
  it.amount -= 5;
  if (!it.amount) w.destroyItem(it.serial);
  else w.markEntityProperties?.(it, 'item');
  notifyInventory(a, it, !it.amount);
  return true;
}
export function receive(world, actor, gold) {
  const pack = resolveBackpack(world, actor);
  return (
    !!pack &&
    Number.isSafeInteger(gold) &&
    gold > 0 &&
    gold <= 60_000 &&
    (world._childrenByParent.get(pack.serial)?.size ?? 0) < 125 &&
    canCarry(world, actor, Math.ceil(gold / 100)) &&
    creditGold(world, actor, gold)
  );
}
export function inform(m, text) {
  try {
    m?.client?.sendSystemMessage?.(text);
  } catch {
    /* disconnect */
  }
}
export function showItem(world, it, remove = false) {
  const packet = remove ? removeEntity(it.serial) : worldItemSA({ ...it, flags: 0 });
  for (const m of nearbyClients(world, it, null, MAX_UPDATE_RANGE)) {
    const c = m.client;
    if (!inRange(m, it, clientUpdateRange(c))) continue;
    try {
      if (remove) c._visibleItems?.delete(it.serial);
      else (c._visibleItems ??= new Set()).add(it.serial);
      c.send(packet);
    } catch {
      /* resend from the next world snapshot */
    }
  }
}
export function ground(world, p, art, name, hue = 0) {
  const it = world.createItem({
    x: p.x,
    y: p.y,
    z: p.z,
    map: p.map,
    itemId: art,
    name,
    hue,
    movable: false,
    ...([0xb20, 0xa15].includes(art) ? { light: 1 } : {}),
  });
  showItem(world, it);
  return it;
}
export function traveller(world, p, name, kind, body, outfit = [], protectedNpc = true) {
  const m = world.createMobile({
    ...p,
    kind: 'frontier-' + kind,
    name,
    body,
    hue: body === 400 || body === 401 ? 0x83ea : 0,
    notoriety: protectedNpc ? 7 : 3,
  });
  m.invulnerable = protectedNpc;
  for (const [layer, itemId, hue] of outfit) {
    world.createItem({ itemId, layer, hue, parent: m.serial, movable: false });
  }
  mark(world, m);
  showTraveller(world, m);
  return m;
}
export const freeNpc = (m) =>
  !!m && !m.isPlayer && !m.client && !m.controlMaster && !m.controlled && !m.mounted;
export function release(world, m, kind) {
  if (!freeNpc(m) || m.kind !== 'frontier-' + kind) return;
  // Only remove our own temporary actors and never take player property.
  if ([...childrenOf(world, m.serial)].some((i) => !i.layer || i.movable !== false || i.gumpId)) return;
  showTraveller(world, m, undefined, true);
  world.destroyMobile(m.serial);
}
export function stand(x, y, z = 0, map = 1) {
  const top = findStandingZ(map, x, y, z);
  if (top == null || Math.abs(top - z) > 8 || resolveStep(map, x, y, top, x, y) == null) return null;
  return {x,y,z:top,map};
}
const delta = [
  [0, -1],
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
];
// One legal step per tick. Bound replanning even for player-built obstacles.
export function approach(world, m, target, avoid = null) {
  if (!target || !freeNpc(m) || m.map !== target.map || !alive(m)) return false;
  const d = distance(m, target);
  if (d === 0 || !Number.isFinite(d)) return false;
  const path =
    d === 1
      ? [delta.findIndex(([a, b]) => m.x + a === target.x && m.y + b === target.y)]
      : findPath({
          facet: m.map,
          sx: m.x,
          sy: m.y,
          sz: m.z,
          gx: target.x,
          gy: target.y,
          maxNodes: 80,
          goalRadius: 0,
        });
  if (!path?.length || !delta[path[0]]) return false;
  const [dx, dy] = delta[path[0]];
  const x = m.x + dx,
    y = m.y + dy;
  const z = resolveStep(m.map, m.x, m.y, m.z, x, y);
  if (z == null || avoid?.(x, y)) return false;
  const prev = { x:m.x, y:m.y, z:m.z, map:m.map };
  Object.assign(m, { x, y, z, direction: path[0] });
  world.sectors.moveMobile(m);
  showTraveller(world, m, prev);
  return true;
}

export const action = (label, op, args = {}) => ({ label, op, ...args });
export const link = (label, section, args = {}) => action(label, 'open', { section, ...args });
export const screen = (title, subtitle, lines, actions, field) => ({
  title,
  subtitle,
  lines,
  actions,
  field,
});
export const cancel = (section) => link('Back', section);
