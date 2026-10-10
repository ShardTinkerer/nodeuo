// Shard-owned artwork stays separate from extracted Ultima Online assets.
// Only local catalog entries can be selected by dialogue metadata.
export const NPC_DIALOG_ART = Object.freeze({
  bank: '/custom/npc-dialog/bank-candlelight-v1.webp',
  town: '/custom/npc-dialog/town-blue-hour-v1.webp',
});

export function conversationArtwork(payload = {}) {
  const explicit = payload.dialogue?.scene;
  if (Object.hasOwn(NPC_DIALOG_ART, explicit)) return explicit;
  const title = String(payload.title ?? '');
  const bankingService = (Array.isArray(payload.actions) ? payload.actions : [])
    .some((action) => /\b(open bank|bank box|bank account)\b/i.test(String(action?.label ?? '')));
  return /\b(bank|banker|bankier)\b/i.test(title) || bankingService ? 'bank' : 'town';
}
