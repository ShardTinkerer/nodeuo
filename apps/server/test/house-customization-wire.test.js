import { describe, expect, it, vi } from 'vitest';
import { PacketWriter } from '@uo/protocol';
import { handleHouseCustomization, handleHouseDesignRequest } from '../src/net/handlers/client-extensions.js';
import { handleNodeUOFeatureRequest } from '../src/net/handlers/nodeuo-features.js';
import { handleNodeUOJsonMessage } from '../src/net/handlers/nodeuo-modern.js';
import { NodeUOHouseToolsMessage, NodeUOJsonKind } from '@uo/nodeuo-protocol';
import { Stage } from '../src/net/net-state.js';
import { HouseRegistry } from '../src/systems/housing/houses.js';
import { World } from '../src/world/world.js';

function command(playerSerial, sub, ...fields) {
  const length = 10 + fields.length * 5;
  const writer = new PacketWriter(length);
  writer.writeU8(0xD7);
  writer.writeU16(length);
  writer.writeU32(playerSerial >>> 0);
  writer.writeU16(sub);
  for (const field of fields) {
    writer.writeU8(0);
    writer.writeU32(field >>> 0);
  }
  writer.writeU8(0x0A);
  return writer.bytes();
}

function addPacket(serial, graphic, x, y) {
  return command(serial, 0x06, graphic, x, y);
}

function setup() {
  const world = new World();
  const owner = { serial: 0x1234, name: 'Owner', x: 100, y: 200, z: 10, map: 1 };
  const foundation = world.createItem({
    itemId: 0x13EC, multiId: 0x13EC, x: 100, y: 200, z: 10, map: 1,
    movable: false, _multiAnchor: true,
  });
  const houses = new HouseRegistry().attachWorld(world);
  const house = houses.place(owner, {
    x1: 98, y1: 195, x2: 105, y2: 205, z: 10, map: 1,
    multiSerial: foundation.serial, customizable: true,
  });
  const state = {
    stage: Stage.InWorld,
    mobile: owner,
    ctx: { world, houses, protocol: {} },
    sendSystemMessage: vi.fn(),
    send: vi.fn(),
  };
  const action = (...args) => handleHouseCustomization(state, command(owner.serial, ...args));
  return { house, houses, owner, state, action, world };
}

