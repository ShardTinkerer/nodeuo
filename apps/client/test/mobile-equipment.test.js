import { describe, expect, it } from 'vitest';
import { mobileIncoming } from '@uo/protocol';
import { decodeMobileIncoming } from '../src/net/incoming.js';

const mobile = { serial: 1, body: 0x190, x: 10, y: 20, z: 0 };
function modernPacket(equipment) {
  const header = mobileIncoming(mobile).subarray(0, 19);
  const bytes = new Uint8Array(19 + equipment.length * 9 + 4);
  bytes.set(header);
  const view = new DataView(bytes.buffer);
  view.setUint16(1, bytes.length);
  equipment.forEach((entry, i) => {
    const p = 19 + i * 9;
    view.setUint32(p, entry.serial);
    view.setUint16(p + 4, entry.itemId);
    view.setUint8(p + 6, entry.layer);
    view.setUint16(p + 7, entry.hue);
  });
  return bytes;
}

describe('mobile equipment wire compatibility', () => {
  it('reads modern zero and nonzero hues and full sixteen-bit graphics', () => {
    const equipment = [
      { serial: 0x40000001, itemId: 0x1517, layer: 5, hue: 0 },
      { serial: 0x40000002, itemId: 0x9010, layer: 21, hue: 1153 },
    ];
    expect(decodeMobileIncoming(modernPacket(equipment)).equipment).toEqual(equipment);
  });
  it('falls back to a legacy snapshot whose uncoloured entries omit hue words', () => {
    const equipment = [
      { serial: 0x40000001, itemId: 0x1517, layer: 5, hue: 0 },
      { serial: 0x40000002, itemId: 0x0e75, layer: 21, hue: 1153 },
    ];
    expect(decodeMobileIncoming(mobileIncoming({ ...mobile, equipment })).equipment).toEqual(equipment);
  });
  it('allows an explicit legacy preference for archived fully-coloured tails', () => {
    const equipment = [{ serial: 0x40000001, itemId: 0x1517, layer: 5, hue: 1153 }];
    expect(decodeMobileIncoming(mobileIncoming({ ...mobile, equipment }), { modernEquipment: false }).equipment).toEqual(equipment);
  });
  it('rejects truncated equipment atomically instead of publishing a partial snapshot', () => {
    const bytes = modernPacket([{ serial: 0x40000001, itemId: 0x1517, layer: 5, hue: 0 }]);
    expect(() => decodeMobileIncoming(bytes.subarray(0, bytes.length - 2))).toThrow(/equipment snapshot/);
  });
});
