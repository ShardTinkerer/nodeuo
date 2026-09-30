import { describe, expect, it, vi } from 'vitest';
import { serializeItem } from '../src/world/persistence.js';
import registerOrigin from '../../scripts/src/commands/economy/origin.js';
import { LootRegistry } from '../src/world/loot.js';
import { World } from '../src/world/world.js';
import { createItem } from '../src/world/items.js';

describe('crafted item provenance', () => {
  it('round trips provenance fields and reports them through a standard target cursor', () => {
    const player = { serial: 1, x: 10, y: 10, map: 0 };
    const item = { serial: 2, itemId: 0x13B9, name: 'Sword', parent: 1,
      craftByName: 'Artisan', crafterSerial: 1, craftedAt: 1_750_000_000_000,
      craftRecipeId: 'iron-sword', quality: 'exceptional' };
    const saved = serializeItem(item);
    expect(saved).toMatchObject({ craftByName: 'Artisan', crafterSerial: 1,
      craftedAt: 1_750_000_000_000, craftRecipeId: 'iron-sword' });
    let command;
    let target;
    const lines = [];
    const api = { world: { items: new Map([[2, item]]) },
      commands: { register: (value) => { command = value; }, unregister: vi.fn() },
      targeting: { request: (_state, callback) => { target = callback; } } };
    registerOrigin(api);
    const state = { mobile: player, sendSystemMessage: (line) => lines.push(line) };
    command.run({ state, sender: player });
    target({ targetSerial: 2 });
    expect(lines.at(-1)).toMatch(/crafted by Artisan/);
    item.parent = null;
    item.x = 100;
    item.y = 100;
    item.map = 0;
    target({ targetSerial: 2 });
    expect(lines.at(-1)).toMatch(/not within reach/);
  });
});

describe('loot provenance', () => {
  it('stamps a rolled item, survives persistence, and explains its source via the standard journal', () => {
    const world = new World();
    const corpse = createItem(world, { itemId: 0x2006, name: 'a corpse of an orc', map: 1, x: 10, y: 10 });
    const registry = new LootRegistry();
    registry.register({ name: 'orc-loot', entries: [{ itemId: 0x13B9, name: 'Orc sword' }] });
    const [item] = registry.roll(world, corpse, 'orc-loot', () => 0);
    expect(serializeItem(item)).toMatchObject({ originKind: 'loot', originSource: 'a corpse of an orc', originTable: 'orc-loot' });
    const lines = [];
    let command;
    let target;
    registerOrigin({ world, commands: { register: (entry) => { command = entry; }, unregister: vi.fn() },
      targeting: { request: (_state, callback) => { target = callback; } } });
    const state = { mobile: { serial: 1, map: 1, x: 10, y: 10 }, sendSystemMessage: (line) => lines.push(line) };
    command.run({ state });
    target({ targetSerial: item.serial });
    expect(lines.at(-1)).toMatch(/loot from a corpse of an orc \(orc-loot\)/);
  });
});
