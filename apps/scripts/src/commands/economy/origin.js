// Player-visible provenance for newly crafted items. Standard target cursor
// and journal text work on every UO client; old items show an honest unknown.
import { itemBySerial } from '../../_entities.js';

function reachable(api, player, item) {
  if (!item || !player) return false;
  let outer = item;
  let parent = item.parent;
  for (let depth = 0; parent != null && depth < 12; depth++) {
    if (parent === player.serial) return true;
    const container = itemBySerial(api, parent);
    if (!container) return false;
    outer = container;
    parent = container.parent;
  }
  return parent == null && outer.map === player.map
    && Math.max(Math.abs(outer.x - player.x), Math.abs(outer.y - player.y)) <= 2;
}

export default function register(api) {
  if (!api.commands || !api.targeting?.request) return () => {};
  api.commands.register({ name: 'origin', access: 'Player',
    help: '[origin — inspect the recorded source of a nearby or carried item.',
    run(ctx) {
      const player = ctx.sender ?? ctx.state?.mobile;
      if (!player) return;
      ctx.state.sendSystemMessage?.('Target an item to inspect its origin.');
      api.targeting.request(ctx.state, (picked) => {
        const serial = Number(picked?.targetSerial ?? picked?.serial) >>> 0;
        if (!serial || picked?.cancelled) return;
        const item = itemBySerial(api, serial);
        if (!reachable(api, player, item)) {
          ctx.state.sendSystemMessage?.('That item is not within reach.');
          return;
        }
        if (item.craftedAt && item.crafterSerial) {
          const date = new Date(item.craftedAt);
          const time = Number.isFinite(date.getTime())
            ? date.toISOString().slice(0, 16).replace('T', ' ') : 'an unknown date';
          ctx.state.sendSystemMessage?.(
            `${item.name ?? 'Item'}: crafted by ${item.craftByName ?? item.crafter ?? 'an adventurer'} on ${time} UTC; quality ${item.quality ?? 'regular'}${item.craftRecipeId ? `; recipe ${item.craftRecipeId}` : ''}.`);
        } else if (item.originKind === 'loot' && item.originAt) {
          const date = new Date(item.originAt);
          const time = Number.isFinite(date.getTime())
            ? date.toISOString().slice(0, 16).replace('T', ' ') : 'an unknown date';
          ctx.state.sendSystemMessage?.(`${item.name ?? 'Item'}: loot from ${item.originSource ?? 'an unknown source'}${item.originTable ? ` (${item.originTable})` : ''}; created ${time} UTC.`);
        } else if (item._artifact) {
          ctx.state.sendSystemMessage?.(`${item.name ?? 'Item'}: artifact ${item._artifact}.`);
        } else {
          ctx.state.sendSystemMessage?.(`${item.name ?? 'Item'}: origin was not recorded for this item.`);
        }
      });
    },
  });
  return () => api.commands.unregister('origin');
}
