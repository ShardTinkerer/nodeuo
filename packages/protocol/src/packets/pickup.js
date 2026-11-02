// 0x29 DropAck — confirms a drop was accepted.
//
// Format: a single 0x29 byte (ClassicUO PacketsTable). Rejections use the
// separate standard 0x27 packet; appending a result byte corrupts framing.

import { PacketWriter } from '../buffer.js';

export function dropAck(ok = true) {
  return ok ? Uint8Array.of(0x29) : bounce(0x05);
}

/**
 * 0x27 Bounce — tell the client the item it picked up didn't move; it must
 * reset the cursor. `reason` is a byte value; ServUO uses:
 *   0 CannotLift, 1 OutOfRange, 2 OutOfSight, 3 TryingToSteal,
 *   4 Unspecified, 5 NoMotion.
 */
export function bounce(reason = 0x05) {
  const w = new PacketWriter(2);
  w.writeU8(0x27);
  w.writeU8(reason & 0xff);
  return w.bytes();
}
