import { net } from '../net/net-client.js';

const CONNECTION_ERRORS = {
  0: 'The character password was rejected.',
  1: 'This character no longer exists.',
  2: 'This character slot is occupied or the shard creation limit has been reached.',
  3: 'The character could not enter this shard.',
  4: 'The character could not enter this shard.',
  5: 'Another character on this account is already online.',
  6: 'The character session could not be synchronized.',
  7: 'The connection was idle for too long.',
  8: 'The character could not enter this shard.',
  9: 'A character transfer is in progress.',
  10: 'The character name is invalid.',
};
const ACCOUNT_ERRORS = {
  0: 'Invalid account or credentials.', 1: 'Someone is using this account.',
  2: 'Your account has been blocked.', 3: 'Bad password.',
  4: 'Bad communication.', 5: 'The account concurrency limit has been reached.',
  6: 'The account time limit has been reached.', 7: 'Account authentication failed.',
  8: 'Could not connect to this shard.', 0xfe: 'Idle for too long.', 0xff: 'Bad communication.',
};

export function showLoginRejection(scene, info, steps) {
  const characterError = info.source === 'connection-error';
  const message = (characterError ? CONNECTION_ERRORS : ACCOUNT_ERRORS)[info.reason | 0]
    ?? `The shard rejected this request (code ${info.reason}).`;
  const roster = characterError && [steps.CharacterSelection, steps.CharacterCreation, steps.CharacterCreationDone, steps.EnteringBritania].includes(scene._step);
  scene._characterRosterNotice = roster;
  scene._showPopup(message, () => {
    scene._characterRosterNotice = false;
    scene._setStep(roster && net.state === 'open' ? steps.CharacterSelection : steps.Main);
  });
}
