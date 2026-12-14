import assert from 'node:assert/strict';
import { test } from 'vitest';
import { World } from '../src/world/world.js';
import { createItem } from '../src/world/items.js';
import { NetState } from '../src/net/net-state.js';
import * as addons from '../src/systems/housing/addons.js';
import registerAddons from '../../scripts/src/systems/addons.js';
import buildAddonDeed from '../../scripts/src/items/scripts/housing/addon-deed.js';
import { removeEntity, worldItemSA } from '../../../packages/protocol/src/packets/items.js';

const south = [[0x129f, 0, 0], [0x12a0, 0, -1], [0x12a1, -1, 0]];
const east = [[0x139e, 0, 0], [0x139f, -1, 0], [0x13a0, 0, -1]];
const anchor = { x: 1518, y: 1613, z: 10, map: 0 };

function fixture(operate) {
  const world = new World();
  const definitions = new Map();
  const undo = registerAddons({
    systems: { addons },
    catalog: { items: { registerItem: definition => definitions.set(definition.tagId, definition) } },
  });
  try {
    const owner = world.createMobile({ x: 1515, y: 1612, z: 10, map: 0, body: 400 });
    owner.client = { send() {}, sendSystemMessage() {} };
    owner.direction = 2;
    const packets = [];
    let select;
    const deedScript = buildAddonDeed({
      world,
      systems: { addons },
      gumps: { send(_client, gump, reply) { select = { gump, reply }; } },
      targeting: { request(_client, reply) { reply(anchor); } },
      protocol: {
        worldItemSA(item) {
          const packet = worldItemSA(item);
          packets.push(packet);
          return packet;
        },
        removeEntity,
      },
    });
    const definition = definitions.get('stone-statue-deed');
    const place = (choices, facing) => {
      const deed = createItem(world, { itemId: definition.id, parent: owner.serial, ...choices });
      assert(deedScript.onUse(world, deed, owner));
      if (facing) {
        assert.deepEqual(select.gump.texts, ['Choose a facing:', 'South', 'East']);
        select.reply({ buttonId: facing === 'south' ? 1 : 2 });
      } else assert.equal(select, undefined);
      assert.equal(world.items.has(deed.serial), false);
      return [...world.items.values()].filter(item => item._addon);
    };
    operate({ world, definition, place, packets });
  } finally {
    undo();
  }
}

function verify(parts, expected, packets, name) {
  assert.deepEqual(parts.map(item => [item.itemId, item.x - anchor.x, item.y - anchor.y]), expected);
  assert(parts.every(item => item.z === anchor.z && item.map === anchor.map && item.movable === false));
  assert.equal(new Set(parts.map(item => [item.x, item.y, item.z].join('/'))).size, 3);
  const fixedPackets = parts.map(item => NetState.prototype.packetForItem.call({}, item));
  assert.equal(packets.length, 3);
  assert(parts.every((item, i) => item._addon === name && packets[i][0] === 0xf3 && fixedPackets[i][0] === 0xf3));
}

for (const [facing, components] of [['south', south], ['east', east]]) {
  test('stone statue deed mounts one native ' + facing + ' assembly and redeeds it', () => {
    fixture(({ world, definition, place, packets }) => {
      assert.equal(definition.script, 'addon-deed');
      assert.equal(definition.addonName, undefined);
      assert.deepEqual(definition.addonNames, { south: 'stone-statue-south', east: 'stone-statue-east' });
      const name = definition.addonNames[facing];
      const parts = place({ addonNames: definition.addonNames }, facing);
      verify(parts, components, packets, name);
      assert.deepEqual(addons.redeedAddon(world, anchor), { deed: 'addon-deed', addonName: name });
      assert(parts.every(item => !world.items.has(item.serial)));
    });
  });
}

test('a legacy saved single-name statue deed places its complete south assembly', () => {
  fixture(({ world, place, packets }) => {
    const parts = place({ addonName: 'stone-statue' });
    verify(parts, south, packets, 'stone-statue');
    assert.deepEqual(addons.redeedAddon(world, anchor), { deed: 'addon-deed', addonName: 'stone-statue' });
  });
});
