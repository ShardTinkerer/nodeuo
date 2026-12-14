import { registerWorldContentSeed } from '../_world-content.js';
import { ROOM_ITEMS } from '../items/scripts/world/underworld-room.js';
import { CITADEL_ITEMS, CITADEL_QUESTS, citadelLoot, registerCitadelMonsters } from '../items/scripts/world/citadel.js';
import { PRIDE, registerRescue } from '../items/scripts/world/kurak.js';

const stations = [...ROOM_ITEMS, ...CITADEL_ITEMS];

export default function register(api) {
  const ml = api.mlQuests ?? api.systems?.mlQuests;
  if (!ml?.registerQuest) return () => {};
  const unregisterSect = registerCitadelMonsters(api);
  const unregisterRescue = registerRescue(api);
  const registrations = [];
  for (const def of [PRIDE,...CITADEL_QUESTS]) {
    const prior = ml.getQuest(def.id);
    // The automatic extraction of PrideOfTheAmbushQuest has no objectives.
    // Replace that placeholder only, retaining authored shard overrides.
    if (prior && !(prior.extracted && !prior.objectives.length)) continue;
    const active = prior ? ml.replaceQuest(def) : ml.registerQuest(def);
    registrations.push({prior,active});
  }
  const onKill = event => citadelLoot(api,event);
  api.events?.on?.('mobile:killed',onKill);
  const find = row => api.game.findItem(i => i.definitionId === row.definitionId && i.map === row.map &&
    !i.parent && i.x === row.x && i.y === row.y && i.script === row.script);
  const unseed = registerWorldContentSeed(api,'xml-dungeon-landmarks',{
    apply({facets}={}) {
      let added=0, failed=0;
      for (const row of stations) {
        if ((facets && !facets.includes(row.map)) || find(row)) continue;
        if (api.game.item.create({...row})) added++;
        else failed++;
      }
      return {added,failed};
    },
    remove({facets}={}) {
      let removed=0;
      for (const row of stations) {
        if (facets && !facets.includes(row.map)) continue;
        const item = find(row);
        if (item && api.game.item.destroy(item)) removed++;
      }
      return {removed};
    },
  });
  return () => {
    unseed();
    unregisterSect?.();
    unregisterRescue();
    api.events?.off?.('mobile:killed',onKill);
    for (const {prior,active} of registrations) {
      if (ml.getQuest(active.id)!==active) continue;
      if (prior) ml.replaceQuest(prior);
      else ml.unregisterQuest(active.id);
    }
  };
}
