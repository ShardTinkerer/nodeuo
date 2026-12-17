import { createItem } from '../_items.js';

// BaseReward(Type, object name) often supplies a cliloc in the second
// argument. The extractor calls both quantities and labels "qty".
export function rewardAmount(qty) {
  return Number.isSafeInteger(qty) && qty > 0 && qty <= 60_000 ? qty : 1;
}

// RewardBag.cs defines 1/2/3/4 rolls. Use ordinary local equipment
// definitions and the shard's magic property roller.
const BAG_COUNTS = new Map([
  ['blessed-bag-of-rewards', 2],
  ['SmallTrinketBag', 1], ['TrinketBag', 2], ['TreasureBag', 3], ['LargeTreasureBag', 4], ['RewardBox', 6],
]);
const POOLS = [
  ['leather-cap', 'studded-tunic', 'plate-arms', 'ringmail-gloves'],
  ['bow', 'crossbow', 'heavy-crossbow', 'composite-bow'],
  ['katana', 'broadsword', 'mace', 'spear'],
  ['GoldRing', 'SilverRing', 'GoldBracelet', 'SilverBracelet'],
];
const sample = list => list[Math.floor(Math.random() * list.length)];

// Both quest engines keep a transaction list. Track every child too, so a
// rejected reward can be rolled back in reverse order without orphaned loot.
export function giveQuestReward(api, player, data, delivered) {
  const count = BAG_COUNTS.get(data.definitionId) ?? 0;
  if (count) data = { ...data, container: true, gumpId: data.definitionId === 'RewardBox' ? 0x43 : 0x003D, amount: 1 };
  const reward = api.game.mobile.giveItem(player, data, { randomGrid: true });
  if (!reward) throw new Error('unavailable quest reward');
  delivered.push(reward);
  for (let i = 0; i < count; i++) {
    const key = sample(sample(POOLS));
    const tpl = api.templates?.get?.(key) ?? api.itemTypes?.resolve?.(key);
    if (!tpl) throw new Error('missing reward bag template');
    const props = api.loot?.rollMagicProperties?.({ count: 1 + Math.floor(Math.random() * 5), group: 'AosAttribute' }) ?? [];
    const x = 56 + 22 * (i % 2), y = 44 + 19 * Math.floor(i / 2);
    const child = createItem(api, {
      definitionId: tpl.definitionId ?? key, itemId: tpl.itemId ?? tpl.artId, contentDef: tpl,
      name: tpl.label ?? tpl.name, parent: reward.serial, map: reward.map,
      x, y, gridX: x, gridY: y, gridLocation: i, _magicProps: props.map(p => ({ ...p, kind: 'attr' })),
    });
    if (!child) throw new Error('cannot fill reward bag');
    delivered.push(child);
  }
}
