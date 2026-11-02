import { net } from '../net/net-client.js';
import { buildDeleteCharacter } from '../net/outgoing.js';
import { bus } from '../core/event-bus.js';

const REASONS = [
  'The password was rejected.', 'This character no longer exists.',
  'This character is currently being played.', 'This character is too young to delete.',
  'Deletion has been queued by the shard.', 'This shard cannot delete this character.',
];

export function installCharacterDeletion(scene, steps) {
  scene._sub('char:delete-ack', ({ status } = {}) => {
    if (scene._deletingSlot == null) return;
    scene._deletingSlot = null;
    scene._characterDeletionNotice = true;
    scene._showPopup(REASONS[status] ?? 'The shard rejected character deletion.',
      () => { scene._characterDeletionNotice = false; scene._setStep(steps.CharacterSelection); });
  });
}

/** The server owns deletion. Only a subsequent character-list update may
 * clear a slot; every 0x85 result code describes a refusal or queued action. */
export function confirmCharacterDeletion(scene, slot, steps) {
  const character = scene._characters[slot];
  if (!character?.name?.trim() || scene._deletingSlot != null) return;
  scene._showPopup(`Delete "${character.name}"?\nThis cannot be undone.`,
    () => scene._setStep(steps.CharacterSelection), () => {
      scene._characterDeletionNotice = false;
      scene._deletingSlot = slot;
      scene._setStep(steps.CharacterSelection);
      try {
        if (net.send(buildDeleteCharacter(slot, scene._password ?? '')) === false) throw new Error('Connection is closed');
        bus.emit('login:delete-character', { slot, name: character.name });
      } catch {
        scene._deletingSlot = null;
        scene._showPopup('Character deletion could not be sent. Reconnect and try again.',
          () => scene._setStep(steps.CharacterSelection));
      }
    });
}
