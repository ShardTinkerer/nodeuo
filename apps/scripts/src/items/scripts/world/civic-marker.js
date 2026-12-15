import { visitGallery } from '../../../commands/system/living-world.js';
import { visitFestival } from '../../../commands/system/civic-life.js';
import { itemBySerial } from '../../../_entities.js';

export default function buildCivicMarker(api) {
  return {
    name: 'civic-marker',
    onUse(world, item, actor) {
      if (actor?.client && itemBySerial(world, item.serial) === item) {
        if (/^(venue|memorial):/.test(item._fairSet)) visitGallery(api, actor.client, item.serial);
        else visitFestival(api, actor.client, item);
      }
      return true;
    },
  };
}