describe('0xD7 classic house-customization input', () => {
  it('converts standard foundation-relative coordinates to world coordinates', () => {
    const { house, owner, state } = setup();
    handleHouseCustomization(state, addPacket(owner.serial, 0x06A5, 2, -1));
    expect(house.editing?.tiles).toContainEqual({
      kind: 'item', g: 0x06A5, x: 102, y: 199, z: 17,
    });
  });

  it('rejects malformed lengths and encoded separators before mutating a design', () => {
    const { house, owner, state } = setup();
    const badLength = addPacket(owner.serial, 0x06A5, 2, -1);
    badLength[2]--;
    handleHouseCustomization(state, badLength);
    expect(house.editing).toBeFalsy();

    const badSeparator = addPacket(owner.serial, 0x06A5, 2, -1);
    badSeparator[9] = 1;
    handleHouseCustomization(state, badSeparator);
    const badTerminator = addPacket(owner.serial, 0x06A5, 2, -1);
    badTerminator[24] = 0;
    handleHouseCustomization(state, badTerminator);
    handleHouseCustomization(state, command(owner.serial, 0x10, 1));
    handleHouseCustomization(state, command(0x9876, 0x10));
    expect(house.editing).toBeFalsy();
  });

  it('uses the active floor for roof offsets, replaces that floor only and deletes by foundation Z', () => {
    const { house, houses, action, state } = setup();
    action(0x13, 0x65a0, -1, 0, -3);
    expect(house.editing.tiles[0]).toMatchObject({ kind: 'roof', x: 99, y: 200, z: 14 });
    action(0x12, 2);
    action(0x13, 0x65a0, -1, 0, 0);
    action(0x13, 0x65a1, -1, 0, 12);
    expect(house.editing.tiles.map(tile => tile.z)).toEqual([14, 49]);
    action(0x14, 0x65a1, -1, 0, 39);
    expect(house.editing.tiles.map(tile => tile.z)).toEqual([14]);
    expect(state.send.mock.calls.at(-1)[0][0]).toBe(0xd8);
    action(0x12, 4);
    expect(houses.customHistory(house)).toMatchObject({ floor: 1, maxFloors: 3 });
    expect(houses.maxCustomFloors({ ...house, x2: house.x1 + 13 })).toBe(4);
  });

  it('adds and erases whole stair multis atomically with a single undo step', () => {
    const { house, houses, state, action } = setup();
    houses.setCustomPieceCatalog({ stairs: [{ styles: [
      { pieces: [1849, 1852, 1851, 1850, 7600, 7601, 7602, 7603, 1848] },
    ] }] });
    action(0x0d, 7600, 0, -5); // Last step outside the foundation.
    expect(house.editing.tiles).toEqual([]);
    expect(state.send.mock.calls.at(-1)[0][0]).toBe(0xd8);
    action(0x0d, 7600, 0, 0);
    expect(houses.customHistory(house)).toMatchObject({ tileCount: 10, historyLength: 2 });
    expect(house.editing.tiles.at(-1)).toMatchObject({ g: 1849, x: 100, y: 197, z: 32, kind: 'stair' });
    expect(house.editing.tiles.every(t => t.g === 1849 || t.g === 1848)).toBe(true);
    action(0x05, 1848, 0, -2, 12);
    expect(houses.customHistory(house)).toMatchObject({ tileCount: 0, historyLength: 3 });
    expect(houses.undoCustom(house)).toBe(true);
    expect(house.editing.tiles).toHaveLength(10);
    expect(houses.undoCustom(house)).toBe(true);
    action(0x06, 1849, 0, 0);
    expect(house.editing.tiles).toHaveLength(1);
  });

  it('reverts a draft without dropping its backup or fixtures, and exits with the live design', () => {
    const { house, houses, action, state } = setup();
    house.tiles = [{ kind: 'door', g: 0x06a5, x: 101, y: 200, z: 17 }];
    const fixtures = vi.spyOn(houses, 'setFixturesVisibleTo');
    action(0x06, 0x0911, 1, 1);
    action(0x02);
    action(0x1a);
    expect(house.editing.tiles).toEqual(house.tiles);
    expect(house.editing.tiles).not.toBe(house.tiles);
    expect(Buffer.from(state.send.mock.calls.at(-1)[0]).readUInt16BE(13)).toBe(1);
    action(0x03);
    expect(house.editing.tiles).toHaveLength(2);
    action(0x0c);
    expect(house.editing).toBeNull();
    expect(fixtures).toHaveBeenLastCalledWith(house, state, true);
    const end = Buffer.from(state.send.mock.calls.at(-2)[0]);
    expect([end[0], end.readUInt16BE(3), end[9]]).toEqual([0xbf, 0x20, 5]);
    const live = Buffer.from(state.send.mock.calls.at(-1)[0]);
    expect([live[0], live[4], live.readUInt16BE(13)]).toEqual([0xd8, 0, 0]);
  });

  it('sends a new committed revision only to observers who can see the house', () => {
    const { action, house, state, world } = setup();
    const observer = world.createMobile({ name: 'Observer', x: 101, y: 200, z: 10, map: 1 });
    const hidden = world.createMobile({ name: 'Other', x: 102, y: 200, z: 10, map: 1 });
    for (const mobile of [observer, hidden]) mobile.client = { send: vi.fn() };
    state.ctx.wards = { concealed: (_house, viewer) => viewer === hidden };
    action(0x06, 0x0911, 1, 1);
    const draftRevision = house.editing.revision;
    action(0x04);
    expect(house.editing).toBeNull();
    expect(house.revision).toBeGreaterThan(draftRevision);
    const notice = Buffer.from(observer.client.send.mock.calls[0][0]);
    expect([notice[0], notice.readUInt16BE(3), notice.readUInt32BE(9)]).toEqual([0xbf, 0x1d, house.revision]);
    expect(hidden.client.send).not.toHaveBeenCalled();
    expect(state.send.mock.calls.map(([packet]) => packet[0])).toEqual([0xbf, 0xd8]);
    expect(handleHouseDesignRequest({ ...state, mobile: hidden }, house.multiSerial)).toBe(false);
    expect(handleHouseDesignRequest({ ...state, mobile: observer }, house.multiSerial)).toBe(true);
  });

  it('keeps negotiated history and authoritative undo snapshots in sync with ordinary 0xD7 edits', async () => {
    const { state, house, owner, action } = setup();
    const houseSerial = house.multiSerial;
    state.supportsNodeUO = feature => feature === 'housing.tools';
    state.nodeUOJsonTransport = true;
    state.nodeUOFeatures = new Map([['housing.tools', 1]]);
    state.sendNodeUOMessage = vi.fn(() => true);
    action(0x06, 0x0911, 1, 1);
    expect(state.sendNodeUOMessage.mock.calls[0][0]).toMatchObject({
      feature: 'housing.tools', payload: { data: { operation: 'add', ok: true, houseSerial,
        history: { tileCount: 1, canUndo: true, maxFloors: 3 } } },
    });
    const undo = (serial = houseSerial) => handleNodeUOFeatureRequest(state, {
      feature: 'housing.tools',
      payload: { eventKind: NodeUOHouseToolsMessage.Undo, requestId: 7, data: { houseSerial: serial } },
    });
    expect(undo(houseSerial + 1).ok).toBe(false);
    owner.x = 500;
    expect(undo().ok).toBe(false);
    owner.x = 100;
    expect(house.editing.tiles).toHaveLength(1);
    expect(undo()).toMatchObject({ ok: true, operation: 'undo', houseSerial, history: { tileCount: 0, canRedo: true } });
    expect(state.send.mock.calls.at(-1)[0][0]).toBe(0xd8);
    state.nodeUOProtocol = { major: 2, minor: 0, json: true };
    state.ctx.handleNodeUOFeatureRequest = handleNodeUOFeatureRequest;
    expect(handleNodeUOJsonMessage(state, {
      id: 'house-redo', kind: NodeUOJsonKind.Request, feature: 'housing.tools',
      payload: { eventKind: NodeUOHouseToolsMessage.Redo, requestId: 8, data: { houseSerial } },
    })).toBe(true);
    await new Promise(resolve => setImmediate(resolve));
    expect(state.sendNodeUOMessage.mock.calls.at(-1)[0]).toMatchObject({
      kind: NodeUOJsonKind.Result, replyTo: 'house-redo',
      payload: { ok: true, operation: 'redo', houseSerial, history: { tileCount: 1, canRedo: false } },
    });
    expect(Buffer.from(state.send.mock.calls.at(-1)[0]).readUInt16BE(13)).toBe(1);
    action(0x0c);
    expect(undo().ok).toBe(false);
    expect(house.editing).toBeNull();
  });

  it('rejects remote authoring even when the player owns the foundation', () => {
    const { house, owner, state } = setup();
    owner.x = 500;
    owner.y = 500;
    handleHouseCustomization(state, addPacket(owner.serial, 0x06A5, 2, -1));
    expect(house.editing).toBeFalsy();
    expect(state.sendSystemMessage).toHaveBeenCalledWith(
      'You must remain at the house to customize it.',
    );
  });
});
