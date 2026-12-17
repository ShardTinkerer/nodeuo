import { afterEach, describe, expect, it, vi } from 'vitest';
import { PacketWriter, tradeCheck } from '@uo/protocol';
import { buildHandlers, combat, trade } from '../src/net/handlers.js';
import { Stage } from '../src/net/net-state.js';
import { PartyRegistry } from '../src/party.js';
import { World } from '../src/world/world.js';
import * as corpse from '../src/corpse.js';
import { createItem, setItemParent } from '../src/world/items.js';

function setup() {
  const world = new World();
  const partyRegistry = new PartyRegistry(world);
  const handlers = buildHandlers();
  const player = (name) => {
    const mobile = world.createMobile({ name, x: 100, y: 100, z: 0, map: 1 });
    const pack = createItem(world, { itemId: 0xe75, layer: 21, parent: mobile.serial, gumpId: 0x3c });
    mobile.client = {
      mobile, pack, stage: Stage.InWorld, send: vi.fn(), sendSystemMessage: vi.fn(),
      ctx: { world, partyRegistry, config: {} }, openContainers: new Set([pack.serial]),
    };
    return mobile.client;
  };
  const a = player('Alice'), b = player('Bob');
  const offer = (session) => {
    const bag = createItem(world, { itemId: 0xe75, gumpId: 0x3c, parent: a.mobile.serial });
    a.heldItem = bag;
    const pkt = new PacketWriter(15);
    pkt.writeU8(8); pkt.writeU32(bag.serial); pkt.writeU16(3); pkt.writeU16(7);
    pkt.writeI8(0); pkt.writeU8(0); pkt.writeU32(session.containerA);
    handlers[8](a, pkt.bytes());
    return bag;
  };
  const check = (session) => handlers[0x6f](a, tradeCheck({
    containerSerial: session.containerA, first: true, second: false,
  }));
  return { world, partyRegistry, handlers, player, a, b, offer, check };
}

afterEach(() => {
  for (const session of new Set(trade._byContainer.values())) trade.cancel(session);
});

describe('secure trade lifecycle', () => {
  it('cancels a fatal trade before processing corpse loot and preserves the other offer', () => {
    const { world, a, b, offer } = setup();
    world._corpse = corpse;
    a.mobile.hp = 1;
    a.mobile.isPlayer = true;
    const session = trade.open(a, b);
    const bag = offer(session);
    const payment = createItem(world, { itemId: 0xeed, amount: 10, parent: session.containerB });
    session.itemsB.add(payment.serial);
    combat.damage(world, a.mobile, 50);
    expect(session.active).toBe(false);
    expect(a.mobile.ghost).toBe(true);
    expect(world.items.get(bag.parent)?.itemId).toBe(0x2006);
    expect(payment.parent).toBe(b.pack.serial);
  });

  it('cancels on a facet change before accepting a check, then permits a clean retry', () => {
    const { a, b, offer, check } = setup();
    const session = trade.open(a, b);
    const bag = offer(session);
    b.mobile.map = 2;
    check(session);
    expect(session.active).toBe(false);
    expect(bag.parent).toBe(a.pack.serial);
    expect(b.openContainers.has(session.containerA)).toBe(false);
    b.mobile.map = 1;
    const retry = trade.open(a, b);
    expect(retry).not.toBe(session);
    check(session);
    expect(retry.acceptedA).toBe(false);
  });

  it('returns items to the original owner after a character swap or stale connection', () => {
    const { a, b, offer, player } = setup();
    const session = trade.open(a, b);
    const bag = offer(session);
    a.mobile = player('Carol').mobile;
    expect(trade.commit(session)).toBe(false);
    expect(bag.parent).toBe(a.pack.serial);
    expect(trade.cancel(session)).toBe(false);
  });

  it('does not pull an already moved item back from its new owner when cancelling', () => {
    const { world, a, b, offer, player } = setup();
    const session = trade.open(a, b);
    const bag = offer(session);
    const other = player('Carol');
    setItemParent(world, bag, other.pack.serial);
    expect(trade.commit(session)).toBe(false);
    expect(bag.parent).toBe(other.pack.serial);
  });

  it('requires removing an offered bag before changing the contents of an accepted offer', () => {
    const { world, a, b, handlers, offer } = setup();
    const session = trade.open(a, b);
    const bag = offer(session);
    const jewel = createItem(world, { itemId: 0xf13, parent: bag.serial, movable: true });
    a.openContainers.add(bag.serial);
    session.acceptedB = true;
    const pkt = new PacketWriter(7);
    pkt.writeU8(7); pkt.writeU32(jewel.serial); pkt.writeU16(1);
    handlers[7](a, pkt.bytes());
    expect(jewel.parent).toBe(bag.serial);
    expect(a.heldItem).toBeNull();
  });

  it('rejects a dead player, a closed connection and a replaced client before opening a trade', () => {
    const { a, b } = setup();
    b.mobile.ghost = true;
    expect(trade.open(a, b)).toBeNull();
    b.mobile.ghost = false;
    b._closed = true;
    expect(trade.open(a, b)).toBeNull();
    b._closed = false;
    b.mobile.client = {};
    expect(trade.open(a, b)).toBeNull();
  });
});

describe('party lifecycle', () => {
  it('uses the live party for the friendly-fire exemption and revokes it on departure', () => {
    const { world, a, b, partyRegistry: parties } = setup();
    a.mobile.hp = b.mobile.hp = 100;
    a.mobile.youngOptOut = b.mobile.youngOptOut = true;
    b.mobile.notoriety = 1;
    parties.invite(a.mobile.serial, b.mobile.serial);
    parties.accept(b.mobile.serial, a.mobile.serial);
    combat.damage(world, b.mobile, 3, a.mobile);
    expect(b.mobile.hp).toBeLessThan(100);
    expect(a.mobile.criminalUntil ?? 0).toBe(0);
    parties.leave(b.mobile.serial);
    combat.damage(world, b.mobile, 3, a.mobile);
    expect(a.mobile.criminalUntil).toBeGreaterThan(Date.now());
  });

  it('checks membership before a leader can remove another player via the classic packet', () => {
    const { a, b, player, handlers, partyRegistry: parties } = setup();
    const c = player('Carol'), d = player('Dan');
    for (const [leader, member] of [[a, b], [c, d]]) {
      parties.invite(leader.mobile.serial, member.mobile.serial);
      parties.accept(member.mobile.serial, leader.mobile.serial);
    }
    const remove = (member) => {
      const pkt = new PacketWriter(10);
      pkt.writeU8(0xbf); pkt.writeU16(10); pkt.writeU16(6); pkt.writeU8(2); pkt.writeU32(member.mobile.serial);
      handlers[0xbf](a, pkt.bytes());
    };
    remove(d);
    expect(parties.partyOf(d.mobile.serial)?.leader).toBe(c.mobile.serial);
    remove(b);
    expect(parties.partyOf(b.mobile.serial)).toBeNull();
  });

  it('releases the provisional party after a decline and ignores a repeated decline', () => {
    const { a, b, partyRegistry: parties } = setup();
    parties.invite(a.mobile.serial, b.mobile.serial);
    parties.decline(b.mobile.serial, a.mobile.serial);
    parties.decline(b.mobile.serial, a.mobile.serial);
    expect(parties.byId.size).toBe(0);
    expect(a.sendSystemMessage).toHaveBeenCalledTimes(1);
  });
});
