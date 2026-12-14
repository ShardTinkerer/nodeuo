import { removeEntity } from '@uo/protocol';
import { deleteAccountCharacterDataSync } from '../world/sqlite-store.js';
import { getAccountCharacters } from './account-characters.js';
import { characterInventorySerials } from '../world/character-inventory.js';
import { acquireCharacterMutation, releaseCharacterMutation } from './character-mutation-lock.js';

export { isCharacterMutationPending } from './character-mutation-lock.js';

function cleanupNotification(label, callback) {
  try { callback(); }
  catch (error) { console.error(`[character-delete] ${label}:`, error?.message ?? error); }
}

function dependencyReason(world, mobile) {
  const serial = mobile.serial >>> 0;
  if (mobile.commissionBook?.credit > 0 || world._commissions?.orders?.some(order => order.author === serial)) {
    return 'Settle your posted orders and withdraw your [commission credit before deleting this character.';
  }
  const activities = world._gameSystemRuntime?.instances?.values?.()
    ?? world._persistedGameSystems?.instances ?? [];
  for (const activity of activities) {
    if (['completed', 'failed', 'cancelled'].includes(activity.status)) continue;
    const participating = activity.participants?.has?.(serial)
      || Array.isArray(activity.participants) && activity.participants.some((row) => (row.serial >>> 0) === serial);
    if (participating) return 'Leave your active activities before deleting this character.';
  }
  for (const house of world._houseRegistry?.houses?.values?.() ?? []) {
    if ((house.ownerSerial >>> 0) === serial) return 'Transfer or demolish your house before deleting this character.';
  }
  for (const other of world.mobiles.values()) {
    if ((other.controlMaster >>> 0) === serial || (other.summonedBy >>> 0) === serial) {
      return 'Release your controlled pets and summons before deleting this character.';
    }
    if ((other.playerVendor?.ownerSerial >>> 0) === serial) {
      return 'Dismiss your player vendors before deleting this character.';
    }
  }
  if (mobile.stabled?.some?.(Boolean) || mobile._stable?.some?.(Boolean)) {
    return 'Claim and release your stabled pets before deleting this character.';
  }
  for (const item of world.items.values()) {
    if ((item.boat?.ownerSerial >>> 0) === serial || ((item._multiAcl?.owner?.serial ?? item._multiAcl?.owner) >>> 0) === serial
        || (item._multiAcl?.ownerSerial >>> 0) === serial
        || (item.playerVendor?.ownerSerial >>> 0) === serial) {
      return 'Transfer your world property before deleting this character.';
    }
  }
  for (const lot of world._auctionHouse?.lots?.values?.() ?? []) {
    const refund = lot.pendingRefunds?.some?.((row) => !row.delivered && ((row.bidder >>> 0) === serial || (row.serial >>> 0) === serial));
    const seller = (lot.consignerSerial >>> 0) === serial;
    const bidder = (lot.currentBidder >>> 0) === serial;
    const unsettled = lot.status === 'open' && (seller || bidder);
    const payout = lot.status === 'sold' && seller && !lot.payoutDelivered;
    const item = !lot.itemDelivered && (lot.status === 'expired' && seller || lot.status === 'sold' && bidder);
    if (unsettled || payout || item || refund) {
      return 'Settle and claim your auction lots and bids before deleting this character.';
    }
  }
  return null;
}

function forgetReferences(state, mobile) {
  const world = state.ctx.world;
  const serial = mobile.serial >>> 0;
  // Leave while the avatar is still addressable; destroy hooks also perform
  // their canonical cleanup, and the explicit calls are idempotent.
  cleanupNotification('guild cleanup', () => state.ctx.guildRegistry?.leave?.(serial));
  cleanupNotification('party cleanup', () => (state.ctx.partyRegistry ?? world._partyRegistry)?.leave?.(serial));
  const guilds = state.ctx.guildRegistry?.byName;
  for (const [name, guild] of guilds ?? []) {
    guild.members?.delete?.(serial);
    if (guild.members?.size === 0) guilds.delete(name);
  }
  for (const party of (state.ctx.partyRegistry ?? world._partyRegistry)?.parties ?? []) {
    party.pending?.delete?.(serial);
    for (const [invitee, invite] of party.pending ?? []) {
      if ((invite?.leader ?? invite) === serial) party.pending.delete(invitee);
    }
  }
  for (const house of world._houseRegistry?.houses?.values?.() ?? []) {
    for (const key of ['coowners', 'friends', 'bans', 'accessList']) house[key]?.delete?.(serial);
  }
  world._houseRegistry?.markChanged?.();
}

