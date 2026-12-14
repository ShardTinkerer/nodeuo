import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { containerContents, containerContentUpdate, displayContainer,
  huffmanDecompress, mobileIncoming, multiPlacementRequest, questArrow, worldItemSA } from '@uo/protocol';
import { NetState, Stage } from '../src/net/net-state.js';
import { classicPacketForClient } from '../src/net/classic-packet-compatibility.js';
import { quest } from '../src/net/handlers/presentation.js';

const oldClient = { clientVersion: { major: 5, minor: 0, revision: 9, patch: 1 } };
const saClient = { clientVersion: { major: 7, minor: 0, revision: 8, patch: 0 } };
const newClient = { clientVersion: { major: 7, minor: 0, revision: 99, patch: 0 } };
const entry = { serial: 0x40001234, itemId: 0x13B9, amount: 3,
  gridX: 20, gridY: 30, gridLocation: 7, hue: 0x456 };
const container = 0x4000ABCD;

describe('classic UO gameplay wire layouts', () => {
  it('switches arrow and multi placement lengths together at High Seas', () => {
    const hs = { clientVersion: { major: 7, minor: 0, revision: 9, patch: 0 } };
    const placement = multiPlacementRequest({ id: 33, multiId: 42, offsetZ: -5 });
    expect(classicPacketForClient(hs, placement)).toBe(placement);
    expect(classicPacketForClient(saClient, placement)).toEqual(placement.slice(0, 26));
    const legacy = questArrow({ active: true, x: 12, y: 34 });
    expect([...classicPacketForClient(hs, legacy)]).toEqual([...legacy, 255, 255, 255, 255]);
    const packets = [];
    const state = { send: (packet) => packets.push(packet) };
    quest.show(state, 12, 34);
    quest.show(state, 56, 78, 1234);
    quest.hide(state);
    expect(packets.map((packet) => packet.length)).toEqual([10, 10, 10, 10]);
    expect(packets.map((packet) => packet[1])).toEqual([1, 0, 1, 0]);
    expect(packets[0].slice(2)).toEqual(packets[1].slice(2));
    expect(packets[2].slice(2)).toEqual(packets[3].slice(2));
    expect(Buffer.from(packets[3]).readUInt32BE(6)).toBe(1234);
    expect(classicPacketForClient(saClient, packets[0])).toEqual(legacy);
    expect([...classicPacketForClient(saClient, packets[1])]).toEqual([0xBA, 0, 255, 255, 255, 255]);
  });

  it('encodes the original 0x1A flags, amount, multi, light and hue fields for pre-SA peers', () => {
    const packet = worldItemSA({ serial: 0x40001234, itemId: 0x1234, amount: 3,
      x: 100, y: 200, z: -5, direction: 7, hue: 0x456, flags: 0x20, dataType: 2 });
    const original = packet.slice();
    const legacy = classicPacketForClient(oldClient, packet);
    expect([...legacy]).toEqual([0x1A, 0, 20, 0xC0, 0, 0x12, 0x34, 0x52, 0x34,
      0, 3, 0x80, 100, 0xC0, 200, 7, 0xFB, 4, 0x56, 0x20]);
    expect(packet).toEqual(original);
    expect(classicPacketForClient(oldClient, packet)).toBe(legacy);
    expect(classicPacketForClient(newClient, packet)).toBe(packet);
    expect(classicPacketForClient(saClient, packet)).toEqual(packet.subarray(0, 24));
  });

  it('removes grid bytes and corrects packet lengths without altering container identity or hue', () => {
    const update = containerContentUpdate(entry, container);
    const oldUpdate = Buffer.from(classicPacketForClient(oldClient, update));
    expect(oldUpdate.length).toBe(20);
    expect(oldUpdate.readUInt32BE(14)).toBe(container);
    expect(oldUpdate.readUInt16BE(18)).toBe(entry.hue);
    const contents = containerContents(container, [entry, { ...entry, serial: entry.serial + 1 }]);
    const oldContents = Buffer.from(classicPacketForClient(oldClient, contents));
    expect(oldContents.length).toBe(43);
    expect(oldContents.readUInt16BE(1)).toBe(43);
    expect(oldContents.readUInt16BE(3)).toBe(2);
    expect(oldContents.readUInt32BE(5 + 13)).toBe(container);
    expect(oldContents.readUInt32BE(5 + 19 + 13)).toBe(container);
    expect(classicPacketForClient(newClient, update)).toBe(update);
    expect(classicPacketForClient(saClient, update)).toBe(update);
    expect(classicPacketForClient(oldClient, displayContainer(container, 0x3c)).length).toBe(7);
    expect(classicPacketForClient(saClient, displayContainer(container, 0x3c)).length).toBe(7);
  });

  it('expands every 0x78 equipment entry to nine bytes for modern clients', () => {
    const packet = mobileIncoming({ serial: 1, body: 400, x: 100, y: 200, z: 0,
      equipment: [{ serial: 0x40000001, itemId: 0x1234, layer: 1 },
        { serial: 0x40000002, itemId: 0x2345, layer: 2, hue: 0x456 }] });
    const modern = Buffer.from(classicPacketForClient(newClient, packet));
    expect(modern.length).toBe(19 + 9 * 2 + 4);
    expect(modern.readUInt16BE(1)).toBe(modern.length);
    expect(modern.readUInt16BE(23)).toBe(0x1234);
    expect(modern.readUInt16BE(26)).toBe(0);
    expect(modern.readUInt16BE(32)).toBe(0x2345);
    expect(modern.readUInt16BE(35)).toBe(0x456);
    expect(modern.readUInt32BE(37)).toBe(0);
    expect(classicPacketForClient(oldClient, packet)).toBe(packet);
  });

  it.each([false, true])('applies compatibility to individual and batched writes before Huffman=%s', (huffman) => {
    const ws = new EventEmitter();
    ws.readyState = 1;
    ws.bufferedAmount = 0;
    ws.send = vi.fn();
    const state = new NetState(ws, { id: 1, handlers: {}, world: { mobiles: new Map() },
      config: { huffmanOutgoing: huffman } });
    state.stage = Stage.InWorld;
    state.clientVersion = oldClient.clientVersion;
    const item = worldItemSA({ serial: 0x40000001, itemId: 1, x: 10, y: 20, z: 0 });
    const update = containerContentUpdate(entry, container);
    state.send(item);
    state.sendBatch([item, update]);
    const decode = (packet) => Buffer.from(huffman ? huffmanDecompress(packet) : packet);
    expect(decode(ws.send.mock.calls[0][0])[0]).toBe(0x1A);
    const batch = decode(ws.send.mock.calls[1][0]);
    const firstLength = batch.readUInt16BE(1);
    expect(batch[0]).toBe(0x1A);
    expect(batch[firstLength]).toBe(0x25);
    expect(batch.length - firstLength).toBe(20);
  });
});
