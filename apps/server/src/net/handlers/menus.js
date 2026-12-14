import { displayMenu, readMenuResponse, tipWindow } from '@uo/protocol';

let nextDialog = 0;
const MAX_MENUS = 16;
const MENU_TTL_MS = 120_000;

function active(state) {
  return !state._closed && state.mobile?.client === state;
}

export function openMenu(state, { title, items, menuId = 0, onResponse, onCancel }) {
  if (!active(state)) return null;
  nextDialog = (nextDialog + 1) & 0x7fffffff || 1;
  // ServUO reserves the high bit for item lists. Question serials stay positive.
  const dialogId = (nextDialog | (items[0]?.itemId ? 0x80000000 : 0)) >>> 0;
  const packet = displayMenu(dialogId, menuId, title, items);
  const menus = state._classicMenus ??= new Map();
  const now = Date.now();
  for (const [id, menu] of menus) {
    if (menu.expires <= now || menus.size >= MAX_MENUS) menus.delete(id);
    else break;
  }
  menus.set(dialogId, {
    owner: state.mobile, menuId: menuId & 0xffff, length: items.length, onResponse, onCancel, expires: now + MENU_TTL_MS,
  });
  state.send(packet);
  return dialogId;
}

export function handleMenuResponse(state, packet) {
  if (!active(state)) return;
  const response = readMenuResponse(packet);
  const menu = response && state._classicMenus?.get(response.dialogId);
  if (!menu || menu.menuId !== response.menuId || state.mobile !== menu.owner) return;
  state._classicMenus.delete(response.dialogId);
  if (menu.expires <= Date.now()) return;
  // Never authorize an action from a client-supplied graphic or hue.
  if (response.index > 0 && response.index <= menu.length) {
    return menu.onResponse?.(state, response.index - 1);
  }
  return menu.onCancel?.(state);
}

export function showTips(state, pages, index = 0) {
  if (!active(state) || !Array.isArray(pages) || pages.length > 65535
      || !Number.isInteger(index) || index < 0 || index >= pages.length) return;
  const packet = tipWindow(index + 1, pages[index]);
  state._classicTips = { owner: state.mobile, pages, index };
  state.send(packet);
}

export function handleTipRequest(state, packet) {
  const tips = state._classicTips;
  if (!tips || !active(state) || tips.owner !== state.mobile || packet.length !== 4) return;
  const previous = (packet[1] << 8) | packet[2];
  if (previous !== tips.index + 1 || packet[3] > 1) return;
  const count = tips.pages.length;
  const index = (tips.index + count + (packet[3] ? 1 : -1)) % count;
  showTips(state, tips.pages, index);
}
