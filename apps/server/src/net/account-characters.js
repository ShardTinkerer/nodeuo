// Durable character slots are independent of the current shard slot limit.
// Reducing a limit must never truncate a roster or reassign an existing slot.
import { createAccountCharacterDataSync, updateAccountCharacterDataSync } from '../world/sqlite-store.js';
import { serializeItem, serializeMobile } from '../world/persistence.js';
import { characterInventorySerials } from '../world/character-inventory.js';
import { acquireCharacterMutation, isCharacterMutationPending, releaseCharacterMutation } from './character-mutation-lock.js';

export const ACCOUNT_CHARACTER_ROSTER_VERSION = 1;

function mobileSerial(value) {
  const serial = Number(value);
  return Number.isInteger(serial) && serial > 0 && serial < 0x40000000 ? serial : 0;
}

function ownerName(state) {
  return String(state?.account?.username ?? state?.accountName ?? '').toLowerCase();
}

/** Normalize storage only. World ownership is checked when resolving slots. */
export function normalizeAccountCharacters(account) {
  if (!account) return [];
  const legacy = account.characterRosterVersion !== ACCOUNT_CHARACTER_ROSTER_VERSION;
  const seen = new Set();
  const characters = Array.from(Array.isArray(account.characters) ? account.characters : [], (entry) => {
    const serial = mobileSerial(entry?.mobileSerial);
    if (!serial || seen.has(serial)) return null;
    seen.add(serial);
    return { ...entry, mobileSerial: serial,
      ...(legacy ? { legacyBinding: true } : {}) };
  });
  const previous = mobileSerial(account.mobileSerial);
  if (legacy && previous && !seen.has(previous)) {
    let slot = characters.indexOf(null);
    if (slot < 0) slot = characters.length;
    characters[slot] = { mobileSerial: previous, legacyBinding: true };
  }
  account.characters = characters;
  account.characterRosterVersion = ACCOUNT_CHARACTER_ROSTER_VERSION;
  return characters;
}

function storageSignature(account) {
  return JSON.stringify([account.characterRosterVersion, account.characterRosterReconciled,
    account.mobileSerial, account.lastCharacterSlot, account.characters]);
}

function rejectedBindingReason(world, state, record) {
  const mobile = world?.mobiles?.get?.(record.mobileSerial);
  if (!mobile) return 'missing-entity';
  const owner = String(mobile.accountName ?? '').toLowerCase();
  if (owner && owner !== ownerName(state)) return 'foreign-owner';
  if (!owner && claimedByAnotherAccount(state, record.mobileSerial)) return 'conflicting-binding';
  return 'not-player';
}

function quarantineBinding(account, record, slot, reason) {
  const serialized = JSON.stringify(record);
  const original = serialized.length <= 4096 ? JSON.parse(serialized) : {
    mobileSerial: record.mobileSerial, name: String(record.name ?? '').slice(0, 120),
    originalJson: serialized.slice(0, 4096), truncated: true,
  };
  account.characterBindingRepairs = [
    ...(Array.isArray(account.characterBindingRepairs) ? account.characterBindingRepairs : []).slice(-31),
    { slot, mobileSerial: record.mobileSerial, reason, record: original, quarantinedAt: new Date().toISOString() },
  ];
}

function saveCharacterMetadata(state) {
  const saveDir = state.ctx?.accounts?.saveDir ?? state.ctx?.saveDir;
  if (saveDir) updateAccountCharacterDataSync(saveDir, { account: state.account, serialState: state.ctx?.world?.serial });
  else state.ctx?.accounts?.saveSync?.();
}

function claimedByAnotherAccount(state, serial) {
  const current = ownerName(state);
  for (const account of state?.ctx?.accounts?.accounts?.values?.() ?? []) {
    if (String(account?.username ?? '').toLowerCase() === current) continue;
    if (account?.characters?.some?.((entry) => mobileSerial(entry?.mobileSerial) === serial)
        || mobileSerial(account?.mobileSerial) === serial) return true;
  }
  return false;
}

function resolveBoundMobile(world, state, record) {
  const serial = mobileSerial(record?.mobileSerial);
  const mobile = serial ? world?.mobiles?.get?.(serial) : null;
  if (!mobile) return null;
  const owner = String(mobile.accountName ?? '').toLowerCase();
  if (owner && owner !== ownerName(state)) return null;
  if (owner === ownerName(state) && mobile.isPlayer) return mobile;
  // Old account rows explicitly identify their avatar. A display-name match
  // alone is never sufficient to adopt a player or an NPC from the world.
  const humanoid = [0x190, 0x191, 0x192, 0x193, 0x25d, 0x25e, 0x29a, 0x29b]
    .includes(mobile.bodyId ?? mobile.body);
  const knownNpc = mobile.npc || mobile.isNpc || mobile.npcType || mobile._npcKind
    || mobile.vendor || mobile.playerVendor || mobile.controlled
    || mobile.kind && mobile.kind !== 'player'
    || mobile.definitionId && mobile.definitionId !== 'player';
  if (!owner && record.legacyBinding && humanoid && !mobile.ai && !knownNpc
      && !claimedByAnotherAccount(state, serial)) {
    mobile.isPlayer = true;
    mobile.accountName = state.account?.username ?? state.accountName;
    return mobile;
  }
  return null;
}

