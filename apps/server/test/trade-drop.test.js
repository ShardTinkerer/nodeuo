// Trade drag-and-drop test — covers dropping an item into a trade container,
// partner visibility, accept-flag reset, and commit transferring items
// into the partner's inventory.

import { describe, it, expect, beforeEach } from 'vitest';
import { PacketWriter } from '@uo/protocol';
import { buildHandlers, trade } from '../src/net/handlers.js';
import { Stage } from '../src/net/net-state.js';
import { World } from '../src/world/world.js';
import { createItem } from '../src/world/items.js';
import { getItemScript, registerItemScript, unregisterItemScript } from '../src/world/item-scripts.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import { createWorldOpsApi } from '../src/world/ops-api.js';
import { createWorldQueryApi } from '../src/world/query-api.js';
import { buildSpellSchemaCodexScript } from '../../scripts/src/items/scripts/functional/spell-schema.js';

function fakeState(world, mobile, id) {
  const sent = [];
  return {
    id, stage: Stage.InWorld, mobile,
    heldItem: null,
    openContainers: new Set(),
    ctx: { world, config: { logPackets: false } },
    send(b) { sent.push(b); },
    sendSystemMessage(_msg) {},
    sentPackets: sent,
  };
}

function dropPacket(serial, x, y, z, container) {
  const w = new PacketWriter(14);
  w.writeU8(0x08);
  w.writeU32(serial);
  w.writeU16(x);
  w.writeU16(y);
  w.writeI8(z);
  w.writeU8(0);
  w.writeU32(container);
  return w.bytes();
}

function pickupPacket(serial, amount = 1) {
  const w = new PacketWriter(7);
  w.writeU8(0x07);
  w.writeU32(serial);
  w.writeU16(amount);
  return w.bytes();
}

