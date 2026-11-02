import { getAccountCharacters } from '../net/account-characters.js';

/** Use game login ownership rules, retaining stable slot IDs and holes. */
export function resolveAdminCharacters({ world, accounts }, sessionAccount, preferredSlot) {
  if (!sessionAccount) return [];
  const accountName = String(sessionAccount).toLowerCase();
  const account = accounts?.accounts?.get?.(accountName);
  if (!account) return [];
  const result = getAccountCharacters(world, {
    account, accountName: account.username, ctx: { accounts },
  }).map((mobile, slot) => mobile ? {
    slot, name: mobile.name ?? '?', mobileSerial: mobile.serial >>> 0,
    mob: mobile, online: !!mobile.client && !mobile.client._closed,
  } : null).filter(Boolean);
  result.sort((a, b) => Number(b.online) - Number(a.online));
  if (preferredSlot != null && !Number.isNaN(preferredSlot)) {
    if (!Number.isInteger(preferredSlot) || preferredSlot < 0) return [];
    const preferred = result.find((character) => character.slot === preferredSlot);
    return preferred ? [preferred] : [];
  }
  return result;
}
