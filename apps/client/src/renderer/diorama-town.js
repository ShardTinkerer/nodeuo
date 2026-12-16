import { simplifyRigMesh } from '../shared/model-rig.js';
import { livingScene } from '../world/living-scene.js';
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
  const task = livingScene(world).residents.find((r) => r.serial === actor.serial)?.task;
  switch (task) {
    case 'trade':
      return 'talking';
    case 'read':
      return 'reading';
    case 'hammer':
    case 'cook':
    case 'rebuild':
      return 'working';
    case 'sleep':
      return byBed(model.objects, actor) ? 'sleeping' : 'resting';
    case 'shelter':
      return 'resting';
    case 'walk':
      return;
  }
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

// State belongs to this particular override table. The previous frame only
// influences score near a boundary, so an old serial cannot reserve a slot.
const residents = new WeakMap();
export function budgetRigs(
  people,
  tables,
  now,
  still,
  limited,
  hideSelf = false,
  focus = 0,
  easeActors = false,
) {
  if (!tables?.body?.size || !people.length) return;
  const [eye] = people,
    candidates = [];
  const previous = residents.get(tables),
    next = new Map();
  const far = limited ? 8 : 12;
  for (const actor of people) {
    if (actor.mounted || actor.ghost || (hideSelf && actor.self)) continue;
    const record = resolveVariant(tables.body.get(actor.body), actor);
    if (!record?.asset && !record?.mesh?.rig) continue;
    const d = (actor.x - eye.x) ** 2 + (actor.z - eye.z) ** 2;
    actor.downgradeRig = true;
    delete actor.rigTime;
    delete actor.rigLod;
    if (tables.unavailableRig?.(record)) continue;
    const prior = previous?.get(actor.serial);
    const kept = prior?.record === record;
    if (d > (far + (kept ? 1 : 0)) ** 2) continue;
    const selected = actor.serial === focus;
    const responsive = actor.action || actor.flinch || actor.fall != null;
    const score = d - (selected ? 400 : 0) - (kept ? 2 : 0) - (responsive ? 5 : 0);
    const cost = record.faceCount ?? record.mesh?.faces.length / 4;
    candidates.push({ actor, d, cost, score, record, selected, prior: kept ? prior.lod : null });
  }
  let remaining = limited ? 8000 : 16000;
  for (const { actor, d, cost, record, selected, prior } of candidates.sort(
    (a, b) => a.score - b.score || a.actor.serial - b.actor.serial,
  )) {
    if (!(cost > 0) || remaining < 1) continue;
    const radius = (limited ? 3 : 6) + (prior === 0 ? 1 : 0);
    let faces = cost;
    if (record.mesh?.rig && (cost > remaining || (!selected && d > radius ** 2))) {
      const reduced = simplifyRigMesh(record.mesh);
      faces = reduced.faces.length / 4;
      if (faces < cost) actor.rigLod = 1;
    }
    if (faces > remaining || !faces) continue;
    remaining -= faces;
    next.set(actor.serial, { record, lod: actor.rigLod ?? 0 });
    delete actor.downgradeRig;
    delete actor.wildTick;
    const responsive = selected || actor.action || actor.flinch || actor.fall != null;
    const interval =
      easeActors && d > 36 && !responsive && !actor.stride
        ? 125
        : limited || (d > 36 && !responsive)
          ? 66
          : 33;
    actor.rigTime = still ? 0 : Math.floor(now / interval) * interval;
  }
  residents.set(tables, next);
}
