import { describe, expect, it } from 'vitest';
import { equipUpdate, personalLightLevel } from '@uo/protocol';
import buildLanternScript from '../../scripts/src/items/scripts/lights/lantern.js';
import { World } from '../src/world/world.js';
import { createItem } from '../src/world/items.js';

function equippedLantern(graphic) {
  const world = new World();
  const wearer = world.createMobile({ body: 605, x: 100, y: 100, map: 1 });
  const observer = world.createMobile({ body: 606, x: 101, y: 100, map: 1 });
  const packets = [];
  const observed = [];
  wearer.client = { send: bytes => packets.push(bytes) };
  observer.client = { send: bytes => observed.push(bytes) };
  world.markMobileOnline(wearer);
  world.markMobileOnline(observer);
  const item = createItem(world, { itemId: graphic, parent: wearer.serial, layer: 2, script: 'lantern' });
  const script = buildLanternScript({ world, protocol: { equipUpdate, personalLightLevel } });
  return { world, wearer, item, script, packets, observed };
}

describe('canonical lantern graphic states', () => {
  it.each([[0x0A25, 0x0A22], [0x0A18, 0x0A15], [0x4077, 0x0A22]])(
    'sends the correct equipped forms for base graphic %s', (unlit, lit) => {
      const { world, wearer, item, script, packets, observed } = equippedLantern(unlit);
      script.onCreate(world, item);

      script.onUse(world, item);
      expect(item.itemId).toBe(lit);
      expect(packets).toEqual([equipUpdate(item), personalLightLevel(wearer.serial, 11)]);
      expect(observed).toEqual([equipUpdate(item)]);

      script.onUse(world, item);
      expect(item.itemId).toBe(unlit);
      expect(packets.slice(2)).toEqual([equipUpdate(item), personalLightLevel(wearer.serial, 0)]);
      expect(observed[1]).toEqual(equipUpdate(item));
    },
  );

  it('repairs a saved reversed graphic and consumes the remaining fuel', () => {
    const { world, wearer, item, script, packets, observed } = equippedLantern(0x0A25);
    Object.assign(item, { _lit: true, _unlitId: 0x0A22, _burnRemainingMs: 1250 });

    script.onTick(world, item, 0.5);
    expect([item.itemId, item._unlitId, item._burnRemainingMs]).toEqual([0x0A22, 0x0A25, 750]);
    expect(packets).toEqual([equipUpdate(item)]);
    expect(observed).toEqual(packets);

    script.onTick(world, item, 0.75);
    expect([item.itemId, item._lit, item._burnRemainingMs]).toEqual([0x0A25, false, 0]);
    expect(packets.slice(1)).toEqual([equipUpdate(item), personalLightLevel(wearer.serial, 0)]);
    expect(observed[1]).toEqual(equipUpdate(item));
  });
});
