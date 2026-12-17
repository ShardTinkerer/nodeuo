// Health / status packets.
//
// - 0xA1 HealthUpdate: current/max HP for any mobile.
// - 0xA2 ManaUpdate: current/max mana.
// - 0xA3 StaminaUpdate: current/max stamina.
// - 0x11 MobileStatus: full status window (name, stats, gold, weight...).
//
// ServUO refs: Server/Network/Packets.cs — `HealthbarPoison`, `MobileStatus`,
// `ManaStatus`, `HealthUpdate`.

import { PacketWriter } from '../buffer.js';

/** 0xA1 — 9 bytes. */
export function healthUpdate({ serial, current, max }) {
  const w = new PacketWriter(9);
  w.writeU8(0xA1);
  w.writeU32(serial);
  w.writeU16(max & 0xFFFF);
  w.writeU16(current & 0xFFFF);
  return w.bytes();
}

/** 0xA2 — 9 bytes. */
export function manaUpdate({ serial, current, max }) {
  const w = new PacketWriter(9);
  w.writeU8(0xA2);
  w.writeU32(serial);
  w.writeU16(max & 0xFFFF);
  w.writeU16(current & 0xFFFF);
  return w.bytes();
}

/** 0xA3 — 9 bytes. */
export function staminaUpdate({ serial, current, max }) {
  const w = new PacketWriter(9);
  w.writeU8(0xA3);
  w.writeU32(serial);
  w.writeU16(max & 0xFFFF);
  w.writeU16(current & 0xFFFF);
  return w.bytes();
}

/**
 * 0x11 MobileStatus. Version 0 sends only the public status bar. The default
 * version 5 includes the character's own attributes, resists and damage.
 *
 * @param {Object} p
 * @param {number} p.serial
 * @param {string} p.name            30 chars ASCII
 * @param {number} p.hp
 * @param {number} p.hpMax
 * @param {boolean} [p.canRename]
 * @param {number} [p.sex]           0 = male, 1 = female
 * @param {number} [p.str]
 * @param {number} [p.dex]
 * @param {number} [p.int]
 * @param {number} [p.stam]
 * @param {number} [p.stamMax]
 * @param {number} [p.mana]
 * @param {number} [p.manaMax]
 * @param {number} [p.gold]
 * @param {number} [p.ar]
 * @param {number} [p.weight]
 * @param {number} [p.statCap]
 * @param {number} [p.followers]
 * @param {number} [p.followersMax]
 * @param {number} [p.version]
 */
export function mobileStatus(p) {
  const { serial, name, canRename = false, version = 0x05 } = p;
  // Avoid reallocating the common 91-byte self status and do not even read
  // private attributes when responding to a public status request.
  const w = new PacketWriter((version & 0xff) === 0 ? 43 : 91);
  w.writeU8(0x11);
  const lenPos = w.length;
  w.writeU16(0);
  w.writeU32(serial);
  w.writeAsciiFixed(name ?? '', 30);
  w.writeU16(p.hp & 0xFFFF);
  w.writeU16(p.hpMax & 0xFFFF);
  w.writeU8(canRename ? 1 : 0);
  w.writeU8(version & 0xff);
  if ((version & 0xff) >= 0x01) {
    const { sex = 0, str = 50, dex = 50, int: intel = 50, gold = 0, ar = 0, weight = 0 } = p;
    w.writeU8(sex & 0xff);
    w.writeU16(str & 0xFFFF);
    w.writeU16(dex & 0xFFFF);
    w.writeU16(intel & 0xFFFF);
    writeResource(w, p.stam, p.stamMax);
    writeResource(w, p.mana, p.manaMax);
    w.writeU32(gold >>> 0);
    w.writeU16(ar & 0xFFFF);
    w.writeU16(weight & 0xFFFF);
  }
  if ((version & 0xff) >= 0x04) {
    // CUO/ServUO place weightMax and race before statCap.
    const { weightMax = 0, race = 1, statCap = 225, followers = 0, followersMax = 5 } = p;
    w.writeU16(weightMax & 0xFFFF);
    w.writeU8(race & 0xff);
    w.writeU16(statCap & 0xFFFF);
    w.writeU8(followers & 0xff);
    w.writeU8(followersMax & 0xff);
  }
  if ((version & 0xff) >= 0x05) {
    const {
      fireResist = 0, coldResist = 0, poisonResist = 0, energyResist = 0,
      luck = 0, dmgMin = 0, dmgMax = 0, tithingPoints = 0,
    } = p;
    w.writeU16(fireResist   & 0xFFFF);
    w.writeU16(coldResist   & 0xFFFF);
    w.writeU16(poisonResist & 0xFFFF);
    w.writeU16(energyResist & 0xFFFF);
    w.writeU16(luck         & 0xFFFF);
    w.writeU16(dmgMin       & 0xFFFF);
    w.writeU16(dmgMax       & 0xFFFF);
    w.writeU32(tithingPoints >>> 0);
  }
  w.setU16At(lenPos, w.length);
  return w.bytes();
}

// Unlike 0xA1–0xA3, the status window puts the current value first.
function writeResource(writer, current = 50, maximum = 50) {
  writer.writeU16(current);
  writer.writeU16(maximum);
}
