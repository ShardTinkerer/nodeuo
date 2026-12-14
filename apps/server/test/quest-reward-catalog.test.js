import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { World } from '../src/world/world.js';
import { createItem } from '../src/world/items.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import * as templates from '../src/world/templates.js';
import registerRewards from '../../scripts/src/items/loaders/quest-rewards.js';
import { payStage } from '../../scripts/src/commands/quest/chain.js';

const read = file => JSON.parse(readFileSync(new URL(
  '../../scripts/src/data/world/' + file + '.json', import.meta.url,
), 'utf8'));

it('delivers every quest chain tag through a real template and never substitutes the missing-item graphic', () => {
  const tags = [...new Set(Object.values(read('quest-chains')).flatMap(q => q.stages.flatMap(s => s.reward?.items ?? [])))];
  const rows = read('quest-reward-items');
  expect(new Set(rows.map(r => r.tag)).size).toBe(rows.length);
  const world = new World();
  const player = world.createMobile({ name: 'Pilgrim' });
  const pack = createItem(world, { itemId: 0x0E75, parent: player.serial, layer: 21, gumpId: 0x3C });
  const api = { world, templates, game: createScriptGameApi({ world }) };
  const dispose = registerRewards(api);
  try {
    expect(tags).toHaveLength(95);
    for (const tag of tags) expect(templates.getTemplate(tag)?.itemId, tag).toBeGreaterThan(0);
    expect(payStage(api, player, { items: tags })).toBe(true);
    const got = new Map([...world.items.values()].filter(i => i.parent === pack.serial).map(i => [i.definitionId, i]));
    expect(got.size).toBe(tags.length);
    for (const tag of tags) {
      const row = rows.find(r => r.tag === tag);
      expect(got.get(tag), tag).toMatchObject({ name: row.label, itemId: row.itemId, hue: row.hue });
    }
    expect(got.get('summon-fey-scroll')).toMatchObject({ script: 'magic-scroll', itemId: 0x2D57, spellId: 607 });
    expect(got.get('summon-fiend-scroll')).toMatchObject({ script: 'magic-scroll', itemId: 0x2D58, spellId: 608 });
    expect(got.get('fishing-pole-blessed')).toMatchObject({ script: 'fishing-pole', blessed: true });
    expect(got.get('valorite-runic-hammer').runicTool).toMatchObject({ resource: 'valorite', charges: 50 });
    expect(got.get('ranger-cloak').equipLayer).toBe(20);
  } finally { dispose(); }
});

it('preserves both pre-existing and later template registrations during a reload', () => {
  const map = new Map([['ranger-cloak', { itemId: 1 }]]);
  const api = { templates: {
    registerTemplate: row => map.set(row.name, row), get: tag => map.get(tag), unregisterTemplate: tag => map.delete(tag),
  } };
  const dispose = registerRewards(api);
  expect(map.get('ranger-cloak').itemId).toBe(1);
  map.set('disciples-band', { itemId: 2 });
  dispose();
  expect([...map.keys()]).toEqual(['ranger-cloak', 'disciples-band']);
});
