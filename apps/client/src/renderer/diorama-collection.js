// Art mappings are independent of the shard's item name and serial.
import { matchCollection } from './diorama-collection-ids.js';
export { dropProfile } from './diorama-collection-ids.js';

import { rig } from './diorama-craft.js';
import { anatomy } from './diorama-anatomy.js';
import { crafter } from './diorama-collection-craft.js';
import { drawKeepsake } from './diorama-collection-life.js';
import { drawMarket } from './diorama-collection-market.js';
import { drawTown } from './diorama-collection-town.js';
import { drawCurio } from './diorama-collection-curios.js';
import { drawDistrictItem } from './diorama-district.js';

const makers = new Map();
for (const [make, group] of [
  [drawKeepsake, 'bird bug bust dragon figure fish frog jelly quad seahorse shrimp snake spectre'],
  [
    drawMarket,
    'bacon bag banana berries burger cane drumstick eggs fruit herbs jug kettle loaf mug mushroom pan pie plate roast root rose sac seed setting sushi sweet vase vials wafer',
  ],
  [
    drawTown,
    'altar beacon beekeeper bell blacktile boat cage carriage chair chest clock desk dummy easel fizzle fountain frame hazard house lights machine mat memorial planet screen shrub sigil standard target timer totem',
  ],
  [
    drawCurio,
    'antique badge balance beads board book bundle cards coil coral cord crystal cushion essence eye feather fold greaves hand heart hide hook horn ink key lute marbles mask musicbox orb paint pawn pipe plane pool powder rock rod saddle scope scroll shell silk specimen star switch token tool web wreath yarn',
  ],
])
  for (const profile of group.split(' ')) makers.set(profile, make);

export function drawKnownDrop(g, o, near) {
  const shape = matchCollection(o);
  if (!shape) return false;
  if (shape === 'district') {
    // The district renderer also resolves aliases. Its callback may dispatch
    // individual items only, never the district dispatcher itself.
    const placed = !o.name && o.exhibit === 'district' ? { ...o, unnamed: true } : o;
    return drawDistrictItem(g, placed, near, drawArticle);
  }
  return drawArticle(g, o, near, shape);
}

function drawArticle(g, o, near, shape = matchCollection(o)) {
  const make = makers.get(shape);
  if (!make) return false;
  const start = g.count;
  const angle = /east|_ea$/.test(o.name ?? '') ? Math.PI / 2 : 0;
  const detailed = near && start < 175000;
  const model = (detailed ? anatomy : rig)(g, o.x, o.y + 0.008, o.z, angle);
  make(crafter(model, o, detailed), shape);
  return g.count > start;
}