/** Return actual owned avatars by stable slot, retaining holes and hidden slots. */
export function getAccountCharacters(world, state) {
  const account = state?.account;
  if (!account || !ownerName(state) || !world?.mobiles) return [];
  const before = storageSignature(account);
  const records = normalizeAccountCharacters(account);
  const characters = records.map((record) => resolveBoundMobile(world, state, record));
  const rejectedSerials = new Set();
  for (let slot = 0; slot < records.length; slot++) {
    const record = records[slot];
    if (!record || characters[slot]) continue;
    quarantineBinding(account, record, slot, rejectedBindingReason(world, state, record));
    world.serial?.observe?.(record.mobileSerial);
    rejectedSerials.add(record.mobileSerial);
    records[slot] = null;
  }
  const seen = new Set(records.filter(Boolean).map((record) => record.mobileSerial));
  // Reconcile marked legacy avatars missing from an account row. New avatars
  // always bind explicitly, so this fallback only runs while migrating saves.
  if (!account.characterRosterReconciled) {
    for (const mobile of world?.mobiles?.values?.() ?? []) {
      if (!mobile.isPlayer || String(mobile.accountName ?? '').toLowerCase() !== ownerName(state)
          || seen.has(mobile.serial >>> 0)) continue;
      let slot = records.indexOf(null);
      if (slot < 0) slot = records.length;
      records[slot] = { mobileSerial: mobile.serial >>> 0, name: mobile.name };
      characters[slot] = mobile;
      seen.add(mobile.serial >>> 0);
    }
    account.characterRosterReconciled = true;
  }
  for (let slot = 0; slot < records.length; slot++) {
    const mobile = characters[slot];
    if (!mobile) continue;
    records[slot].name = mobile.name ?? '';
    // Retain explicit legacy evidence: a migrated avatar can be rebound
    // before its updated ownership markers reach the next world checkpoint.
  }
  if (rejectedSerials.has(mobileSerial(account.mobileSerial))) {
    const nextSlot = characters.findIndex(Boolean);
    if (nextSlot < 0) delete account.mobileSerial;
    else account.mobileSerial = characters[nextSlot].serial >>> 0;
    account.lastCharacterSlot = Math.max(0, nextSlot);
  }
  if (storageSignature(account) !== before) saveCharacterMetadata(state);
  return Array.from(characters, (mobile) => mobile ?? null);
}

export function resolveAccountCharacter(world, state, slot) {
  if (!Number.isInteger(slot) || slot < 0) return null;
  return getAccountCharacters(world, state)[slot] ?? null;
}

/** Bind creation/selection, rolling back the account if persistence rejects it. */
export function bindAccountCharacter(state, mobile, slot) {
  if (isCharacterMutationPending(state?.account)) throw new Error('Character mutation is in progress');
  const account = state?.account;
  const serial = mobileSerial(mobile?.serial);
  if (!account || !serial || !Number.isInteger(slot) || slot < 0 || slot > 6) {
    throw new Error('Invalid account character binding');
  }
  const wantedOwner = ownerName(state);
  const actualOwner = String(mobile.accountName ?? '').toLowerCase();
  const explicitlyOwned = mobile.isPlayer === true && actualOwner === wantedOwner;
  if (!wantedOwner || actualOwner && actualOwner !== wantedOwner
      || !explicitlyOwned && claimedByAnotherAccount(state, serial)) {
    throw new Error('Character belongs to another account');
  }
  const before = storageSignature(account);
  const previous = { characters: account.characters, version: account.characterRosterVersion,
    reconciled: account.characterRosterReconciled, serial: account.mobileSerial,
    lastSlot: account.lastCharacterSlot, isPlayer: mobile.isPlayer, owner: mobile.accountName };
  const records = normalizeAccountCharacters(account);
  if (records[slot] && records[slot].mobileSerial !== serial
      || records.some((record, index) => index !== slot && record?.mobileSerial === serial)) {
    account.characters = previous.characters;
    account.characterRosterVersion = previous.version;
    throw new Error('Character slot is occupied');
  }
  while (records.length <= slot) records.push(null);
  records[slot] = { ...records[slot], mobileSerial: serial, name: mobile.name ?? '',
    created: records[slot]?.created ?? new Date().toISOString() };
  account.mobileSerial = serial; // Compatibility alias for the last selected avatar.
  account.lastCharacterSlot = slot;
  account.characterRosterReconciled = true;
  mobile.isPlayer = true;
  mobile.accountName = account.username ?? state.accountName;
  try {
    if (storageSignature(account) !== before || previous.isPlayer !== true || previous.owner !== mobile.accountName) {
      saveCharacterMetadata(state);
    }
  }
  catch (error) {
    account.characters = previous.characters;
    account.characterRosterVersion = previous.version;
    account.characterRosterReconciled = previous.reconciled;
    account.mobileSerial = previous.serial;
    account.lastCharacterSlot = previous.lastSlot;
    mobile.isPlayer = previous.isPlayer;
    mobile.accountName = previous.owner;
    throw error;
  }
  return mobile;
}

