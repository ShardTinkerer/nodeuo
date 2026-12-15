// Classic archives can have a blank Bodyconv slot (anim5, entry 19) for
// Corporeal Brume. Keep a mist-like silhouette when no native art exists.
export const LEGACY_BODY_FALLBACK = Object.freeze({
  29: 211, 52: 51, 81: 80, 106: 12, 142: 42, 143: 42,
  235: 234, 236: 277, 239: 241, 260: 13, 268: 780,
});

// mobtypes.txt names the creature class. Flags can redirect its actual
// animation groups. Keep idle selection consistent for portraits, loading
// placeholders and full character animations. Custom banks declare their
// own group type independently of the installed Classic data.
export function animationBank(body, info) {
  const flags = info?.flags ?? 0;
  const type = info?.type?.toUpperCase();
  if (type === 'HUMAN' || type === 'EQUIPMENT') return 'people';
  if (type === 'ANIMAL' || type === 'MONSTER' || type === 'SEA' || type === 'SEAMONSTER') {
    if (flags & 0x10000) return 'uop';
    if (type === 'ANIMAL' && !(flags & 0x20)) return 'low';
    if (type === 'MONSTER' || type === 'ANIMAL') {
      if (flags & 0x400) return 'people';
      if (flags & 0x40) return 'low';
    }
    return 'high';
  }
  return body >= 400 ? 'people' : body >= 200 ? 'low' : 'high';
}

// Resolve chained AnimationSequence mappings without trusting a cycle.
export function animationAction(entry, group) {
  let id = group | 0;
  for (let i = 0; i < 4; i++) {
    const next = entry?.actionAliases?.[id];
    if (!Number.isInteger(next) || next === id) break;
    id = next;
  }
  return id;
}
