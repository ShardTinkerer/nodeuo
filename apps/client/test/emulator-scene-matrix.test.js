// @vitest-environment happy-dom
// Independent wire examples, built from the fields of the local ServUO
// Packets.cs and the matching ClassicUO PacketsTable / PacketHandlers.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Blob as StreamBlob } from 'node:buffer';
import { deflateSync } from 'node:zlib';
import {
  closeGump,
  displayGump,
  mobileIncoming,
  readGumpResponse,
  removeEntity,
  worldItemSA,
} from '@uo/protocol';
import { classicPacketForClient } from '../../server/src/net/classic-packet-compatibility.js';
import { world } from '../src/world/world.js';
import { bus } from '../src/core/event-bus.js';
import { registerHandlers } from '../src/net/handlers.js';
import { frameServerStream } from '../src/net/incoming-table.js';
import { decodeCompressedGump, decodeMobileIncoming, decodeWorldItemSA } from '../src/net/incoming.js';
import { buildGumpResponse } from '../src/net/outgoing.js';

const net = {
  send: vi.fn(),
  handlers: new Map(),
  on(op, fn) {
    this.handlers.set(op, fn);
  },
  sessionEpoch: { capture: () => 1, valid: (value) => value === 1 },
};
registerHandlers(net);

const receive = (packet) => net.handlers.get(packet[0])(packet);
const hex = (s) => Uint8Array.from(Buffer.from(s.replace(/\s/g, ''), 'hex'));
const u32 = (n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const variable = (op, body) => Uint8Array.of(op, (body.length + 3) >>> 8, (body.length + 3) & 255, ...body);
function packed(bytes) {
  if (!bytes.length) return u32(0);
  const zipped = deflateSync(Buffer.from(bytes));
  return [...u32(zipped.length + 4), ...u32(bytes.length), ...zipped];
}

const boat = {
  serial: 0x40000042,
  itemId: 0,
  amount: 1,
  x: 22,
  y: 33,
  z: -2,
  direction: 3,
  hue: 0x123,
  flags: 0x20,
  dataType: 2,
};
const oldBoat = hex('1a 0014 c0000042 4000 0001 8016 c021 03 fe 0123 20');
const saBoat = hex('f3 0001 02 40000042 0000 00 0001 0001 0016 0021 fe 03 0123 20');
const hsBoat = Uint8Array.of(...saBoat, 0, 0);
const removeBoat = hex('1d 40000042');
const actor = {
  serial: 0x56,
  body: 400,
  x: 22,
  y: 33,
  z: -2,
  equipment: [
    { serial: 0x40000043, itemId: 0x1f03, layer: 22, hue: 42 },
    { serial: 0x40000044, itemId: 0xe75, layer: 21, hue: 0 },
  ],
};
const prefix = hex('00000056 0190 0016 0021 fe 00 0000 00 01');
const oldGear = hex('40000043 9f03 16 002a 40000044 0e75 15 00000000');
const newGear = hex('40000043 1f03 16 002a 40000044 0e75 15 0000 00000000');
const formats = [
  ['ServUO WorldItem', '5.0.9.1', oldBoat, oldGear],
  ['ServUO WorldItemSA', '7.0.8.0', saBoat, oldGear],
  ['High Seas', '7.0.9.0', hsBoat, oldGear],
  ['ClassicUO modern equipment', '7.0.33.1', hsBoat, newGear],
  ['NodeUO web', '7.0.95.0', hsBoat, newGear],
];
afterEach(() => {
  world.reset();
  net.send.mockClear();
  vi.unstubAllGlobals();
});

describe('emulator scene compatibility', () => {
  it.each(formats)('%s · %s', (_name, version, item, gear) => {
    const [major, minor, revision, patch] = version.split('.').map(Number);
    const client = { clientVersion: { major, minor, revision, patch } };
    const spawn = variable(0x78, [...prefix, ...gear]);
    expect(classicPacketForClient(client, worldItemSA(boat))).toEqual(item);
    expect(classicPacketForClient(client, mobileIncoming(actor))).toEqual(spawn);
    expect(classicPacketForClient(client, removeEntity(boat.serial))).toEqual(removeBoat);
    expect(decodeMobileIncoming(spawn, { modernEquipment: gear === newGear }).equipment).toEqual(
      actor.equipment,
    );
    world.mapId = 0;
    // The web login advertises 7.0.95.0. The historical 24-byte form is
    // tested as an already framed SA fixture, never guessed in a stream.
    if (item === saBoat) {
      expect(decodeWorldItemSA(item)).toMatchObject({ graphic: 0, serial: boat.serial, type: 2, amount: 1 });
    } else {
      const wrapped = Uint8Array.of(...item, ...spawn, ...removeBoat);
      const partial = frameServerStream(wrapped.slice(0, item.length - 1));
      expect(partial.consumed).toBe(0);
      const stream = frameServerStream(wrapped);
      expect(stream.warnings).toEqual([]);
      expect(stream.packets).toEqual([item, spawn, removeBoat]);
    }
    receive(item);
    receive(spawn);
    expect(world.items.get(boat.serial)).toMatchObject({
      multiId: 0,
      x: 22,
      y: 33,
      z: -2,
      hue: 0x123,
      map: 0,
    });
    expect([...world.itemsAt(22, 33, 0, 1)]).toHaveLength(1);
    expect(world.mobiles.get(actor.serial).equipment.get(22)).toMatchObject({ itemId: 0x1f03, hue: 42 });
    receive(hex('1d 40000043'));
    expect(world.mobiles.get(actor.serial).equipment.has(22)).toBe(false);
    receive(removeBoat);
    receive(hex('1d 00000056'));
    expect([...world.itemsAt(22, 33, 0, 1)]).toHaveLength(0);
    expect(world.mobiles.has(actor.serial)).toBe(false);
    expect(net.send).not.toHaveBeenCalled();
  });
  it('ClassicUO packet list keeps neighbouring objects independent and preserves the local player', () => {
    world.player = world.ensureMobile(0x66);
    const second = hex('f3 0001 00 40000054 2006 00 0190 0190 0016 0021 fe 03 0000 20 0000');
    receive(variable(0xf7, [0, 2, ...hsBoat, ...second]));
    receive(removeBoat);
    receive(hex('1d 00000066'));
    expect(world.items.has(boat.serial)).toBe(false);
    expect(world.items.get(0x40000054)).toMatchObject({ isCorpse: true });
    expect(world.mobiles.get(0x66)).toBe(world.player);
  });
});

describe('plain and zlib gumps', () => {
  const header = hex('00000056 77123456 0000001c 00000020');
  const layout = '{ page 0 }{ text 5 5 0 0 }';
  const lines = hex('0003 0141 00f3 017a');
  const expected = { serverSerial: 0x56, gumpSerial: 0x77123456, x: 28, y: 32, layout, textLines: ['Łóź'] };
  const text = Buffer.from(layout + '\0', 'ascii');
  const plain = variable(0xb0, [...header, 0, text.length, ...text, 0, 1, ...lines]);
  const compressed = variable(0xdd, [...header, ...packed(text), ...u32(1), ...packed(lines)]);
  it.each([
    ['0xB0', plain],
    ['0xDD', compressed],
  ])('%s opens with Unicode and returns a standard 0xB1', async (_name, input) => {
    vi.stubGlobal('Blob', StreamBlob);
    const opened = vi.fn(),
      closed = vi.fn();
    const off = bus.on('gump:open', opened),
      offClose = bus.on('gump:close-generic', closed);
    try {
      expect(displayGump({ serial: 0x56, gumpId: 0x77123456, x: 28, y: 32, layout, texts: ['Łóź'] })).toEqual(
        plain,
      );
      const close = hex('bf 000d 0004 77123456 00000007');
      expect(closeGump(0x77123456, 7)).toEqual(close);
      const stream = frameServerStream(Uint8Array.of(...input, ...close));
      expect(stream.packets).toEqual([input, close]);
      receive(input);
      await vi.waitFor(() => expect(opened).toHaveBeenCalledWith(expected));
      const reply = buildGumpResponse({
        ...opened.mock.calls[0][0],
        buttonId: 7,
        switches: [3],
        textEntries: [{ id: 2, text: 'Żaba' }],
      });
      expect(readGumpResponse(reply)).toEqual({
        serial: 0x56,
        gumpId: 0x77123456,
        buttonId: 7,
        switches: [3],
        textEntries: [{ entryId: 2, text: 'Żaba' }],
      });
      receive(close);
      expect(closed).toHaveBeenCalledWith({ gumpId: 0x77123456, buttonId: 7 });
    } finally {
      off();
      offClose();
    }
  });
  it('keeps a closed or replaced layout from reopening after async decompression', async () => {
    vi.stubGlobal('Blob', StreamBlob);
    const opened = vi.fn();
    const off = bus.on('gump:open', opened);
    try {
      const late = receive(compressed);
      receive(closeGump(expected.gumpSerial, 0));
      await late;
      expect(opened).not.toHaveBeenCalled();
      const stale = receive(compressed);
      receive(plain);
      await stale;
      expect(opened).toHaveBeenCalledTimes(1);
      const current = receive(compressed);
      receive(closeGump(0x99, 0));
      await current;
      expect(opened).toHaveBeenCalledTimes(2);
      await Promise.all([receive(compressed), receive(compressed)]);
      expect(opened).toHaveBeenCalledTimes(3);
    } finally { off(); }
  });
  it('accepts both the ServUO empty section and a layout-only frame', async () => {
    vi.stubGlobal('Blob', StreamBlob);
    for (const tail of [packed([]), []]) {
      const packet = variable(0xdd, [...header, ...packed(Buffer.from('{ page 0 }\0')), ...u32(0), ...tail]);
      await expect(decodeCompressedGump(packet)).resolves.toMatchObject({
        layout: '{ page 0 }',
        textLines: [],
      });
    }
  });
});
