// `[loot` / `[loot all` — sweep loot from the nearest corpse in reach.
//
// Classic-UO shortcut is alt+dblclick on the corpse; the client maps that
// to `[loot`. Default mode sweeps gold only (the common QoL case). With
// the `all` argument we also reparent every other movable child into the
// player's backpack and fire 0x25
// ContainerContentUpdate so the backpack gump updates if it's open.
//
// Non-movable items are skipped (bones, static body parts, etc.).

import { inRange, nearbyClients, nearbyItems, UPDATE_RANGE } from '../../_spatial.js';
import { childrenOf, hasChildren } from '../../_inventory.js';
import { itemBySerial } from '../../_entities.js';
import { destroyItemBySerial } from '../../_items.js';
import { moveItem } from '../../_movement.js';

const CORPSE_ITEM_ID = 0x2006;
const GOLD_ITEM_ID   = 0x0EED;
const LOOT_RANGE     = 3;
const MAX_UPDATE_RANGE = 24;

function sameLayer(viewer, corpse) {
  const layer = viewer.nodeUOWorldLayer || 'base';
  const other = corpse.nodeUOWorldLayer || 'base';
  return layer === '*' || other === '*' || layer === other;
}

// Inspect the whole offered bag, including containers whose gump is not
// known to this client. Never turn a nested bound reward into a transfer.
function allowedForAccount(api, root, account) {
  const stack = [root];
  const seen = new Set();
  while (stack.length) {
    const item = stack.pop();
    if (seen.has(item.serial)) return false;
    seen.add(item.serial);
    if (item.accountBound || item.boundAccount) {
      const owner = String(item.boundAccount ?? '').trim().toLowerCase();
      if (!owner || owner !== account) return false;
    }
    // The compatibility query for an absent bucket can scan all items.
    if (hasChildren(api, item)) {
      for (const child of childrenOf(api, item)) stack.push(child);
    }
  }
  return true;
}

function viewersOf(api, corpse, mob) {
  const viewers = [];
  if (mob.client) viewers.push(mob.client);
  for (const viewer of nearbyClients(api, corpse, mob, MAX_UPDATE_RANGE)) {
    const client = viewer.client;
    if (!client?.openContainers?.has(corpse.serial) || !sameLayer(viewer, corpse)) continue;
    const range = Math.max(UPDATE_RANGE, Math.min(MAX_UPDATE_RANGE, client.updateRange | 0));
    if (inRange(viewer, corpse, range)) viewers.push(client);
  }
  return viewers;
}

