// ServUO Scripts/Items/Containers/Mahjong. Serial precedes the reserved
// byte and subcommand in both directions.
import { PacketReader, PacketWriter } from '../buffer.js';

export function mahjongPacket(serial, command, write = null) {
  const w = new PacketWriter(32);
  w.writeU8(0xDA); w.writeU16(0); w.writeU32(serial);
  w.writeU8(0); w.writeU8(command);
  write?.(w);
  w.setU16At(1, w.length);
  return w.bytes();
}

export function readMahjongPacket(packet) {
  if (packet.length < 9 || packet[0] !== 0xDA || ((packet[1] << 8) | packet[2]) !== packet.length) return null;
  const r = new PacketReader(packet);
  r.readU8(); r.readU16();
  const gameSerial = r.readU32();
  r.readU8();
  const sub = r.readU8();
  return { gameSerial, sub, r };
}

export function mahjongHandAt(x, y) {
  if (x >= 150 && x < 520) {
    if (y < 35) return 0;
    if (y > 605) return 2;
  }
  if (y >= 150 && y < 520) {
    if (x > 605) return 1;
    if (x < 35) return 3;
  }
  return -1;
}

export function moveMahjongTile(serial, tile, x, y, direction) {
  return mahjongPacket(serial, 0x17, w => {
    w.writeU8(tile.number); w.writeU8(tile.direction); w.writeU8(direction);
    w.writeU8(0); w.writeU8(1);
    w.writeU16(tile.y); w.writeU16(tile.x); w.writeU8(0);
    w.writeU16(y); w.writeU16(x); w.writeU8(0);
  });
}

export function decodeMahjongTable(packet) {
  const frame = readMahjongPacket(packet);
  if (!frame) return null;
  const { gameSerial, sub, r } = frame;
  const info = { gameSerial, sub };
  if (sub === 0x19 || sub === 0x1A) return r.remaining === 0 ? info : null;
  if (sub === 2 && r.remaining >= 2) {
    r.readU8();
    const count = r.readU8();
    if (count > 4 || r.remaining !== count * 45) return null;
    info.players = [];
    for (let i = 0; i < count; i++) {
      const serial = r.readU32(), dealer = r.readU8() === 1, seat = r.readU8(), score = r.readU32();
      r.readU16(); r.readU8();
      const publicHand = !!r.readU8(), name = r.readAsciiFixed(30), absent = !!r.readU8();
      info.players.push({ serial, dealer, seat, score, publicHand, name, absent });
    }
  } else if (sub === 5 && r.remaining === 16) {
    r.readU16(); r.readU8();
    info.showScores = !!(r.readU8() & 1);
    info.dice = [r.readU8(), r.readU8()];
  } else if (sub === 3 || (sub === 4 && r.remaining >= 2)) {
    const count = sub === 3 ? 1 : r.readU16();
    if (count > 136 || r.remaining !== count * 9) return null;
    info.tiles = [];
    for (let i = 0; i < count; i++) {
      const number = r.readU8(), value = r.readU8(), y = r.readU16(), x = r.readU16();
      const level = r.readU8(), direction = r.readU8(), flipped = !!(r.readU8() & 16);
      info.tiles.push({ number, value, x, y, level, direction, flipped });
    }
  } else return null;
  return info;
}
