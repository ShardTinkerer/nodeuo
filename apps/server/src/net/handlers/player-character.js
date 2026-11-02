import {
  CharacterDeleteResult, characterDeleteResult, characterListUpdate,
  CharacterListFlags, ClientFlags, DEFAULT_FEATURES, loginReject,
  LoginRejectReason, PacketReader,
} from '@uo/protocol';
import { Stage } from '../net-state.js';
import { clientVersionAtLeast } from '../client-version.js';
import { bindAccountCharacter, getAccountCharacters, resolveAccountCharacter } from '../account-characters.js';
import { deleteAccountCharacter, isCharacterMutationPending } from '../character-deletion.js';

const BASE_FEATURES = DEFAULT_FEATURES & ~(ClientFlags.SixthChar | ClientFlags.SeventhChar);
const BASE_LIST_FLAGS = CharacterListFlags.SingleCharacter
  & ~(CharacterListFlags.SingleChar | CharacterListFlags.SlotLimit);

export function configuredCharacterSlots(state) {
  const value = Number(state.ctx?.config?.characterSlots ?? 5);
  return Number.isInteger(value) && value >= 1 && value <= 7 ? value : 5;
}

export function clientCharacterCapacity(state) {
  const version = state.clientVersion;
  if (!version) return state.transportKind === 'tcp' ? 5 : 7;
  if (clientVersionAtLeast(version, 7, 0, 0, 0)) return 7;
  return clientVersionAtLeast(version, 5, 0, 2, 0) ? 6 : 5;
}

/** Preserve occupied slots when an operator lowers the creation limit. The
 * classic wire pads to at least five entries; only the private, negotiated
 * character-selection hello advertises exact creation limits of two to four. */
export function characterPresentation(state) {
  const owned = getAccountCharacters(state.ctx.world, state);
  const capacity = clientCharacterCapacity(state);
  const limit = configuredCharacterSlots(state);
  const characters = owned.slice(0, capacity);
  let highest = -1;
  let count = 0;
  for (let slot = 0; slot < owned.length; slot++) {
    if (owned[slot]) { count++; if (slot < capacity) highest = slot; }
  }
  const slots = Math.min(capacity, Math.max(5, limit, highest + 1));
  let flags = BASE_LIST_FLAGS;
  let features = BASE_FEATURES;
  if (slots >= 6) { flags |= CharacterListFlags.SixthCharSlot; features |= ClientFlags.SixthChar; }
  if (slots >= 7) { flags |= CharacterListFlags.SeventhChar; features |= ClientFlags.SeventhChar; }
  if (limit === 1 && count <= 1 && highest <= 0) flags |= CharacterListFlags.SingleChar | CharacterListFlags.SlotLimit;
  const previous = characters.findIndex((mobile) => mobile?.serial === state.account?.mobileSerial);
  const first = characters.findIndex(Boolean);
  return { characters, slots, limit, flags, features, lastSlot: previous >= 0 ? previous : first >= 0 ? first : 0xffff };
}

function rejectCharacterRequest(state, reason = LoginRejectReason.BadCommunication) {
  state.send(loginReject(reason));
  state.close('invalid character request');
  return false;
}

function accountInUse(state) {
  return isCharacterMutationPending(state.account)
    || getAccountCharacters(state.ctx.world, state).some((mobile) => mobile?.client
      && mobile.client !== state && !mobile.client._closed);
}

function rejectCharacterChoice(state, code) {
  // 0x53 PopupMessage keeps the authenticated selection session open. A
  // legitimate client may hold a stale roster or expose five native slots
  // while this shard permits only two; that is not an authentication error.
  state.send(Uint8Array.of(0x53, code));
  refreshRoster(state);
  return false;
}

export function selectedPlayerMobile(state, packet) {
  const reader = new PacketReader(packet);
  reader.skip(65); // opcode, pattern, display name, client flags and reserved bytes
  const slot = reader.readU32();
  if (slot >= clientCharacterCapacity(state)) return rejectCharacterRequest(state);
  if (accountInUse(state)) return rejectCharacterChoice(state, 5);
  const mobile = resolveAccountCharacter(state.ctx.world, state, slot);
  if (!mobile) return rejectCharacterRequest(state);
  state.characterSlot = slot;
  return mobile;
}

