// 0x9B Help Request — 258 bytes fixed. Player clicks "Help" in client paperdoll;
// classic behavior was to open a GM-help page gump. We log it server-side.
//
// Layout:
//   u8 0x9B
//   257 bytes of payload (mostly zeros).

import { PacketWriter } from '../buffer.js';

/** ServUO ObjectHelpResponse. The text is UTF-16BE, unlike OPL arguments. */
export function objectHelpResponse(serial, text) {
  const message = String(text).slice(0, 0x7ffb);
  const w = new PacketWriter(9 + message.length * 2);
  w.writeU8(0xB7);
  w.writeU16(9 + message.length * 2);
  w.writeU32(serial);
  w.writeUnicodeNull(message);
  return w.bytes();
}

/**
 * @param {Uint8Array} pkt
 */
export function readHelpRequest(pkt) {
  if (pkt[0] !== 0x9B) throw new Error('not a 0x9B help request');
  return { received: pkt.length };
}
