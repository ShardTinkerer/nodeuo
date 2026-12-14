// ServUO DisplayQuestionMenu and DisplayItemListMenu share one layout.
import { PacketReader, PacketWriter } from '../buffer.js';

function menuText(value) {
  const text = String(value ?? '').replace(/[^ -~]/gu, '?');
  if (text.length > 255) throw new RangeError('Classic menu text exceeds 255 bytes');
  return text;
}

/** Display a classic 0x7C menu. Strings represent plain question choices. */
export function displayMenu(dialogId, menuId, title, items) {
  if (!Array.isArray(items) || !items.length || items.length > 255) {
    throw new RangeError('Classic menus require 1 to 255 choices');
  }
  const w = new PacketWriter(256);
  const writeText = value => {
    const text = menuText(value);
    w.writeU8(text.length);
    w.writeAsciiFixed(text, text.length);
  };
  w.writeU8(0x7C); w.writeU16(0);
  w.writeU32(dialogId); w.writeU16(menuId);
  writeText(title);
  w.writeU8(items.length);
  for (const entry of items) {
    w.writeU16(entry.itemId ?? 0);
    w.writeU16(entry.hue ?? 0);
    writeText(typeof entry === 'string' ? entry : entry.label);
  }
  if (w.length > 65535) throw new RangeError('Classic menu exceeds one packet');
  w.setU16At(1, w.length);
  return w.bytes();
}

/** Read the fixed 13-byte 0x7D response. Index zero cancels the menu. */
export function readMenuResponse(packet) {
  if (packet.length !== 13 || packet[0] !== 0x7D) return null;
  const r = new PacketReader(packet);
  r.readU8();
  return { dialogId: r.readU32(), menuId: r.readU16(), index: r.readU16(), itemId: r.readU16(), hue: r.readU16() };
}

/** 0xA6 TipWindow. Type zero enables Previous and Next in classic clients. */
export function tipWindow(tipId, text, type = 0) {
  const body = String(text).replace(/\r?\n/g, '\r').replace(/[^\r -~]/gu, '?');
  if (body.length > 65525) throw new RangeError('Tip exceeds one packet');
  const w = new PacketWriter(10 + body.length);
  w.writeU8(0xA6); w.writeU16(10 + body.length);
  w.writeU8(type); w.writeU32(tipId);
  w.writeU16(body.length); w.writeAsciiFixed(body, body.length);
  return w.bytes();
}
