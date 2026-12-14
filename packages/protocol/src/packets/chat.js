// ServUO Scripts/Services/Chat. All strings after the four-byte language
// code are big-endian Unicode, including the two 0xB2 command parameters.
import { PacketReader, PacketWriter } from '../buffer.js';

export function chatMessagePacket(command, first = '', second = '', language = '') {
  const w = new PacketWriter(13 + 2 * (first.length + second.length));
  w.writeU8(0xB2);
  w.writeU16(0);
  w.writeU16(command);
  w.writeAsciiFixed(language, 4);
  w.writeUnicodeNull(first);
  w.writeUnicodeNull(second);
  w.setU16At(1, w.length);
  return w.bytes();
}

export function readChatAction(packet) {
  if (packet.length < 9 || packet.length > 1035 || !(packet.length & 1)) return null;
  const r = new PacketReader(packet);
  if (r.readU8() !== 0xB3 || r.readU16() !== packet.length) return null;
  const language = r.readAsciiFixed(4);
  const command = r.readU16();
  // ClassicUO writes an inner NUL after a quoted name and before the
  // closing quote. Keep the following text for channel passwords.
  const parameter = command === 0x62 || command === 0x63
    ? r.readUnicodeFixed(r.remaining / 2) : r.readUnicodeNull();
  return { command, parameter, language };
}
