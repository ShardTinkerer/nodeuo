import { describe, expect, it } from 'vitest';
import { CharacterListFlags, ClientFlags, characterDeleteResult,
  characterList, characterListUpdate, dropAck, supportedFeatures } from '../src/index.js';

describe('versioned classic UO login layouts', () => {
  it('encodes one-byte drop approval and a separate standard rejection', () => {
    expect([...dropAck(true)]).toEqual([0x29]);
    expect([...dropAck(false)]).toEqual([0x27, 0x05]);
  });

  it('uses the canonical ServUO expansion and slot flag positions', () => {
    expect(CharacterListFlags.SingleChar).toBe(0x4);
    expect(CharacterListFlags.ContextMenus).toBe(0x8);
    expect(CharacterListFlags.SlotLimit).toBe(0x10);
    expect(CharacterListFlags.SixthCharSlot).toBe(0x40);
    expect(CharacterListFlags.SeventhChar).toBe(0x1000);
    expect(ClientFlags.LiveAccount).toBe(0x8000);
    expect(ClientFlags.SA).toBe(0x10000);
    expect(ClientFlags.HS).toBe(0x20000);
  });

  it('encodes a minimum five-entry roster update and the standard deletion refusal', () => {
    const packet = Buffer.from(characterListUpdate([{ name: 'Alice' }]));
    expect(packet[0]).toBe(0x86);
    expect(packet.readUInt16BE(1)).toBe(304);
    expect(packet[3]).toBe(5);
    expect(packet.toString('ascii', 4, 9)).toBe('Alice');
    expect([...characterDeleteResult()]).toEqual([0x85, 5]);
  });

  it('encodes the 16-bit and 32-bit 0xB9 feature masks without changing the default', () => {
    expect([...supportedFeatures(0x12345678)]).toEqual([0xB9, 0x12, 0x34, 0x56, 0x78]);
    expect([...supportedFeatures(0x12345678, { extended: false })]).toEqual([0xB9, 0x56, 0x78]);
  });

  it.each([false, true])('uses the canonical city width and trailer for modern=%s', (modern) => {
    const packet = characterList([{ name: 'Alice' }], [
      { city: 'Britain', area: 'Town Square', x: 1500, y: 1600, z: -5 },
    ], 0x1408, 2, { modern });
    const bytes = Buffer.from(packet);
    const cityOffset = 1 + 2 + 1 + 7 * 60 + 1;
    expect(bytes.readUInt16BE(1)).toBe(bytes.length);
    expect(bytes[3]).toBe(7);
    expect(bytes[cityOffset - 1]).toBe(1);
    expect(bytes[cityOffset]).toBe(0);
    expect(bytes.toString('ascii', cityOffset + 1, cityOffset + 8)).toBe('Britain');
    expect(bytes.length).toBe(cityOffset + (modern ? 89 + 6 : 63 + 4));
    if (modern) {
      expect(bytes.readUInt32BE(cityOffset + 65)).toBe(1500);
      expect(bytes.readInt32BE(cityOffset + 73)).toBe(-5);
      expect(bytes.readUInt32BE(bytes.length - 6)).toBe(0x1408);
      expect(bytes.readUInt16BE(bytes.length - 2)).toBe(2);
    } else {
      expect(bytes.readUInt32BE(bytes.length - 4)).toBe(0x1408);
    }
  });
});