export function allowCharacterCreation(state, choice) {
  if (!state.account) return rejectCharacterRequest(state);
  if (accountInUse(state)) return rejectCharacterChoice(state, 5);
  const slot = choice.characterSlot;
  if (!Number.isInteger(slot) || slot < 0 || slot >= clientCharacterCapacity(state)) return rejectCharacterRequest(state);
  const limit = Math.min(configuredCharacterSlots(state), clientCharacterCapacity(state));
  const characters = getAccountCharacters(state.ctx.world, state);
  if (!Number.isInteger(slot) || slot < 0 || slot >= limit
      || characters[slot] || state.account?.characters?.[slot]
      || characters.filter(Boolean).length >= configuredCharacterSlots(state)) {
    return rejectCharacterChoice(state, 2);
  }
  state.characterSlot = slot;
  return true;
}

/** Legacy callers resolve the active/last-played character; explicit wire
 * selection always supplies its real slot instead of matching a display name. */
export function resolvePlayerMobile(world, state) {
  if (Number.isInteger(state.characterSlot)) return resolveAccountCharacter(world, state, state.characterSlot);
  const characters = getAccountCharacters(world, state);
  return characters.find((mobile) => mobile?.serial === state.account?.mobileSerial)
    ?? characters.find(Boolean) ?? null;
}

export function bindSelectedCharacter(state, mobile) {
  bindAccountCharacter(state, mobile, state.characterSlot ?? 0);
}

export function failCharacterCreation(state, mobile, error) {
  if (mobile && state.ctx.world.mobiles.has(mobile.serial)) state.ctx.world.destroyMobile(mobile.serial);
  console.error('[character-create] failed:', error?.message ?? error);
  if (!state._closed) rejectCharacterRequest(state);
  return false;
}

const DELETE_REASON = Object.freeze({
  'not-found': CharacterDeleteResult.CharNotExist,
  'in-use': CharacterDeleteResult.CharBeingPlayed,
  'too-young': CharacterDeleteResult.CharTooYoung,
});

function refreshRoster(state) {
  if (state._closed || state.stage !== Stage.CharList) return;
  const presentation = characterPresentation(state);
  state.send(characterListUpdate(presentation.characters, presentation.slots));
}

/** Success is the authoritative 0x86 roster refresh. 0x85 contains only UO
 * refusal/queued codes, so there is no invented success status. */
export function handleDeleteCharacter(state, packet) {
  if (state.stage !== Stage.CharList || !state.account || state._characterDeletePending) return;
  const reader = new PacketReader(packet);
  reader.skip(31); // opcode and obsolete password field (session is already authenticated)
  const slot = reader.readU32();
  if (slot >= clientCharacterCapacity(state)) {
    state.send(characterDeleteResult(CharacterDeleteResult.CharNotExist));
    refreshRoster(state);
    return;
  }
  state._characterDeletePending = true;
  const finish = (result) => {
    if (state._closed || state.stage !== Stage.CharList) return;
    if (!result.ok) state.send(characterDeleteResult(DELETE_REASON[result.reason] ?? CharacterDeleteResult.BadRequest));
    refreshRoster(state);
  };
  // Invoke synchronously so the account-wide mutation lock is acquired before
  // another coalesced Play/Create packet can enter its handler.
  try {
    const deletion = deleteAccountCharacter(state, slot);
    return Promise.resolve(deletion).then(finish, (error) => {
      console.error('[character-delete] failed:', error);
      finish({ ok: false, reason: 'save-failed' });
    }).finally(() => { state._characterDeletePending = false; });
  } catch (error) {
    state._characterDeletePending = false;
    console.error('[character-delete] failed:', error);
    finish({ ok: false, reason: 'save-failed' });
  }
}
