import { readFileSync } from 'node:fs';
import { MonsterRegistry } from '../../apps/server/src/world/monsters.js';
import { NpcRegistry } from '../../apps/server/src/world/npcs.js';
import register from '../../apps/scripts/src/npcs/00-servuo-mobile-catalog.js';

// Follow the server's real registration order and alias rules. Importing
// a concatenated list instead double counts the generated ServUO aliases.
export function loadBestiary() {
  const api = { monsters: new MonsterRegistry(), npcs: new NpcRegistry() };
  const authored = new Set();
  for (const key of ['monsters', 'npcs']) {
    const file = new URL(`../../apps/scripts/src/data/config/${key}.json`, import.meta.url);
    for (const template of JSON.parse(readFileSync(file, 'utf8'))) {
      api[key].register(template);
      authored.add(`${key}/${template.definitionId}`);
    }
  }
  register(api);
  return ['monsters', 'npcs'].flatMap((key) =>
    Array.from(api[key].templates.values(), ({ definitionId, bodyId, name }) => ({
      definitionId,
      bodyId,
      name,
      source: authored.has(`${key}/${definitionId}`) ? key : 'mobile-types',
      role: key === 'monsters' ? 'monster' : 'npc',
    })),
  );
}