/** Delete an offline, unencumbered avatar and its personal inventory. Shared
 * account progression and every other character/slot are preserved. */
export async function deleteAccountCharacter(state, slot) {
  const account = state?.account;
  if (!account || !Number.isInteger(slot) || slot < 0 || slot > 6) return { ok: false, reason: 'not-found' };
  if (!acquireCharacterMutation(account)) return { ok: false, reason: 'in-use' };
  try {
    const execute = () => {
      const world = state.ctx?.world;
      if (!world?.destroyMobile || state._closed || account.banned) return { ok: false, reason: 'bad-request' };
      const mobile = getAccountCharacters(world, state)[slot];
      if (!mobile) return { ok: false, reason: 'not-found' };
      const owner = String(account.username ?? state.accountName).toLowerCase();
      for (const other of world.mobiles.values()) {
        if (other.isPlayer && String(other.accountName ?? '').toLowerCase() === owner
            && other.client && !other.client._closed) return { ok: false, reason: 'in-use' };
      }
      const message = dependencyReason(world, mobile);
      if (message) return { ok: false, reason: 'restricted', message };
      const serials = characterInventorySerials(world, mobile.serial >>> 0);
      const characters = account.characters.map((entry, index) => index === slot ? null : entry);
      const nextSlot = characters.findIndex(Boolean);
      const nextAccount = { ...account, characters,
        mobileSerial: nextSlot < 0 ? undefined : characters[nextSlot].mobileSerial,
        lastCharacterSlot: nextSlot < 0 ? 0 : nextSlot };
      const saveDir = state.ctx.accounts?.saveDir ?? state.ctx.saveDir;
      if (saveDir) {
        deleteAccountCharacterDataSync(saveDir, { account: nextAccount, serials, serialState: world.serial });
      } else {
        // Lightweight in-memory hosts can provide their own account writer.
        // The deployed AccountDB always has saveDir and uses the transaction.
        const previous = { characters: account.characters, mobileSerial: account.mobileSerial,
          lastCharacterSlot: account.lastCharacterSlot };
        Object.assign(account, nextAccount);
        try { state.ctx.accounts?.saveSync?.(); }
        catch (error) { Object.assign(account, previous); throw error; }
      }
      Object.assign(account, nextAccount);
      cleanupNotification('reference cleanup', () => forgetReferences(state, mobile));
      // Destroy in postorder explicitly: World.destroyMobile uses indexes as
      // an accelerator, while the plan above also catches unindexed children.
      for (let index = serials.length - 1; index > 0; index--) world.destroyItem(serials[index]);
      world.destroyMobile(mobile.serial);
      const bytes = removeEntity(mobile.serial);
      for (const observer of state.ctx.connections ?? []) {
        if (observer !== state && !observer._closed && observer.mobile) {
          cleanupNotification('observer notification', () => observer.send?.(bytes));
        }
      }
      cleanupNotification('deletion event', () => world.events?.emit?.('character:deleted', {
        serial: mobile.serial, account: account.username, slot }));
      return { ok: true, serial: mobile.serial, removedItems: serials.length - 1 };
    };
    const journal = state.ctx?.world?.mutationJournal;
    return journal?.runExclusive ? await journal.runExclusive(execute) : execute();
  } catch (error) {
    console.error('[character-delete] durable deletion failed:', error?.message ?? error);
    return { ok: false, reason: 'save-failed' };
  } finally { releaseCharacterMutation(account); }
}
