// 0xB9 Supported Features bitmask (post-6.0.14.2 extended to u32).
// ServUO: `SupportedFeatures`.

import { PacketWriter } from '../buffer.js';

export const ClientFlags = Object.freeze({
  None:        0x00000,
  T2A:         0x00001,
  ReNaissance: 0x00002,
  ThirdDawn:   0x00004,
  LBR:         0x00008,
  AOS:         0x00010,
  SixthChar:   0x00020,
  SE:          0x00040,
  ML:          0x00080,
  EighthAge:   0x00100,
  NinthAge:    0x00200,
  TenthAge:    0x00400,
  IncreasedStorage:0x00800,
  SeventhChar: 0x01000,
  Roleplay:    0x02000,
  EleventhAge: 0x04000,
  TrialAccount: 0x04000,
  LiveAccount: 0x08000,
  SA:          0x10000,
  HS:          0x20000,
  Gothic:      0x40000,
  Rustic:      0x80000,
  Jungle:      0x100000,
  Shadowguard: 0x200000,
  TOL:         0x400000,
  EJ:          0x800000,
});

export const DEFAULT_FEATURES =
  ClientFlags.T2A | ClientFlags.ReNaissance | ClientFlags.ThirdDawn |
  ClientFlags.LBR | ClientFlags.AOS | ClientFlags.SE | ClientFlags.ML |
  ClientFlags.LiveAccount | ClientFlags.SA | ClientFlags.SixthChar | ClientFlags.SeventhChar;

/** @param {number} [flags]
 * @param {{ extended?: boolean }} [options] 6.0.14.2+ uses a 32-bit mask. */
export function supportedFeatures(flags = DEFAULT_FEATURES, { extended = true } = {}) {
  const w = new PacketWriter(extended ? 5 : 3);
  w.writeU8(0xB9);
  if (extended) w.writeU32(flags >>> 0);
  else w.writeU16(flags & 0xffff);
  return w.bytes();
}
