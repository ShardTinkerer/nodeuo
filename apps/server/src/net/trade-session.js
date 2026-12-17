import { containsAccountBoundItem } from '../world/items.js';
import { canCarry, pileWeight, totalContainerWeight } from '../world/weight.js';

// A NetState can outlive a character selection. Keep the identities
// captured at open time for both validation and rollback.
export function tradeProblem(a, b, session = null) {
  const first = a?.mobile;
  const second = b?.mobile;
  if (!first || !second || a._closed || b._closed || a.ctx.world !== b.ctx.world
      || (first.client && first.client !== a) || (second.client && second.client !== b)
      || (session && (session.ownerA !== first || session.ownerB !== second))) return 'offline';
  if (first.serial === second.serial) return 'self';
  if (first.dead || first.ghost || (first.hp ?? 1) <= 0
      || second.dead || second.ghost || (second.hp ?? 1) <= 0) return 'dead';
  if (first.map !== second.map || (session && first.map !== session.map)
      || Math.max(Math.abs(first.x - second.x), Math.abs(first.y - second.y)) > 3) return 'range';
  return null;
}

export function validateTradeCommit(session) {
  if (!session?.active) return { ok: false, reason: 'inactive' };
  const { a, b } = session;
  const problem = tradeProblem(a, b, session);
  if (problem) return { ok: false, reason: problem };
  const world = a.ctx.world;
  const seen = new Set();
  for (const [serials, parent, recipient, reason] of [
    [session.itemsA, session.containerA, b.mobile, 'capacity-b'],
    [session.itemsB, session.containerB, a.mobile, 'capacity-a'],
  ]) {
    let weight = 0;
    for (const serial of serials) {
      const item = world.items.get(serial >>> 0);
      if (!item || item.parent !== parent || seen.has(serial >>> 0)) {
        return { ok: false, reason: 'ownership' };
      }
      if (containsAccountBoundItem(world, item)) return { ok: false, reason: 'account-bound' };
      seen.add(serial >>> 0);
      weight += pileWeight(item);
      if (item.gumpId) weight += totalContainerWeight(world, item.serial);
    }
    if (!canCarry(world, recipient, weight)) return { ok: false, reason };
  }
  return { ok: true };
}

/** The offer is immutable until its owner lifts it out of the window. */
export function enclosingTrade(world, item, containers) {
  if (!containers.size || item?.parent == null) return null;
  const seen = new Set();
  for (let cur = item; cur?.parent != null; cur = world.items.get(cur.parent)) {
    const session = containers.get(cur.parent);
    if (session?.active && session.a.ctx.world === world) return session;
    if (seen.has(cur.parent)) return null;
    seen.add(cur.parent);
  }
  return null;
}