function newCharacterAccount(state, mobile, slot) {
  const account = state.account;
  const serial = mobileSerial(mobile?.serial);
  const actualOwner = String(mobile?.accountName ?? '').toLowerCase();
  const explicitlyOwned = mobile?.isPlayer === true && actualOwner === ownerName(state);
  if (!serial || !Number.isInteger(slot) || slot < 0 || slot > 6
      || !ownerName(state) || actualOwner && actualOwner !== ownerName(state)
      || !explicitlyOwned && claimedByAnotherAccount(state, serial)) throw new Error('Invalid character creation binding');
  const draft = { ...account };
  const records = normalizeAccountCharacters(draft);
  if (records[slot] || records.some((record) => record?.mobileSerial === serial)) {
    throw new Error('Character slot is occupied');
  }
  while (records.length <= slot) records.push(null);
  records[slot] = { mobileSerial: serial, name: mobile.name ?? '', created: new Date().toISOString() };
  draft.characterRosterReconciled = true;
  draft.mobileSerial = serial;
  draft.lastCharacterSlot = slot;
  return draft;
}

function restoreAccount(account, previous) {
  for (const key of Object.keys(account)) if (!Object.hasOwn(previous, key)) delete account[key];
  Object.assign(account, previous);
}

/** Initialize inside the persistence queue, commit avatar/inventory/roster
 * together, and only then let the caller publish enter-world packets.
 * Lightweight in-memory hosts retain a synchronous return value. */
export function createAccountCharacter(state, slot, createFactory) {
  const account = state?.account;
  if (!acquireCharacterMutation(account)) throw new Error('Character mutation is in progress');
  const execute = () => {
    const world = state.ctx?.world;
    if (state._closed || account.banned || !world || typeof createFactory !== 'function') {
      throw new Error('Character creation session is unavailable');
    }
    const limit = state.ctx?.config?.characterSlots ?? 5;
    const existing = getAccountCharacters(world, state);
    if (!Number.isInteger(slot) || slot < 0 || slot >= limit
        || existing.filter(Boolean).length >= limit || account.characters?.[slot]) {
      throw new Error('Character creation limit reached');
    }
    let mobile;
    let created = false;
    const nextMobile = world.serial?.nextMobile;
    try {
      mobile = createFactory();
      if (mobile?.then) throw new Error('Character initialization must be synchronous');
      if (!mobile?.serial || world.mobiles.get(mobile.serial) !== mobile
          || Number.isInteger(nextMobile) && mobile.serial < nextMobile) {
        throw new Error('Character factory did not create a new avatar');
      }
      created = true;
      const nextAccount = newCharacterAccount(state, mobile, slot);
      const serials = characterInventorySerials(world, mobile.serial);
      const rows = [{ kind: 'mobile', data: serializeMobile({ ...mobile,
        isPlayer: true, accountName: account.username ?? state.accountName }) }];
      for (const serial of serials.slice(1)) {
        rows.push({ kind: 'item', data: serializeItem(world.items.get(serial)) });
      }
      const saveDir = state.ctx.accounts?.saveDir ?? state.ctx.saveDir;
      if (saveDir) {
        createAccountCharacterDataSync(saveDir, { account: nextAccount, rows, serialState: world.serial });
      } else {
        const previous = { ...account };
        Object.assign(account, nextAccount);
        try { state.ctx.accounts?.saveSync?.(); }
        catch (error) { restoreAccount(account, previous); throw error; }
      }
      Object.assign(account, nextAccount);
      mobile.isPlayer = true;
      mobile.accountName = account.username ?? state.accountName;
      return mobile;
    } catch (error) {
      if (created) world.destroyMobile?.(mobile.serial);
      throw error;
    }
  };
  const journal = state.ctx?.world?.mutationJournal;
  if (journal?.runExclusive) {
    try { return Promise.resolve(journal.runExclusive(execute)).finally(() => releaseCharacterMutation(account)); }
    catch (error) { releaseCharacterMutation(account); throw error; }
  }
  try { return execute(); }
  finally { releaseCharacterMutation(account); }
}
