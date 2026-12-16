import { gameHour } from '../world/sky.js';
import { resolveVariant } from './diorama-overrides.js';

const furniture = new WeakMap();
function byBed(objects, actor) {
  if (!Array.isArray(objects)) return false;
  let beds = furniture.get(objects);
  if (!beds) {
    beds = objects.filter((o) => /\b(bed|bedroll|cot)\b/i.test(o.name));
    furniture.set(objects, beds);
  }
  return beds.some(
    (o) => (o.x - actor.x) ** 2 + (o.z - actor.z) ** 2 <= 0.36 && Math.abs(o.y - actor.y) < 0.8,
  );
}

// Purely local stage business. Dialogue, AI, opening hours and collision
// always come from the shard. Never move a vendor to put them to bed.
export function townActivity(world, model, actor, now) {
  if (actor.self || actor.ghost || actor.mounted || actor.stride || actor.warMode || actor.action) return;
  const mob = world.mobiles?.get(actor.serial);
  if (!mob || mob.hidden || mob.dead || mob.isPlayer) return;
  // Classic 0x78 has no NPC flag. A bare player name such as "Mage"
  // is insufficient evidence of an occupation or sleep schedule.
  if (!actor.visualKey && !mob.isNpc && !/^(?:a |an |the )|, the /i.test(mob.name ?? '')) return;
  const role = (actor.visualKey || mob.name || '').replaceAll('-', ' ');
  const hour = gameHour(world.skyClock, Date.now());
  const dark = hour == null ? (world.lightLevel ?? 0) > 12 : hour < 6 || hour >= 21;
  const beat = Math.floor((now + (actor.serial % 173) * 311) / 4200) % 5;
  if (/\b(guard|sentinel|watchman|watch captain)\b/i.test(role)) return 'guarding';
  if (dark && byBed(model.objects, actor)) return 'sleeping';
  if (/\b(innkeeper|bartender|barkeep|bard|town crier)\b/i.test(role))
    return beat < 2 ? 'talking' : beat === 4 ? 'working' : undefined;
  if (dark && !model.underground) return actor.sitting ? 'resting' : undefined;
  if (/\b(scribe|mage|healer|scholar|librarian|monk|banker)\b/i.test(role))
    return beat === 4 ? 'talking' : 'reading';
  if (
    /\b(smith|blacksmith|carpenter|cook|tailor|tinker|armorer|baker|carver|weaver|farmer|jeweler|miner)\b/i.test(
      role,
    )
  )
    return beat === 4 ? 'resting' : 'working';
  if (/\b(merchant|provisioner|vendor|trader|fishmonger)\b/i.test(role))
    return beat === 1 ? 'talking' : beat === 3 ? 'working' : undefined;
  return actor.sitting ? 'resting' : undefined;
}

// Prefer nearby actors irrespective of insertion order. Do not fetch a rig
// before it can enter the budget. Distances are in tiles, costs in faces.
export function budgetRigs(people, tables, now, still, limited, hideSelf = false) {
  if (!tables?.body?.size || !people.length) return;
  const [eye] = people,
    candidates = [];
  for (const actor of people) {
    if (actor.mounted || actor.ghost || (hideSelf && actor.self)) continue;
    const record = resolveVariant(tables.body.get(actor.body), actor);
    if (!record?.asset && !record?.mesh?.rig) continue;
    const d = (actor.x - eye.x) ** 2 + (actor.z - eye.z) ** 2;
    actor.downgradeRig = true;
    delete actor.rigTime;
    if (tables.unavailableRig?.(record)) continue;
    if (d <= (limited ? 64 : 144))
      candidates.push({ actor, d, cost: record.faceCount ?? record.mesh?.faces.length / 4 });
  }
  let remaining = limited ? 8000 : 16000;
  for (const { actor, d, cost } of candidates.sort((a, b) => a.d - b.d || a.actor.serial - b.actor.serial)) {
    if (!(cost > 0 && cost <= remaining)) continue;
    remaining -= cost;
    delete actor.downgradeRig;
    const interval = limited || d > 36 ? 66 : 33;
    actor.rigTime = still ? 0 : Math.floor(now / interval) * interval;
  }
}
