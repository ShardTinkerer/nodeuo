// 0xB8 ProfileReq / ProfileResp — character profile read/write.
//
// Client sends 0xB8 to request a profile (read), or to commit a new
// profile body (write — only valid for the player's own character).
//   Layout (read request):
//     u8  0xB8
//     u16 length              (~8)
//     u8  command   (0 = view request)
//     u32 targetSerial
//
//   Layout (write request):
//     u8  0xB8
//     u16 length
//     u8  command   (1 = update)
//     u32 targetSerial
//     u16 commandType (1)
//     u16 charsCount
//     [charsCount × u16] new body, big-endian unicode
//
// Server response is the SAME 0xB8 with a new layout:
//     u8  0xB8
//     u16 length
//     u32 serial
//     [ASCII null-terminated header]   ("Profile of <name>")
//     [unicode-BE null-terminated title]
//     [unicode-BE null-terminated body]
//
// We implement the read flow end-to-end and serialise an empty title +
// the stored body for the write flow.

import { PacketWriter } from '../buffer.js';

/** Read either a view request (cmd=0) or update request (cmd=1). */
export function readProfileRequest(pkt) {
  if (pkt[0] !== 0xB8) throw new Error('not a 0xB8 profile packet');
  const dv = new DataView(pkt.buffer, pkt.byteOffset, pkt.byteLength);
  if (dv.getUint16(1) !== pkt.length || pkt.length < 8) throw new Error('invalid profile packet length');
  const cmd = dv.getUint8(3);
  const target = dv.getUint32(4);
  if (cmd === 0) return { kind: 'view', target };
  if (cmd === 1) {
    const chars = dv.getUint16(10);
    if (chars > 511 || 12 + chars * 2 !== pkt.length) throw new Error('invalid profile text length');
    let body = '';
    for (let i = 0; i < chars; i++) {
      const o = 12 + i * 2;
      const c = (dv.getUint8(o) << 8) | dv.getUint8(o + 1);
      if (c === 0) break;
      body += String.fromCharCode(c);
    }
    return { kind: 'update', target, body };
  }
  return { kind: 'unknown', target, cmd };
}

/**
 * Build a 0xB8 profile response. `header` is the ASCII title shown in
 * the gump's strip; `body` is the unicode profile text the player
 * writes.
 *
 * @param {{ serial:number, header:string, title?:string, body:string }} p
 */
export function profileResponse({ serial, header, title = '', body }) {
  const w = new PacketWriter(64);
  w.writeU8(0xB8);
  const lenPos = w.length;
  w.writeU16(0);
  w.writeU32(serial >>> 0);
  w.writeAsciiNull(header);
  w.writeUnicodeNull(title);
  w.writeUnicodeNull(body);
  w.setU16At(lenPos, w.length);
  return w.bytes();
}
