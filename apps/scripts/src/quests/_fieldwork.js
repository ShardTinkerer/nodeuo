// The journal, the kill hook and the NPC dialogue all use the same routes.
// A kill can yield a quest item only while that quest is active.
import { gatherMLProgress } from './_gather.js';

export const SWARM = ['myrmidex-larva', 'myrmidex-drone', 'myrmidex-warrior', 'myrmidex-queen'];
export const SCORES = {
  despair: 'wraith', inspire: 'harpy', invigorate: 'gazer',
  perseverance: 'gargoyle', resilience: 'reaper', tribulation: 'imp',
};

const giver = (kind, name, city, questGiver, map, x, y, z, outfit = 'mage', body = 400) =>
  ({ kind, name, city, questGiver, body, outfit, mapHint: { map, x, y, z } });

export const FIELD_NPCS = {
  uzeraan: giver('Uzeraan', 'Uzeraan', 'Haven', 'uzeraan-turmoil', 1, 3502, 2572, 14),
  morganna: giver('Morganna', 'Morganna', 'Haven', 'dark-tides', 1, 3548, 2462, 15, 'mage', 401),
  emino: giver('Emino', 'Emino', 'Zento', 'eminos-undertaking', 4, 740, 1280, 25, 'warrior'),
  'bard-master': giver('BardMaster', 'Aldis the Bard Master', 'Britain', 'bard-mastery', 1, 1417, 1555, 30, 'noble'),
  'tribal-shaman': giver('TribalShaman', 'Teva the Tribal Shaman', 'Eodon', 'eodon-tribesfolk', 5, 228, 1819, 0, 'mage', 401),
  librarian: giver('Librarian', 'Meriel the Librarian', 'Britain', 'britain-library-collector', 1, 1493, 1622, 20, 'noble', 401),
  'mad-alchemist': giver('MadAlchemist', 'Orlin the Mad Alchemist', 'Heartwood', 'heartwood-mad-scientist', 1, 6984, 337, 0),
  'tree-keeper': giver('TreeKeeper', 'Ilyan the Tree Keeper', 'Heartwood', 'heartwood-tree-friend', 1, 6990, 348, 0, 'peasant'),
  'witch-sherry': giver('WitchSherry', 'Sherry the Witch', 'Yew', 'witch-apprentice', 1, 731, 885, 0, 'mage', 401),
  'archmage-acolyte': giver('ArchmageAcolyte', 'Tarin the Acolyte', 'Moonglow', 'the-summoning', 1, 4458, 1168, 0),
  hierophant: giver('Hierophant', 'Sael the Hierophant', 'Yew', 'the-ritual', 1, 806, 1096, 0),
  'covenant-runner': giver('CovenantRunner', 'Nera the Covenant Runner', 'Ilshenar', 'exodus-encounter', 2, 762, 648, 0, 'warrior', 401),
};

// Missing wild targets. A player-summoned demon cannot count as a fiend.
export const FIELD_SPAWNS = [
  { kind: 'outcast', map: 4, x: 922, y: 1091, z: 19, radius: 8, count: 6 },
  { kind: 'myrmidex-drone', map: 5, x: 202, y: 1820, z: 0, radius: 10, count: 8 },
  { kind: 'summoned-daemon', map: 1, x: 5768, y: 2694, z: 40, radius: 4, count: 1 },
];

const find = (item, kind, label, art, hue, options = {}) =>
  ({ item, kinds: Array.isArray(kind) ? kind : [kind], label, art, hue, ...options });

