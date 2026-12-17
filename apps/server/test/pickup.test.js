// Unit test for the pickup/drop (0x07 / 0x08) handlers.
//
// We don't spin up a WebSocket for this — instead we construct a fake
// NetState-like object with just the fields handlers use and invoke them
// synchronously with hand-built packets.

import { describe, it, expect, beforeEach } from 'vitest';
import {
  PacketWriter,
  frameIncoming,
} from '@uo/protocol';

import { PartyRegistry } from '../src/party.js';
import { killMobile, canLootCorpse, canCarryLoot, carveCorpse } from '../src/corpse.js';
import { recordDamage } from '../src/world/damage-tracking.js';
import { snapshotWorld, restoreWorld } from '../src/world/persistence.js';
import { buildHandlers } from '../src/net/handlers.js';
import { Stage } from '../src/net/net-state.js';
import { World } from '../src/world/world.js';
import { createItem } from '../src/world/items.js';

function fakeState(world, mobile) {
  const sent = [];
  return {
    stage: Stage.InWorld,
    mobile,
    heldItem: null,
    openContainers: new Set(),
    id: 1,
    ctx: { world, config: { logPackets: false }, commands: null, handlers: null },
    accountName: 'tester',
    send(bytes) { sent.push(bytes); },
    sentPackets: sent,
  };
}

function pickupPacket(serial, amount = 1) {
  const w = new PacketWriter(7);
  w.writeU8(0x07);
  w.writeU32(serial);
  w.writeU16(amount);
  return w.bytes();
}

function dropPacket(serial, x, y, z, container = 0xFFFFFFFF) {
  const w = new PacketWriter(14);
  w.writeU8(0x08);
  w.writeU32(serial);
  w.writeU16(x);
  w.writeU16(y);
  w.writeI8(z);
  w.writeU8(0);           // grid location
  w.writeU32(container);  // 0xFFFFFFFF = ground
  return w.bytes();
}

function dropPacketOld(serial, x, y, z, container = 0xFFFFFFFF) {
  const w = new PacketWriter(14);
  w.writeU8(0x08);
  w.writeU32(serial);
  w.writeU16(x);
  w.writeU16(y);
  w.writeI8(z);
  w.writeU32(container);  // no grid location before 6.0.1.7
  return w.bytes();
}

