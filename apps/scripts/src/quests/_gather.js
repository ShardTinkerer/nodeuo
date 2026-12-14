import { findBackpack, packItems } from '../_inventory.js';
import { destroyItemBySerial } from '../_items.js';

// Authored "bring" objectives count actual backpack contents. Their progress
// may go down again before turn-in. Never infer an extracted objective from
// artwork alone (multiple definitions can share the same static).
export function gatherProgress(api, player, entry, def) {
  const takes = new Map();
  if (!def?.objectives?.some(obj => obj.kind === 'gather')) return takes;
  const items = findBackpack(api, player) ? [...packItems(api, player)] : [];
  for (const [index, obj] of def.objectives.entries()) {
    // Other imported objective kinds (e.g. delivery) have their own rules.
    if (obj.kind !== 'gather' || (def.extracted && !obj.definitionId)) continue;
    const template = api.templates?.get?.(obj.target) ?? api.itemTypes?.resolve?.(obj.target);
    const needed = obj.count ?? 1;
    let left = needed;
    for (const item of items) {
      if (item.accountBound || item.boundAccount || item.gumpId || item._trophyWeight) continue;
      const key = item.definitionId ?? item.tagId;
      const exactType = obj.definitionId && item.definitionId === obj.definitionId;
      if (item.blessed && !(item.questItem && exactType)) continue;
      const matches = exactType || key === obj.target || (template?.definitionId && template.definitionId === key)
        || (obj.target === 'iron-ore' && key === 'ore-iron')
        || (!def.extracted && !key && template && !item.script
          && item.itemId === (template.itemId ?? template.artId) && (item.hue ?? 0) === (template.hue ?? 0));
      if (!matches) continue;
      const taken = takes.get(item) ?? 0;
      const amount = Math.min(left, (item.amount ?? 1) - taken);
      if (amount <= 0) continue;
      takes.set(item, taken + amount);
      left -= amount;
      if (!left) break;
    }
    entry.progress[index] = needed - left;
  }
  return takes;
}

// Only pure imported ObtainObjective quests use this path. Other ML
// objectives have their own progress sources, including quest NPCs.
export function gatherMLProgress(api, player, entry, def = entry) {
  const objs = def?.objectives;
  if (!def?.extracted || entry.turnedIn || !objs?.length
    || !objs.every(o => o.type === 'collect' && o.definitionId)) return new Map();
  const temp = { progress: [] };
  const takes = gatherProgress(api, player, temp, {
    extracted: true,
    objectives: objs.map(o => ({ kind: 'gather', target: o.itemType, definitionId: o.definitionId, count: o.count })),
  });
  objs.forEach((o, i) => { entry.progress['collect:' + o.itemType] = temp.progress[i]; });
  entry.completed = objs.every((o, i) => temp.progress[i] >= (o.count ?? 1));
  if (entry.completed) entry.completedAt ??= Date.now();
  else delete entry.completedAt;
  return takes;
}

export function handInGathered(api, player, takes) {
  for (const [item, amount] of takes) {
    const remove = (item.amount ?? 1) === amount;
    if (remove) destroyItemBySerial(api, item);
    else item.amount -= amount;
    try {
      const update = remove ? api.protocol?.removeEntity?.(item.serial)
        : api.protocol?.containerContentUpdate?.(item, item.parent);
      if (update) player.client?.send?.(update);
    } catch { /* the next container snapshot is authoritative */ }
  }
}
