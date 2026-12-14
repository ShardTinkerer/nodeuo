// Soulforge — Imbuing crafting station. ServUO `Items/Skill Items/
// Imbuing/Forge/SoulForge.cs`. We stamp `_soulforge: true` so the
// `[imbue` Soulforge-proximity gate (batch #18) finds it, and on
// double-click we just remind the player how to use Imbuing.

export default function buildSoulforge(api) {
  return {
    name: 'soulforge',
    onCreate(_world, item) {
      // Tag the instance so the imbue/unravel commands' 2-tile range
      // check recognises it regardless of itemId fluctuation.
      item._soulforge = true;
      item.movable = false;
    },
    onUse(_world, item, user) {
      if (!user?.client) return;
      if (item.parent || item.map !== user.map || Math.max(Math.abs(user.x-item.x), Math.abs(user.y-item.y)) > 2) {
        user.client.sendSystemMessage?.('You must be within two tiles of the Soulforge.');
        return true;
      }
      api.systems?.questChains?.recordAction?.(user, 'use', 'soulforge');
      user.client.sendSystemMessage?.(
        'The Soulforge hums softly. Target an item to imbue.',
      );
      // Sentinel — game-scene re-emits this as `ui:imbuing:open`. The
      // client gump then asks the server for the IMBUE_ATTR list and
      // displays it for selection. Players still have access to the
      // raw `[imbue` / `[unravel` commands underneath.
      if (user.client.supportsNodeUO?.('ui.rich-gumps')) user.client.sendSystemMessage?.('@@OPEN_IMBUING_GUMP@@');
      else user.client.sendSystemMessage?.('Use [imbueattrs to browse attributes or [imbue for instructions.');
      return true;
    },
  };
}
