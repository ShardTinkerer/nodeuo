import { net } from '../net/net-client.js';
import { MAX_CHAR_SLOTS } from './login-character-creation.js';

export function characterCreationLimit(scene) {
  const wireLimit = Math.min(MAX_CHAR_SLOTS, Math.max(1, scene._slotCount || MAX_CHAR_SLOTS),
    scene._rosterWireCount || MAX_CHAR_SLOTS);
  const exact = net.nodeUOJsonTransport && net.nodeUONegotiated ? net.nodeUOCharacterSlots : null;
  return Number.isInteger(exact) && exact >= 1 && exact <= MAX_CHAR_SLOTS
    ? Math.min(wireLimit, exact) : wireLimit;
}

export function availableCharacterSlot(scene, preferred = scene._chosenSlot) {
  const limit = characterCreationLimit(scene);
  if ((scene._characters ?? []).filter((character) => character?.name?.trim()).length >= limit) return -1;
  const empty = (slot) => !scene._characters?.[slot]?.name?.trim();
  if (Number.isInteger(preferred) && preferred >= 0 && preferred < limit && empty(preferred)) return preferred;
  for (let slot = 0; slot < limit; slot++) if (empty(slot)) return slot;
  return -1;
}

export function visibleCharacterSlots(scene) {
  const limit = characterCreationLimit(scene);
  return (scene._characters ?? []).slice(0, Math.min(scene._slotCount || MAX_CHAR_SLOTS, scene._rosterWireCount || MAX_CHAR_SLOTS))
    .map((character, slot) => ({ ...character, slot }))
    .filter((character) => character.slot < limit || character.name?.trim());
}

export function receiveCharacterRoster(scene, info, steps) {
  scene._cities = info.cities ?? scene._cities;
  scene._slotCount = Math.min(MAX_CHAR_SLOTS, Math.max(1, info.slotCount | 0 || scene._slotCount || MAX_CHAR_SLOTS));
  scene._rosterWireCount = info.characters?.length ?? scene._slotCount;
  scene._characters = Array.from({ length: Math.max(info.characters?.length ?? 0, scene._slotCount) }, (_, slot) => ({
    ...info.characters?.[slot], slot, name: info.characters?.[slot]?.name ?? '',
  }));
  scene._deletingSlot = null;
  if (!scene._characters[scene._chosenSlot]?.name?.trim()) scene._chosenSlot = null;
  // Some shards send a roster immediately after a deletion refusal. Keep the
  // explanation visible and use the new authoritative list when it is closed.
  if ((scene._characterDeletionNotice || scene._characterRosterNotice) && scene._step === steps.PopUpMessage) return;
  if (scene._step === steps.CharacterSelection) scene._renderCharacterSelection();
  else scene._setStep(steps.CharacterSelection);
}