export const FIELD_ROUTES = {
  'uzeraan-turmoil': {
    hint: 'Defeat five orc bombers. The fifth carries the crystal. Return to Uzeraan and say "thank you".',
    finds: [find('glowing-crystal', 'orc-bomber', 'Glowing Crystal', 0x0f19, 0x489, { after: 5 })],
  },
  'dark-tides': {
    hint: 'Slay a lich lord to recover all three vials of plague cure.',
    finds: [find('plague-cure', 'lich-lord', 'Plague Cure', 0x0f0c, 0x59, { amount: 3 })],
  },
  'eminos-undertaking': {
    hint: 'Defeat ten outcasts in Tokuno near 922, 1091. The last carries the Honor Sword.',
    finds: [find('honor-sword', 'outcast', 'Honor Sword', 0x13ff, 0x47f, { after: 10 })],
  },
  ...Object.fromEntries(Object.entries(SCORES).map(([song, kind]) => [
    'bard-mastery-' + song, {
      hint: 'Recover the stolen score from ' + (kind === 'imp' ? 'an ' : 'a ') + kind + '. Return to Aldis and choose ' + song + ' again.',
      finds: [find('ancient-score-' + song, kind, 'Ancient Score of ' + song[0].toUpperCase() + song.slice(1), 0x0ebd, 0x481)],
    },
  ])),
  'eodon-tribesfolk': {
    hint: 'Hunt 25 Myrmidex in Eodon near 202, 1820. Recover a sacred stone every six kills.',
    finds: [find('sacred-stone', SWARM, 'Sacred Stone', 0x1779, 0x48e, { every: 6 })],
  },
  'britain-library-collector': {
    hint: 'Recover five rare tomes from liches or lich lords.',
    finds: [find('rare-tome', ['lich', 'lich-lord'], 'Rare Tome', 0x0ff1, 0x455)],
  },
  'heartwood-mad-scientist': { hint: 'Bring five ordinary mandrake roots. Try a reagent merchant.' },
  'heartwood-tree-friend': {
    hint: 'Recover three living saplings from reapers for the Tree Keeper to plant.',
    finds: [find('sapling', 'reaper', 'Living Sapling', 0x0c93, 0x59)],
  },
  'witch-apprentice': {
    hint: 'Recover the lost potion from an imp. Return to Sherry and say "apprentice".',
    finds: [find('lost-potion', 'imp', 'Sherry’s Lost Potion', 0x0f08, 0x495)],
  },
  'the-summoning': {
    hint: 'Collect three soul shards from wraiths and five pristine roots from reapers. Kill the wild summoned daemon near 5768, 2694 in Trammel.',
    finds: [find('soul-shard', 'wraith', 'Soul Shard', 0x0f18, 0x48f),
      find('pristine-mandrake', 'reaper', 'Pristine Mandrake', 0x0f86, 0x481)],
  },
  'the-ritual': {
    hint: 'Recover four altar shards from gargoyles. Return to Sael and say "place the shards".',
    finds: [find('altar-shard', ['gargoyle', 'stone-gargoyle'], 'Altar Shard', 0x1779, 0x47f)],
  },
  'exodus-encounter': {
    hint: 'Slay eight Exodus minions in Ilshenar near 1979, 192. Use the key at the altar at 764, 643. Defeat Exodus and keep the key for turn-in.',
    finds: [find('exodus-key', 'exodus-minion', 'Exodus Core Key', 0x1012, 0x47e, { after: 8 })],
  },
};

const sources = new Map();
for (const [id, route] of Object.entries(FIELD_ROUTES)) {
  for (const drop of route.finds ?? []) {
    for (const kind of drop.kinds) {
      if (!sources.has(kind)) sources.set(kind, []);
      sources.get(kind).push({ id, drop });
    }
  }
}

export function fieldFinds(api, ml, player, kind) {
  const matches = sources.get(kind);
  if (!matches || !player.mlQuests?.length) return;
  for (const { id, drop } of matches) {
    const row = player.mlQuests.find(q => q.id === id && !q.turnedIn);
    if (!row) continue;
    const def = ml.getQuest(id);
    const goal = def?.objectives.find(o => o.type === 'collect' && o.itemType === drop.item);
    if (!goal) continue;
    // Recount the actual backpack. Lost items can be recovered after the
    // required kill count without abandoning the quest or farming excess.
    gatherMLProgress(api, player, row, def);
    const held = row.progress['collect:' + drop.item] ?? 0;
    const slay = def.objectives.find(o => o.type === 'slay');
    const kills = slay ? row.progress['slay:' + slay.kind] ?? 0 : 0;
    if (held >= goal.count || (drop.after && kills < drop.after)
        || (drop.every && kills < (held + 1) * drop.every)) continue;
    const amount = Math.min(goal.count - held, drop.amount ?? 1);
    const item = api.game.mobile.giveItem(player, {
      definitionId: drop.item, itemId: drop.art, hue: drop.hue, name: drop.label,
      amount, weight: 1, questItem: true, stackable: goal.count > 1,
    }, { randomGrid: true });
    if (!item) {
      player.client.sendSystemMessage?.('Make room in your backpack and try again.');
      continue;
    }
    ml.refreshCollection(row, def, [[drop.item, held + amount]]);
    player.client.sendSystemMessage?.(def.title + ': recovered ' + drop.label + ' (' + (held + amount) + '/' + goal.count + ').');
  }
}
