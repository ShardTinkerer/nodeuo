import { describe, expect, it } from 'vitest';
import registerCooking from '../../scripts/src/crafting/cooking.js';
import { buildItemStore } from '../../scripts/src/commands/crafting/craft.js';
import addons from '../../scripts/src/data/world/addons.json' with { type: 'json' };
import { buildFlourMill } from '../../scripts/src/items/scripts/functional/decorative-addons.js';
import { craft, getRecipe, registerRecipe, unregisterRecipe } from '../src/systems/crafting/index.js';
import { createItem } from '../src/world/items.js';
import { World } from '../src/world/world.js';

describe('flour mill and cooking compatibility', () => {
  it.each([
    ['flour-mill-east', [0x1925, 0x1926, 0x1928]],
    ['flour-mill-south', [0x1931, 0x1932, 0x1934]],
  ])('%s returns the flour consumed by the real Dough recipe', (name, workingGraphics) => {
    const world = new World();
    const anchor = { x: 41, y: 42, z: 7 };
    const baker = world.createMobile({ name: 'baker', body: 0x190, ...anchor, map: 1 });
    baker.skills = { 14: 1000 };
    const pack = createItem(world, { itemId: 0x0E75, parent: baker.serial, layer: 21, container: true });
    const wheat = createItem(world, { itemId: 0x1EBD, parent: pack.serial, amount: 2 });
    createItem(world, { itemId: 0x1F9D, parent: pack.serial });
    const parts = addons[name].components.map(({ id, dx, dy }) => {
      const part = createItem(world, { itemId: id, x: anchor.x + dx, y: anchor.y + dy, z: anchor.z, map: 1 });
      part._addonAnchor = anchor;
      return part;
    });
    const handles = [];
    const api = {
      world,
      items: { createItem, destroyItem: (active, serial) => active.destroyItem(serial) },
      lifecycle: {
        setTimeout(fn, delay) {
          handles.push({ fn, delay });
          return { unref() {} };
        },
      },
    };
    const mill = buildFlourMill(api);
    expect(mill.onUse(world, parts[1], baker)).toBe(true);
    expect(wheat.amount).toBe(1);
    expect(parts.map(part => part.itemId)).toEqual(workingGraphics);
    expect(handles.map(({ delay }) => delay)).toEqual([5000]);
    handles[0].fn();
    expect(parts.map(part => part.itemId)).toEqual(addons[name].components.map(({ id }) => id));
    const flour = [...world.items.values()].find(item => item.parent === pack.serial && item.name === 'Sack of Flour');
    expect(flour?.itemId).toBe(0x1039);

    const cleanup = registerCooking({ systems: { crafting: { getRecipe, registerRecipe, unregisterRecipe } } });
    try {
      const result = craft({ recipeId: 14002, crafter: baker, world, itemStore: buildItemStore(api) });
      expect(result).toMatchObject({ ok: true, item: { itemId: 0x103D } });
      expect(world.items.has(flour.serial)).toBe(false);
    } finally {
      cleanup();
    }
  });
});
