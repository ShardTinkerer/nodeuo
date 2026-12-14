import { describe, expect, it } from 'vitest';
import { displayMenu, readMenuResponse, tipWindow } from '../src/index.js';

describe('ServUO classic menu wire vectors', () => {
  it('uses zero graphic and hue for plain answers, counted ASCII without terminators', () => {
    expect([...displayMenu(1, 0, 'Q?', ['Y', 'N'])]).toEqual([
      0x7C, 0, 25, 0, 0, 0, 1, 0, 0, 2, 81, 63, 2,
      0, 0, 0, 0, 1, 89, 0, 0, 0, 0, 1, 78,
    ]);
  });
  it('keeps the high bit of the item serial and the individual item hue', () => {
    expect([...displayMenu(0x80000007, 0, '', [{ itemId: 0x0F0E, hue: 0x0481, label: 'Vial' }])]).toEqual([
      0x7C, 0, 20, 128, 0, 0, 7, 0, 0, 0, 1, 15, 14, 4, 129, 4, 86, 105, 97, 108,
    ]);
    const reply = Uint8Array.of(0x7D, 128, 0, 0, 7, 0, 0, 0, 1, 15, 14, 4, 129);
    expect(readMenuResponse(reply)).toEqual({ dialogId: 0x80000007, menuId: 0, index: 1, itemId: 0xF0E, hue: 0x481 });
    expect(readMenuResponse(reply.subarray(0, -1))).toBeNull();
  });
  it('writes the 32-bit tip number, ASCII length and classic carriage return', () => {
    expect([...tipWindow(0x12345678, 'A\nB')]).toEqual([0xA6, 0, 13, 0, 18, 52, 86, 120, 0, 3, 65, 13, 66]);
  });
});