describe('trade drag-and-drop', () => {
  /** @type {World} */ let world;
  /** @type {ReturnType<typeof buildHandlers>} */ let handlers;
  let a, b, session, apple;

  beforeEach(() => {
    world = new World();
    handlers = buildHandlers();
    const mobA = world.createMobile({ name: 'Alice', x: 100, y: 100, z: 0, map: 1 });
    const mobB = world.createMobile({ name: 'Bob',   x: 101, y: 100, z: 0, map: 1 });
    a = fakeState(world, mobA, 1);
    b = fakeState(world, mobB, 2);
    session = trade.open(a, b);
    // Alice has an apple in her backpack (parent = her mobile serial).
    apple = createItem(world, {
      itemId: 0x09D0, x: 0, y: 0, z: 0, map: 0, parent: mobA.serial, movable: true,
    });
    // Pre-pickup the apple.
    a.heldItem = apple;
    apple.parent = mobA.serial; // still in inventory — handlePickUp would set this
  });

  it('drops an item into the trade container, notifies both sides, resets accept', () => {
    session.acceptedA = true;
    session.acceptedB = true;
    handlers[0x08](a, dropPacket(apple.serial, 20, 30, 0, session.containerA));
    expect(apple.parent).toBe(session.containerA);
    expect(session.itemsA.has(apple.serial)).toBe(true);
    expect(session.acceptedA).toBe(false);
    expect(session.acceptedB).toBe(false);
    // Alice: dropAck + 0x25 + tradeCheck reset
    const aHasUpdate = a.sentPackets.some((p) => p[0] === 0x25);
    const bHasUpdate = b.sentPackets.some((p) => p[0] === 0x25);
    expect(aHasUpdate).toBe(true);
    expect(bHasUpdate).toBe(true);
  });

  it('rejects Alice dropping into Bob\'s side', () => {
    handlers[0x08](a, dropPacket(apple.serial, 20, 30, 0, session.containerB));
    expect(apple.parent).toBe(null); // bounced to feet
    expect(session.itemsA.has(apple.serial)).toBe(false);
    expect(session.itemsB.has(apple.serial)).toBe(false);
  });

  it('returns an account-bound item to Alice instead of exposing it in trade', () => {
    const pack = createItem(world, {
      itemId: 0x0E75, x: 0, y: 0, z: 0, map: 1,
      parent: a.mobile.serial, layer: 21, gumpId: 0x003C,
    });
    apple.accountBound = true;
    apple.boundAccount = 'alice';
    handlers[0x08](a, dropPacket(apple.serial, 20, 30, 0, session.containerA));
    expect(apple.parent).toBe(pack.serial);
    expect(a.heldItem).toBeNull();
    expect(session.itemsA.has(apple.serial)).toBe(false);
  });

  it('commit transfers Alice\'s items into Bob\'s inventory', () => {
    handlers[0x08](a, dropPacket(apple.serial, 10, 10, 0, session.containerA));
    expect(session.itemsA.has(apple.serial)).toBe(true);
    trade.commit(session);
    expect(apple.parent).toBe(b.mobile.serial);
    expect(session.itemsA.size).toBe(0);
  });

  it('exchanges the original schema scroll for gold and keeps individual copies in the buyer pack', () => {
    const pack = owner => createItem(world, {
      itemId: 0x0e75, parent: owner.serial, layer: 21, gumpId: 0x003c, x: 0, y: 0, z: 0,
    });
    const alicePack = pack(a.mobile);
    const bobPack = pack(b.mobile);
    const schema = {
      itemId: 0x1f2d, hue: 0x0481, script: 'custom-spell-scroll', definitionId: 'custom-spell-scroll',
      name: 'Schema Scroll: Moon Tide', customSpellId: 61001, stackable: false, x: 0, y: 0, z: 0,
    };
    const scroll = createItem(world, { ...schema, parent: a.mobile.serial });
    const other = createItem(world, { ...schema, customSpellId: 61002, parent: bobPack.serial });
    const payment = createItem(world, { itemId: 0x0eed, amount: 250, parent: b.mobile.serial, x: 0, y: 0, z: 0 });
    a.heldItem = scroll;
    b.heldItem = payment;
    handlers[0x08](a, dropPacket(scroll.serial, 12, 12, 0, session.containerA));
    handlers[0x08](b, dropPacket(payment.serial, 12, 12, 0, session.containerB));
    expect(trade.commit(session)).toBe(true);
    expect(payment).toMatchObject({ amount: 250, parent: alicePack.serial });
    expect(scroll).toMatchObject({ ...schema, amount: 1, parent: bobPack.serial });
    expect(b.sentPackets.some(p => p[0] === 0x25
      && Buffer.from(p).readUInt32BE(1) === scroll.serial
      && Buffer.from(p).readUInt32BE(15) === bobPack.serial)).toBe(true);
    b.openContainers.add(bobPack.serial);
    handlers[0x07](b, pickupPacket(scroll.serial));
    expect(b.heldItem).toBe(scroll);
    handlers[0x08](b, dropPacket(scroll.serial, 15, 15, 0, other.serial));
    expect(b.heldItem).toBeNull();
    expect(scroll.parent).toBe(bobPack.serial);
    expect(other.amount).toBe(1);
    expect(world.items.get(scroll.serial)?.customSpellId).toBe(61001);
    expect(world.items.get(other.serial)?.customSpellId).toBe(61002);
  });

  it('handles a normal backpack pickup and drop on the codex, returning duplicates to the pack', () => {
    const api = {
      world, game: createScriptGameApi({ world, query: createWorldQueryApi(world), ops: createWorldOpsApi(world) }),
      spellComposer: { getPublished: spellId => ({ spellId, name: 'Moon Tide' }) },
    };
    const previous = getItemScript('spell-schema-codex');
    registerItemScript(buildSpellSchemaCodexScript(api));
    try {
      b.mobile.client = b;
      b.accountName = 'bob';
      const pack = createItem(world, { itemId: 0x0e75, parent: b.mobile.serial, layer: 21, gumpId: 0x003c });
      b.openContainers.add(pack.serial);
      const codex = createItem(world, { itemId: 0x0ff0, script: 'spell-schema-codex', parent: pack.serial });
      const dropScroll = () => {
        const scroll = createItem(world, { itemId: 0x1f2d, script: 'custom-spell-scroll',
          customSpellId: 61001, stackable: false, parent: pack.serial });
        handlers[0x07](b, pickupPacket(scroll.serial));
        expect(b.heldItem).toBe(scroll);
        handlers[0x08](b, dropPacket(scroll.serial, 12, 12, 0, codex.serial));
        expect(b.heldItem).toBeNull();
        return scroll;
      };
      expect(world.items.has(dropScroll().serial)).toBe(false);
      expect(codex.schemaSpells).toEqual([61001]);
      const duplicate = dropScroll();
      expect(world.items.get(duplicate.serial)?.parent).toBe(pack.serial);
      expect(codex.schemaSpells).toEqual([61001]);
      expect(codex.boundAccount).toBe('bob');
    } finally {
      unregisterItemScript('spell-schema-codex');
      if (previous) registerItemScript(previous);
    }
  });

  it('does not allow a bound codex to leave the account inside another bag', () => {
    const pack = createItem(world, { itemId: 0x0e75, parent: a.mobile.serial, layer: 21, gumpId: 0x003c });
    const bag = createItem(world, { itemId: 0x0e76, parent: a.mobile.serial, gumpId: 0x003c });
    createItem(world, { itemId: 0x0ff0, accountBound: true, boundAccount: 'alice', parent: bag.serial });
    a.heldItem = bag;
    handlers[0x08](a, dropPacket(bag.serial, 12, 12, 0, session.containerA));
    expect(bag.parent).toBe(pack.serial);
    expect(session.itemsA.size).toBe(0);
    expect(a.heldItem).toBeNull();
  });

  it('cancel returns Alice\'s items back to her', () => {
    handlers[0x08](a, dropPacket(apple.serial, 10, 10, 0, session.containerA));
    trade.cancel(session);
    expect(apple.parent).toBe(a.mobile.serial);
  });

  it('picking an item back out of the trade container resets accept', () => {
    handlers[0x08](a, dropPacket(apple.serial, 10, 10, 0, session.containerA));
    session.acceptedA = true;
    session.acceptedB = true;
    // Now Alice picks it back.
    handlers[0x07](a, pickupPacket(apple.serial));
    expect(session.itemsA.has(apple.serial)).toBe(false);
    expect(session.acceptedA).toBe(false);
    expect(session.acceptedB).toBe(false);
    expect(a.heldItem).toBe(apple);
  });
});
