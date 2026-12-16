// Profile player-driven paths against unrelated world decorations.
import assert from 'node:assert/strict';
import { World } from '../../apps/server/src/world/world.js';
import { wornWeight, findMergeableStack } from '../../apps/server/src/world/items.js';
import { buildHandlers, spellbooks } from '../../apps/server/src/net/handlers.js';
import { Stage } from '../../apps/server/src/net/net-state.js';

import { syncRegistryHouseToMulti } from '../../apps/scripts/src/commands/housing/multi-house-bridge.js';

const world = new World();
const actor = world.createMobile({ name: 'Archivist' });
const empty = world.createMobile({ name: 'Unencumbered' });
const pack = world.createItem({ itemId: 0xe75, layer: 21, parent: actor.serial, gumpId: 0x3c });
const pouch = world.createItem({ itemId: 0xe76, parent: pack.serial, gumpId: 0x3c });
const unrelated = 120000;
for (let i = 0; i < unrelated; i++) {
  const serial = world.serial.allocItem();
  world.items.set(serial, { serial, itemId: 0x80, parent: null, x: i % 300, y: (i / 300) | 0 });
}
const book = world.createItem({ itemId: 0xefa, spellbook: true, parent: pack.serial });
let sent = 0;
const state = {
  stage: Stage.InWorld,
  mobile: actor,
  ctx: { world },
  send: () => {
    sent++;
  },
};
const open = buildHandlers()[0x12];
const request = Uint8Array.of(0x12, 0, 5, 0x43, 0);
const gold = { itemId: 0xeed, amount: 1 };
function profile(fn) {
  for (let i = 0; i < 4; i++) fn();
  const values = [];
  for (let i = 0; i < 9; i++) {
    const started = performance.now();
    for (let n = 0; n < 12; n++) fn();
    values.push((performance.now() - started) / 12);
  }
  return Number(values.sort((a, b) => a - b)[4].toFixed(5));
}
const ms = {};
ms.openBook = profile(() => open(state, request));
assert.equal(sent, 112);
assert.ok(spellbooks.get(book.serial));
ms.emptyWeight = profile(() => assert.equal(wornWeight(world, empty.serial), 0));
ms.emptyStack = profile(() => assert.equal(findMergeableStack(world, pouch.serial, gold), null));
const teardown = [];
for (let run = 0; run < 5; run++) {
  const npc = world.createMobile({ name: 'Temporary' });
  const bag = world.createItem({ itemId: 0xe75, layer: 21, parent: npc.serial });
  const children = Array.from({ length: 32 }, () => world.createItem({ itemId: 0xeed, parent: bag.serial }));
  const started = performance.now();
  assert.equal(world.destroyMobile(npc.serial), true);
  teardown.push(performance.now() - started);
  for (const item of children) assert.ok(!world.items.has(item.serial));
}
ms.despawn = Number(teardown.sort((a, b) => a - b)[2].toFixed(5));
const parts = Array.from({ length: 32 }, (_, i) =>
  world.createItem({ itemId: 0x80, _multi: 100, _multiAnchor: i === 0, _multiInstance: 91, map: 1 }),
);
const house = { id: 5, map: 1, multiId: 100, multiInstance: 91, ownerSerial: actor.serial };
const sync = [];
for (let run = 0; run < 5; run++) {
  const started = performance.now();
  const acl = syncRegistryHouseToMulti({ world, houses: {} }, house);
  sync.push(performance.now() - started);
  assert.equal(acl.owner.serial, actor.serial);
  for (const part of parts) assert.equal(part._multiAcl, acl);
}
ms.houseAccess = Number(sync.sort((a, b) => a - b)[2].toFixed(5));
console.log(JSON.stringify({ unrelated, medianMs: ms }));
