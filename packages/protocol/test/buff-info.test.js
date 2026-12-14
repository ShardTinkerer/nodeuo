import { describe, it, expect } from 'vitest';
import { buffAdd, buffRemove } from '../src/packets/buff-info.js';

describe('0xDF BuffInfo', () => {
  it('matches the ServUO AddBuffPacket layout without arguments byte for byte', () => {
    const packet = buffAdd({ serial: 0x1234, icon: 0x418, name: '', kind: '', duration: 60,
      titleCliloc: 0x123456, secondaryCliloc: 0x987654 });
    expect([...packet]).toEqual([
      0xdf, 0, 50, 0, 0, 0x12, 0x34, 4, 0x18, 0, 1, 0, 0, 0, 0,
      4, 0x18, 0, 1, 0, 0, 0, 0, 0, 60, 0, 0, 0,
      0, 0x12, 0x34, 0x56, 0, 0x98, 0x76, 0x54,
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);
  });

  it('uses terminated little-endian cliloc arguments after the timer and repeated icon', () => {
    const p = buffAdd({ serial: 0x1234, icon: 0x418, name: 'Łuk', kind: 'buff', remainingMs: 59_999 });
    const view = new DataView(p.buffer, p.byteOffset, p.byteLength);
    expect(view.getUint16(1)).toBe(p.length);
    expect(view.getUint16(23)).toBe(60);
    expect(view.getUint32(28)).toBe(1042971);
    expect(view.getUint32(32)).toBe(1042971);
    expect([...p.slice(40, 56)]).toEqual([0, 1, 0, 0, 9, 0, 0x41, 1, 117, 0, 107, 0, 0, 0, 0, 1]);
  });

  it('includes the reserved four bytes in a removal', () => {
    expect([...buffRemove({ serial: 0x1234, icon: 0x40e })])
      .toEqual([0xdf, 0, 15, 0, 0, 0x12, 0x34, 4, 14, 0, 0, 0, 0, 0, 0]);
  });

  it('clamps durations and bounds arguments', () => {
    const p = buffAdd({ serial: 1, name: 'a'.repeat(300), remainingMs: -500 });
    expect(p).toHaveLength(58 + 2 * (128 + 4));
    expect([...p.slice(23, 25)]).toEqual([0, 0]);
    expect([...buffAdd({ remainingMs: 3_000_000_000 }).slice(23, 25)]).toEqual([255, 255]);
  });
});