/** @param {import('@uo/server/src/scripts.js').ScriptAPI} api */
export default function register(api) {
  if (!api.protocol?.removeEntity || !api.protocol?.containerContentUpdate) {
    api.log('commands/loot: protocol helpers missing; skipping');
    return () => {};
  }
  const { world, commands, protocol } = api;

  /** Pick the closest corpse within LOOT_RANGE and on the same map. */
  function findCorpse(mob) {
    let best = null;
    let bestDist = LOOT_RANGE + 1;
    for (const it of nearbyItems(api, mob, LOOT_RANGE)) {
      if (it.itemId !== CORPSE_ITEM_ID || it.parent != null || it.locked) continue;
      if (it.map !== mob.map || !sameLayer(mob, it) || Math.abs((it.z ?? 0) - (mob.z ?? 0)) > 16) continue;
      const d = Math.max(Math.abs(it.x - mob.x), Math.abs(it.y - mob.y));
      if (d < bestDist) { bestDist = d; best = it; }
    }
    return best;
  }

  commands.register({
    name: 'loot',
    help: '[loot [all] — sweep gold (or everything) from the nearest corpse',
    run(ctx, args = []) {
      const state = ctx.state;
      const mob = ctx.sender;
      if (!mob || state?.mobile !== mob || state._closed) return;
      if (mob.ghost || mob.dead || (mob.hp ?? 1) <= 0) {
        state.sendSystemMessage('You cannot loot while dead.');
        return;
      }
      const sweepAll = (args[0] ?? '').toLowerCase() === 'all';

      const corpse = findCorpse(mob);
      if (!corpse) {
        state.sendSystemMessage('No corpse within reach.');
        return;
      }
      const allowed = api.corpse?.canLootCorpse?.(world, corpse, mob)
        ?? !(corpse.lootLockUntil > Date.now());
      if (!allowed) {
        state.sendSystemMessage('That loot belongs to someone else.');
        return;
      }

      let gold = 0;
      let goldStacks = 0;
      let itemsMoved = 0;
      const account = String(state.accountName ?? state.account?.username ?? mob.accountName ?? '').trim().toLowerCase();
      const pack = sweepAll && hasChildren(api, mob) ? api.game?.inventory?.findBackpack?.(mob) : null;
      const children = hasChildren(api, corpse) ? [...childrenOf(api, corpse)] : [];
      let viewers;
      function notifyRemoval(serial) {
        const packet = protocol.removeEntity(serial);
        viewers ??= viewersOf(api, corpse, mob);
        for (const client of viewers) client.send(packet);
      }
      for (const child of children) {
        if (child.parent !== corpse.serial || child.movable === false || itemBySerial(api, child.serial) !== child) continue;
        if (!sweepAll && child.itemId !== GOLD_ITEM_ID) continue;
        if (!allowedForAccount(api, child, account)) continue;
        if (child.itemId === GOLD_ITEM_ID) {
          const amount = child.amount;
          const balance = (mob.gold ?? 0) + amount;
          if (!Number.isSafeInteger(amount) || amount <= 0 || !Number.isSafeInteger(balance)) continue;
          if (hasChildren(api, child)) continue;
          try {
            if (!destroyItemBySerial(api, child.serial) || itemBySerial(api, child.serial)) continue;
          } catch { continue; }
          mob.gold = balance;
          gold += amount;
          goldStacks += 1;
          notifyRemoval(child.serial);
          continue;
        }
        if (!pack || pack.parent !== mob.serial || pack.layer !== 21 || itemBySerial(api, pack.serial) !== pack) continue;
        if (api.corpse?.canCarryLoot?.(world, mob, child) === false) continue;
        // Reparent to the actual backpack. Use moveItem so the reverse
        // `_childrenByParent` index follows.
        const gridX = 60 + ((Math.random() * 80) | 0);
        const gridY = 60 + ((Math.random() * 60) | 0);
        try {
          if (!moveItem(api, child, { parent: pack.serial, x: gridX, y: gridY, z: 0 })
              || child.parent !== pack.serial) continue;
        } catch { continue; }
        child.gridX = gridX; child.gridY = gridY; child.gridLocation = 0;
        itemsMoved += 1;
        // Drop it from any still-open corpse gump, then slot it into the
        // mover's backpack on their own client.
        notifyRemoval(child.serial);
        if (mob.client) {
          mob.client.send(protocol.containerContentUpdate({
            serial: child.serial, itemId: child.itemId,
            amount: child.amount, hue: child.hue ?? 0,
            gridX, gridY, gridLocation: 0,
          }, pack.serial));
        }
      }

      if (gold <= 0 && itemsMoved === 0) {
        state.sendSystemMessage(sweepAll ? 'There is nothing here.' : 'There is no gold here.');
        return;
      }

      const parts = [];
      if (gold > 0) parts.push(`${gold} gold${goldStacks > 1 ? ` (${goldStacks} piles)` : ''}`);
      if (itemsMoved > 0) parts.push(`${itemsMoved} item${itemsMoved === 1 ? '' : 's'}`);
      state.sendSystemMessage(`You loot ${parts.join(' and ')}. Purse: ${mob.gold ?? 0}.`);
    },
  });

  return () => {
    commands.unregister('loot');
  };
}