describe('pickup/drop handlers', () => {
  /** @type {World} */ let world;
  /** @type {ReturnType<typeof fakeState>} */ let state;
  /** @type {ReturnType<typeof createItem>} */ let torch;

  beforeEach(() => {
    world = new World();
    const mob = world.createMobile({ x: 100, y: 100, z: 0, map: 1 });
    state = fakeState(world, mob);
    torch = createItem(world, { itemId: 0x0a0f, x: 101, y: 100, z: 0, map: 1 });
  });

  it('checks private recovery for a nested bag against the current party and its consent', () => {
    const member = world.createMobile({ x:100, y:100, z:0, map:1 });
    member.isPlayer = true;
    state.mobile.client = state;
    const parties = new PartyRegistry(world);
    parties.invite(member.serial, state.mobile.serial);
    parties.accept(state.mobile.serial, member.serial);
    const corpse = killMobile(world, member);
    const bag = createItem(world, {itemId:0xe75, parent:corpse.serial, gumpId:0x3c});
    const gem = createItem(world, {itemId:0xf16, parent:bag.serial});
    state.openContainers.add(bag.serial);
    const pickup = () => buildHandlers()[0x07](state, pickupPacket(gem.serial));
    pickup();
    expect(state.heldItem).toBeNull();
    parties.setCanLoot(state.mobile.serial, true);
    expect(canLootCorpse(world, corpse, state.mobile)).toBe(false);
    parties.setCanLoot(member.serial, true);
    expect(canLootCorpse(world, corpse, state.mobile)).toBe(true);
    state.mobile.map = 0;
    pickup();
    expect(state.heldItem).toBeNull();
    state.mobile.map = 1;
    state.mobile.nodeUOWorldLayer = 'elsewhere';
    pickup();
    expect(state.heldItem).toBeNull();
    state.mobile.nodeUOWorldLayer = 'base';
    state.mobile.ghost = true;
    pickup();
    expect(state.heldItem).toBeNull();
    state.mobile.ghost = false;
    state.openContainers.add(corpse.serial);
    gem.accountBound = true;
    gem.boundAccount = 'someone-else';
    buildHandlers()[0x07](state, pickupPacket(bag.serial));
    expect(state.heldItem).toBeNull();
    gem.boundAccount = state.accountName;
    pickup();
    expect(state.heldItem).toBe(gem);
    parties.leave(state.mobile.serial);
    expect(canLootCorpse(world, corpse, state.mobile)).toBe(false);
    expect(canLootCorpse(world, corpse, state.mobile, corpse.lootLockUntil)).toBe(true);
  });

  it('keeps PvP priority and its absolute expiry over a restart', () => {
    const target = world.createMobile({x:100, y:100, z:0, map:1});
    target.isPlayer = state.mobile.isPlayer = true;
    recordDamage(target, state.mobile, 10);
    const corpse = killMobile(world, target, state.mobile);
    const restored = new World();
    restoreWorld(restored,JSON.parse(JSON.stringify(snapshotWorld(world))));
    const loaded = restored.items.get(corpse.serial);
    expect(loaded.lootLockUntil).toBe(corpse.lootLockUntil);
    expect(canLootCorpse(restored, loaded, state.mobile)).toBe(true);
    expect(canLootCorpse(restored, loaded, target)).toBe(false);
    expect(carveCorpse(restored, loaded, target)).toMatchObject({ok:false,reason:'loot-rights'});
    expect(canLootCorpse(restored, loaded, target, corpse.lootLockUntil)).toBe(true);
  });

  it('uses the entire bag weight for quick looting', () => {
    const bag = createItem(world, { itemId:0xe75, gumpId:0x3c });
    expect(canCarryLoot(world,state.mobile,bag)).toBe(true);
    createItem(world, { itemId:0x1bf2, weight:2, amount:1000, parent:bag.serial });
    expect(canCarryLoot(world,state.mobile,bag)).toBe(false);
  });

  it('picks up an adjacent ground item', () => {
    const handlers = buildHandlers();
    handlers[0x07](state, pickupPacket(torch.serial));
    expect(state.heldItem).toBe(torch);
    expect(torch.parent).toBe(state.mobile.serial);
    // Sent at least a RemoveEntity (0x1D) packet.
    const codes = state.sentPackets.map((p) => p[0]);
    expect(codes).toContain(0x1D);
  });

  it('bounces when out of range', () => {
    torch.x = 200; torch.y = 100;
    const handlers = buildHandlers();
    handlers[0x07](state, pickupPacket(torch.serial));
    expect(state.heldItem).toBeNull();
    const codes = state.sentPackets.map((p) => p[0]);
    expect(codes).toContain(0x27); // bounce
    expect(torch.parent).toBeFalsy();
  });

  it('binds protected items on first lift and rejects a different account', () => {
    const handlers = buildHandlers();
    torch.accountBound = true;
    handlers[0x07](state, pickupPacket(torch.serial));
    expect(state.heldItem).toBe(torch);
    expect(torch.boundAccount).toBe('tester');

    state.heldItem = null;
    torch.parent = null;
    torch.boundAccount = 'someone-else';
    handlers[0x07](state, pickupPacket(torch.serial));
    expect(state.heldItem).toBeNull();
    expect(state.sentPackets.map((packet) => packet[0])).toContain(0x27);
  });

  it('drops the held item to the ground and broadcasts 0xF3', () => {
    const handlers = buildHandlers();
    handlers[0x07](state, pickupPacket(torch.serial));
    state.sentPackets.length = 0;
    // ServUO Item.DropToWorld accepts destinations within two tiles.
    handlers[0x08](state, dropPacket(torch.serial, 101, 101, 0));
    expect(state.heldItem).toBeNull();
    expect(torch.x).toBe(101);
    expect(torch.y).toBe(101);
    expect(torch.z).toBe(0);
    expect(torch.parent).toBeNull();
    const codes = state.sentPackets.map((p) => p[0]);
    expect(codes).toContain(0x29); // dropAck
    expect(codes).toContain(0xF3); // worldItemSA
  });

  it('accepts legacy 14-byte DropReq without gridLocation', () => {
    const handlers = buildHandlers();
    handlers[0x07](state, pickupPacket(torch.serial));
    state.sentPackets.length = 0;
    handlers[0x08](state, dropPacketOld(torch.serial, 102, 102, 0));
    expect(state.heldItem).toBeNull();
    expect(torch.x).toBe(102);
    expect(torch.y).toBe(102);
    expect(torch.z).toBe(0);
    expect(torch.parent).toBeNull();
    const codes = state.sentPackets.map((p) => p[0]);
    expect(codes).toContain(0x29);
    expect(codes).toContain(0xF3);
  });

  it('rejects an out-of-range ground drop and visibly bounces it to the player', () => {
    const handlers = buildHandlers();
    handlers[0x07](state, pickupPacket(torch.serial));
    state.sentPackets.length = 0;
    handlers[0x08](state, dropPacket(torch.serial, 105, 105, 0));
    expect(state.heldItem).toBeNull();
    expect(torch.parent).toBeNull();
    expect({ x: torch.x, y: torch.y, z: torch.z }).toEqual({ x: 100, y: 100, z: 0 });
    const codes = state.sentPackets.map((p) => p[0]);
    expect(codes).toContain(0x27); // bounce
    expect(codes).toContain(0xF3); // authoritative item-at-feet update
  });

  it('rejects pickup of an already-held item', () => {
    const handlers = buildHandlers();
    handlers[0x07](state, pickupPacket(torch.serial));
    state.sentPackets.length = 0;
    handlers[0x07](state, pickupPacket(torch.serial));
    const codes = state.sentPackets.map((p) => p[0]);
    expect(codes).toContain(0x27); // bounce
  });

  it('lifts an item equipped on the player (paperdoll → cursor)', () => {
    // Synthesise a piece of clothing already worn by the player.
    const shirt = createItem(world, {
      itemId: 0x1517, x: 0, y: 0, z: 0, map: 0,
      parent: state.mobile.serial,
      layer: 5,
      movable: true,
    });
    const handlers = buildHandlers();
    handlers[0x07](state, pickupPacket(shirt.serial));
    // Before the fix this case bounced (parent != null and not in
    // openContainers). After the fix the held slot points at the shirt and
    // its layer is cleared so the paperdoll/in-world overlay drops it.
    expect(state.heldItem).toBe(shirt);
    expect(shirt.layer).toBe(0);
    const codes = state.sentPackets.map((p) => p[0]);
    expect(codes).toContain(0x1D);
    expect(codes).not.toContain(0x27);
  });
});

// silence unused import warning
void frameIncoming;
