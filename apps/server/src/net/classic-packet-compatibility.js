// Adapt shared gameplay packets at the final transport boundary, so scripts,
// broadcasts and sendBatch use the same classic client-version gates.
// Reference: ServUO Network/Packets.cs and ClassicUO Network/PacketsTable.cs.
import { PacketReader, PacketWriter, worldItemLegacy } from '@uo/protocol';
import { clientVersionAtLeast } from './client-version.js';

const LEGACY_VERSION = Object.freeze({ major: 5, minor: 0, revision: 0, patch: 0 });
const adaptedPackets = new WeakMap();

function cached(packet, format, encode) {
  let formats = adaptedPackets.get(packet);
  if (!formats) { formats = new Map(); adaptedPackets.set(packet, formats); }
  let adapted = formats.get(format);
  if (!adapted) { adapted = encode(); formats.set(format, adapted); }
  return adapted;
}

function legacyWorldItem(packet) {
  const r = new PacketReader(packet);
  r.skip(3);
  const dataType = r.readU8();
  const serial = r.readU32(), itemId = r.readU16();
  r.readU8(); // graphic increment (zero in server-generated world items)
  const amount = r.readU16();
  r.readU16();
  const x = r.readU16(), y = r.readU16(), z = r.readI8();
  const direction = r.readU8(), hue = r.readU16(), flags = r.readU8();
  return worldItemLegacy({ dataType, serial, itemId, amount, x, y, z, direction, hue, flags });
}

function withoutGrid(packet, batch = false) {
  if (!batch) {
    const adapted = new Uint8Array(20);
    adapted.set(packet.subarray(0, 14));
    adapted.set(packet.subarray(15), 14);
    return adapted;
  }
  const count = (packet[3] << 8) | packet[4];
  if (packet.length !== 5 + count * 20) return packet;
  const adapted = new Uint8Array(5 + count * 19);
  adapted.set(packet.subarray(0, 5));
  adapted[1] = adapted.length >>> 8;
  adapted[2] = adapted.length & 0xff;
  for (let index = 0; index < count; index++) {
    const source = 5 + index * 20, target = 5 + index * 19;
    adapted.set(packet.subarray(source, source + 13), target);
    adapted.set(packet.subarray(source + 14, source + 20), target + 13);
  }
  return adapted;
}

function modernMobileIncoming(packet) {
  const r = new PacketReader(packet);
  const w = new PacketWriter(packet.length + 32);
  w.writeBytes(r.readBytes(19));
  while (r.remaining >= 4) {
    const serial = r.readU32();
    w.writeU32(serial);
    if (!serial) break;
    const graphic = r.readU16(), layer = r.readU8();
    w.writeU16(graphic & 0x7fff);
    w.writeU8(layer);
    w.writeU16(graphic & 0x8000 ? r.readU16() : 0);
  }
  w.setU16At(1, w.length);
  return w.bytes();
}

export function classicPacketForClient(state, packet) {
  const version = state.clientVersion ?? (state.transportKind === 'tcp' ? LEGACY_VERSION : null);
  if (!version || !packet?.length) return packet;
  switch (packet[0]) {
    case 0xF3:
      if (packet.length !== 26) return packet;
      if (!clientVersionAtLeast(version, 7, 0, 0, 0)) return cached(packet, 'world-classic', () => legacyWorldItem(packet));
      if (!clientVersionAtLeast(version, 7, 0, 9, 0)) return cached(packet, 'world-sa', () => packet.slice(0, 24));
      break;
    case 0x24:
      if (packet.length === 9 && !clientVersionAtLeast(version, 7, 0, 9, 0)) {
        return cached(packet, 'container-classic', () => packet.slice(0, 7));
      }
      break;
    case 0x99:
      if (packet.length === 30 && !clientVersionAtLeast(version, 7, 0, 9, 0)) {
        return cached(packet, 'multi-classic', () => packet.slice(0, 26));
      }
      break;
    case 0xBA:
      if (packet.length === 10 && !clientVersionAtLeast(version, 7, 0, 9, 0)) {
        return cached(packet, 'arrow-classic', () => packet[1]
          ? packet.slice(0, 6) : Uint8Array.of(0xBA, 0, 0xff, 0xff, 0xff, 0xff));
      }
      if (packet.length === 6 && clientVersionAtLeast(version, 7, 0, 9, 0)) {
        return cached(packet, 'arrow-hs', () => Uint8Array.of(...packet, 0xff, 0xff, 0xff, 0xff));
      }
      break;
    case 0x25:
      if (packet.length === 21 && !clientVersionAtLeast(version, 6, 0, 1, 7)) {
        return cached(packet, 'item-no-grid', () => withoutGrid(packet));
      }
      break;
    case 0x3C:
      if (packet.length >= 5 && !clientVersionAtLeast(version, 6, 0, 1, 7)) {
        return cached(packet, 'contents-no-grid', () => withoutGrid(packet, true));
      }
      break;
    case 0x78:
      if (packet.length >= 23 && clientVersionAtLeast(version, 7, 0, 33, 1)) {
        return cached(packet, 'mobile-modern', () => modernMobileIncoming(packet));
      }
      break;
  }
  return packet;
}
