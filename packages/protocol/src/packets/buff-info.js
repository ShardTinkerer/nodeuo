// 0xDF uses a repeated icon header, seconds at byte 23 and little-endian
// cliloc arguments. See ServUO Scripts/Misc/BuffIcons.cs, AddBuffPacket.
import { PacketWriter } from '../buffer.js';

const PLAIN_STRING_CLILOC = 1042971;

function writeArgs(w, value, first = false) {
  w.writeU16(value ? 1 : 0);
  if (first) w.writeU16(0);
  if (value) {
    w.writeU8(9); // leading tab in UTF-16LE
    w.writeU8(0);
    for (let i = 0; i < value.length; i++) {
      const code = value.charCodeAt(i);
      w.writeU8(code & 255);
      w.writeU8(code >>> 8);
    }
  }
  w.writeU16(0);
}

function bounded(value) {
  return String(value ?? '').replaceAll('\0', '').slice(0, 128).replace(/[\uD800-\uDBFF]$/, '');
}

export function buffAdd({
  serial, icon = 0x3E9, duration, remainingMs = 0,
  name = 'Status effect', kind = 'buff',
  titleCliloc = PLAIN_STRING_CLILOC,
  secondaryCliloc = PLAIN_STRING_CLILOC,
} = {}) {
  const title = bounded(name);
  const secondary = bounded(kind);
  const w = new PacketWriter(58 + 2 * (title.length + secondary.length));
  w.writeU8(0xDF);
  w.writeU16(0);
  w.writeU32(serial >>> 0);
  w.writeU16(icon);
  w.writeU16(1);
  w.writeU32(0);
  w.writeU16(icon);
  w.writeU16(1);
  w.writeU32(0);
  w.writeU16(Math.max(0, Math.min(0xffff, duration ?? Math.ceil(remainingMs / 1000))));
  w.writeU16(0);
  w.writeU8(0);
  w.writeU32(titleCliloc);
  w.writeU32(secondaryCliloc);
  w.writeU32(0);
  writeArgs(w, title, true);
  writeArgs(w, secondary);
  if (secondary) w.writeU32(0);
  w.setU16At(1, w.offset);
  return w.bytes();
}

export function buffRemove({ serial, icon = 0x3E9 } = {}) {
  const w = new PacketWriter(15);
  w.writeU8(0xDF);
  w.writeU16(15);
  w.writeU32(serial >>> 0);
  w.writeU16(icon);
  w.writeU16(0);
  w.writeU32(0);
  return w.bytes();
}
