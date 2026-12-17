// Training targets and fixtures need a registered, stationary behavior.
export const idleBehavior = { name: 'idle', tick() {} };

// Only names with a matching implementation are valid overrides. A bad XML
// directive must not replace a working binding with an inert one on restart.
const aliases = new Map([
  ['melee', 'aggressive'],
  ['necromancer', 'necro'],
  ['berserker', 'berserk'],
  ['orcscout', 'orc-scout'],
  ['healer', 'combat-healer'],
  ['factionguard', 'faction-guard'],
]);

export function resolveBehavior(ai, name) {
  if (typeof name !== 'string') return null;
  const raw = name.trim();
  if (ai.behaviors.has(raw)) return raw;
  const key = raw.toLowerCase().replace(/^(?:aitype\.)?ai_/, '');
  const canonical = aliases.get(key) ?? key;
  return ai.behaviors.has(canonical) ? canonical : null;
}

export function bindNpc(ai, mob, requested) {
  const name = resolveBehavior(ai, requested);
  if (!name || mob.client || mob.isPlayer || (mob.controlled && mob.controlMaster)) return false;
  ai.attach(mob, name, {
    kind: mob.kind ?? mob.definitionId,
    home: { x: mob.homeX ?? mob.x, y: mob.homeY ?? mob.y },
    targetSerial: 0,
  });
  mob.combatant = 0;
  mob.aiBehavior = name;
  ai.world?.markEntityProperties?.(mob, 'mobile');
  return true;
}
