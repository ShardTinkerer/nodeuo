import { mobileIncoming, removeEntity } from '@uo/protocol';
import { containerChildren, createItem, destroyItem } from '../../world/items.js';
import { nearbyClients, MAX_UPDATE_RANGE } from '../../world/visibility.js';
import { isValidCreatorHair, isValidCreatorBeard } from './character-creation.js';
import { equipmentFor } from './equipment-visibility.js';
import { canQueryMobile } from './query-visibility.js';

// A three-byte response carries no style choices. Only a full reply can
// explicitly clear a slot or change its hue, even when the new hue is zero.
export function applyRaceAppearance(state, race, female, appearance) {
  const { world } = state.ctx;
  const mob = state.mobile;
  const removed = [];
  if (appearance) {
    const replace = (layer, id, hue, valid, sex) => {
      if (id && !valid(race, sex, id)) return;
      const old = [...containerChildren(world, mob.serial)].find((it) => it.layer === layer);
      // Preserve custom equipment and never destroy a container.
      if (
        old &&
        (old.container ||
          old._multiAnchor ||
          (old.amount ?? 1) !== 1 ||
          containerChildren(world, old.serial).next().value ||
          ![0, 1, 2].some((r) => valid(r, false, old.itemId) || valid(r, true, old.itemId)))
      )
        return;
      if (old && old.itemId === id) {
        old.hue = hue;
        return;
      }
      if (id)
        createItem(world, {
          itemId: id,
          hue,
          layer,
          movable: false,
          parent: mob.serial,
          x: mob.x,
          y: mob.y,
          z: mob.z,
          map: mob.map,
        });
      if (old) {
        destroyItem(world, old.serial);
        removed.push(removeEntity(old.serial));
      }
    };
    replace(11, appearance.hairId, appearance.hairHue, isValidCreatorHair, female);
    replace(
      16,
      appearance.beardId,
      appearance.beardHue,
      isValidCreatorBeard,
      female && !mob.allowFemaleBeard,
    );
  }
  const incoming = mobileIncoming({ ...mob, equipment: equipmentFor(world, mob) });
  const refresh = (client) => {
    for (const packet of removed) client.send(packet);
    client.send(incoming);
  };
  refresh(state);
  for (const viewer of nearbyClients(world, mob, mob, MAX_UPDATE_RANGE)) {
    if (canQueryMobile(viewer.client, mob)) refresh(viewer.client);
  }
}
