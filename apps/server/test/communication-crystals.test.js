import { afterEach, describe, expect, it } from 'vitest';
import { buildTargetResponse, buildUseReq } from '../../client/src/net/outgoing.js';
import buildCommunicationCrystal from '../../scripts/src/items/scripts/functional/communication-crystals.js';
import registerFunctionalItems from '../../scripts/src/items/definitions/functional.js';
import { containerContentUpdate, worldItemSA } from '../../../packages/protocol/src/packets/index.js';
import { buildHandlers, targeting } from '../src/net/handlers.js';
import { Stage } from '../src/net/net-state.js';
import { dispatchItemEvent, registerItemScript, unregisterItemScript } from '../src/world/item-scripts.js';
import { createItem } from '../src/world/items.js';
import { World } from '../src/world/world.js';

describe('communication crystal graphic updates', () => {
  afterEach(() => unregisterItemScript('communication-crystal'));

  it.each([
    ['broadcast-crystal', 0x1ecd, false, true],
    ['receiver-crystal', 0x1ed1, false, true],
    ['broadcast-crystal', 0x1ecd, true, true],
    ['receiver-crystal', 0x1ed1, true, true],
    ['broadcast-crystal', 0x1ecd, false, false],
    ['receiver-crystal', 0x1ed1, false, false],
  ])('updates %s to graphic %i, inPack=%s, movable=%s', (tagId, litId, inPack, movable) => {
    const world = new World();
    const location = { x: 1500, y: 1610, z: 10, map: 0 };
    const mobile = world.createMobile(location);
    const observer = world.createMobile({ ...location, x: location.x + 1 });
    const remote = world.createMobile({ ...location, map: 1 });
    const sent = [], seen = [], unseen = [];
    const state = {
      stage: Stage.InWorld, mobile, id: 1, ctx: { world, config: { logPackets: false } },
      send: packet => sent.push(packet),
    };
    mobile.client = state;
    observer.client = { send: packet => seen.push(packet) };
    remote.client = { send: packet => unseen.push(packet) };
    registerItemScript(buildCommunicationCrystal({ world, targeting, protocol: { worldItemSA, containerContentUpdate } }));

    const definitions = new Map();
    registerFunctionalItems({ catalog: { items: { registerItem: definition => definitions.set(definition.tagId, definition) } } });
    const definition = definitions.get(tagId);
    const backpack = createItem(world, { itemId: 0xe75, parent: mobile.serial, layer: 21, container: true });
    const item = createItem(world, {
      ...definition, ...location, itemId: definition.id, movable,
      parent: inPack ? backpack.serial : null, gridX: 59, gridY: 73,
    });
    dispatchItemEvent(world, item, 'onCreate');
    expect(item.itemId).toBe(0x1ed0);
    const handlers = buildHandlers();

    for (const [active, itemId] of [[true, litId], [false, 0x1ed0]]) {
      sent.length = 0;
      seen.length = 0;
      handlers[0x06](state, buildUseReq(item.serial));
      expect(sent.map(packet => packet[0])).toEqual([0x6c]);
      const cursorId = Buffer.from(sent[0]).readUInt32BE(2);
      handlers[0x6c](state, buildTargetResponse({
        cursorType: 0, cursorId, serial: item.serial,
        x: item.x, y: item.y, z: item.z, graphic: item.itemId,
      }));

      expect(item.crystalActive).toBe(active);
      expect(item.itemId).toBe(itemId);
      expect(sent).toHaveLength(2);
      if (inPack) {
        expect(sent[1]).toEqual(containerContentUpdate({
          serial: item.serial, itemId, hue: 0, gridX: 59, gridY: 73, amount: 1,
        }, backpack.serial));
        expect(seen).toEqual([]);
      } else {
        expect(sent[1]).toEqual(worldItemSA({
          ...location, serial: item.serial, itemId, hue: 0, flags: movable ? 0x20 : 0,
        }));
        expect(seen).toEqual([sent[1]]);
      }
      expect(unseen).toEqual([]);
    }
  });
});
