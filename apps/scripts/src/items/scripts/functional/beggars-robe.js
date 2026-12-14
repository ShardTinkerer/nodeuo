// Only a successful equip counts. The handler sets parent and layer before
// dispatching onEquip, including when swapping an occupied outer torso.
export default function buildBeggarsRobe(api) {
  return {
    name: 'beggars-robe',
    onEquip(_world, item, player) {
      if (!player?.client || player.ghost || item.parent !== player.serial || item.layer !== 22
          || item.definitionId !== 'beggars-robe') return;
      const done = api.systems?.questChains?.recordAction?.(player, 'use', 'beggars-robe');
      if (done?.length) player.client.sendSystemMessage?.('You have donned the robe. Use [chain advance cloak-of-humility.');
    },
  };
}
