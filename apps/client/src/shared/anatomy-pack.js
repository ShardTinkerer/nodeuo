import { normalizeModel } from './model-catalogue.js';
import { VISUAL_KEY } from './model-rig.js';
import { anatomyKey } from './anatomy-key.js';

// A read-only local library, separate from the editable override budget.
// The lookup keys never become file paths. Only verified asset digests do.
export function anatomyRecords(index) {
  if (index?.schema !== 1 || !Array.isArray(index.entries) || index.entries.length > 2048)
    throw Error('Invalid anatomy index.');
  const known = new Set();
  return index.entries.map(({ key, asset, scale, material, faceCount, aliases }) => {
    if (
      typeof key !== 'string' ||
      key.length > 300 ||
      known.has(key) ||
      !Array.isArray(aliases) ||
      aliases.length > 2048
    )
      throw Error('Invalid anatomy profile.');
    const values = JSON.parse(key);
    if (
      !Array.isArray(values) ||
      values.length !== 6 ||
      !aliases.every((id) => typeof id === 'string' && VISUAL_KEY.test(id))
    )
      throw Error('Invalid anatomy names.');
    const [id, species] = values;
    known.add(key);
    const record = normalizeModel({
      kind: 'body',
      id,
      variant: 'species',
      match: species,
      shape: 'glb',
      pack: 'anatomy',
      license: 'Original',
      credit: 'NodeUO · Native anatomy',
      color: '#ffffff',
      scale,
      material,
      asset,
      faceCount,
      yaw: 0,
      lift: 0,
      strideLength: 2,
      footLock: false,
    });
    record.nativeSkin = true;
    return { key, aliases, record };
  });
}
// One imported mesh represents one specific profile. Another NPC with the
// same wire ID can have a different size, silhouette and action library.
const reference = new Map([
  [7, 'magincia-orc-captain'],
  [28, 'giant-spider'],
  [48, 'scorpion-giant'],
  [57, 'skeletal-knight'],
  [74, 'plague-imp'],
  [78, 'dark-guardian'],
  [148, 'skeletal-mage'],
  [181, 'orc-scout'],
  [234, 'great-hart'],
]);
export function attachAnatomy(table, records) {
  for (const { key, aliases, record } of records) {
    const id = record.id;
    let slot = table.get(id);
    if (slot && !(slot instanceof Map)) continue;
    if (!slot) table.set(id, (slot = new Map()));
    slot.set('skin/' + key, record);
    for (const alias of aliases) slot.set('skin-id/' + alias, record);
    const main = 'skin-main/' + record.match;
    if (
      aliases.length &&
      (!slot.has(main) ||
        aliases.includes(reference.get(id)) ||
        (!reference.has(id) && key === anatomyKey({ body: id, species: record.match })))
    )
      slot.set(main, record);
    const category = 'skin-species/' + record.match;
    if (!slot.has(category) || key === anatomyKey({ body: id, species: record.match }))
      slot.set(category, record);
  }
}
export function resolveAnatomy(slot, actor, starter) {
  if (!slot || !(slot instanceof Map)) return;
  const species = actor.species ?? (actor.humanoid ? 'person' : null);
  const family = slot.get('skin-species/' + species);
  if (!family) return starter;
  // A static skin cannot substitute the live clothing layers, player dyes
  // or the combined rider, saddle and mount pose. Keep their dynamic model.
  const person = actor.humanoid || species === 'humanoid';
  if (
    actor.ghost ||
    actor.mounted ||
    (person &&
      (actor.sitting ||
        actor.activity ||
        actor.talking ||
        actor.equip != null ||
        Object.keys(actor.gear ?? {}).length)) ||
    (actor.humanoid && (actor.self || actor.hue || actor.pack))
  )
    return;
  const match = actor.visualKey && slot.get('skin-id/' + actor.visualKey);
  const exact = match?.match === species ? match : slot.get('skin/' + anatomyKey(actor));
  if (
    starter &&
    actor.previewSource !== 'native' &&
    (!exact ||
      exact === slot.get('skin-main/' + species) ||
      (!actor.visualKey && !actor.mark && !actor.trait && !actor.variant && !actor.corvid))
  )
    return starter;
  return exact ?? family;
}
