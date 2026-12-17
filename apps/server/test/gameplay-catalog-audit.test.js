import fs from 'node:fs';

import { describe, expect, it } from 'vitest';

import { desiredAiForMob } from '../../scripts/src/npcs/ai/aggressive.js';
import { resolveItemType } from '../src/world/item-types.js';
import { AIScheduler, wanderBehavior } from '../src/world/ai.js';
import { World } from '../src/world/world.js';
import { MonsterRegistry } from '../src/world/monsters.js';
import { idleBehavior } from '../src/world/ai-binding.js';
import registerCompatibility from '../../scripts/src/npcs/00-servuo-mobile-catalog.js';
import registerVendor from '../../scripts/src/npcs/vendors/vendor.js';

const readConfig = (name) => JSON.parse(fs.readFileSync(
  new URL(`../../scripts/src/data/config/${name}`, import.meta.url),
  'utf8',
));

describe('gameplay data catalog audit', () => {
  it('defines one canonical row for each of the 58 classic skill ids', () => {
    const skills = readConfig('skills.json');
    expect(skills).toHaveLength(58);
    expect(skills.map((row) => row.id).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 58 }, (_, index) => index + 1),
    );
    expect(new Set(skills.map((row) => row.name)).size).toBe(58);
  });

  it('resolves every monster through the registered AI scripts and the actual spawn factory', async () => {
    const monsters = readConfig('monsters.json');
    const world = new World();
    const ai = new AIScheduler(world, {});
    ai.registerBehavior(wanderBehavior);
    ai.registerBehavior(idleBehavior);
    const registry = new MonsterRegistry();
    for (const t of monsters) registry.register(t);
    const api = { ctx: {}, spawner: {}, vendors: {}, world, ai, monsters: registry, commands: { register() {} },
      combat: {}, protocol: {}, log() {} };
    registerCompatibility(api);
    registerVendor(api);
    for (const filename of ['aggressive', 'animal-ai', 'archer-ai', 'berserk-ai', 'mage-ai',
      'mystic-ai', 'necro-ai', 'necromage-ai', 'orc-scout-ai', 'paladin-ai', 'predator-ai',
      'samurai-ai', 'spellweaving-ai', 'ninja-ai']) {
      const { default: register } = await import(`../../scripts/src/npcs/ai/${filename}.js`);
      register(api);
    }
    const unresolved = [];
    const actual = {};
    for (const kind of registry.kinds()) {
      const desired = desiredAiForMob({ kind }, registry.get(kind));
      const mob = api.ctx.spawnFactory(world, kind, { map: 1, x: 120, y: 120, z: 0 });
      const binding = ai.bindings.get(mob.serial);
      actual[kind] = binding?.behavior;
      if (!ai.behaviors.has(desired) || binding?.behavior !== desired) unresolved.push(`${kind}:${desired}`);
    }
    expect(monsters).toHaveLength(834);
    expect(ai.bindings.size).toBe(registry.kinds().length);
    expect(unresolved).toEqual([]);
    expect(actual).toMatchObject({
      'orcish-mage': 'mage', 'orc-scout': 'orc-scout', lich: 'necromage', 'juka-lord': 'archer',
      'dire-wolf': 'predator', wolf: 'predator', dog: 'animal', orc: 'aggressive', ronin: 'samurai',
      steward: 'idle', 'casino-cashier': 'vendor', 'elite-ninja': 'ninja',
    });
  });

  it('keeps stationary training dummies inert around nearby players', () => {
    const world = new World();
    const ai = new AIScheduler(world, {});
    ai.registerBehavior(idleBehavior);
    const dummy = world.createMobile({ kind: 'dummy-fence', x: 8, y: 8 });
    const visitor = world.createMobile({ x: 9, y: 8 });
    visitor.client = {};
    ai.attach(dummy, 'idle');
    ai._tickAll();
    expect(dummy.x).toBe(8);
    expect(dummy.y).toBe(8);
    expect(dummy.combatant ?? 0).toBe(0);
    expect(ai.behaviorDiagnostics.get('idle').errors).toBe(0);
  });

  it('keeps the extracted merchant economy structurally executable', () => {
    const vendors = readConfig('vendor-inventory.json');
    const unresolvedSellDescriptors = new Set();
    let inventoryRows = 0;
    for (const [kind, catalog] of Object.entries(vendors)) {
      expect(kind.length).toBeGreaterThan(0);
      for (const row of catalog.buy ?? []) {
        inventoryRows++;
        expect(row.type).toMatch(/^[A-Za-z0-9_]+$/);
        expect(row.price).toBeGreaterThan(0);
        expect(row.stock).toBeGreaterThan(0);
        expect(row.itemId).toBeGreaterThan(0);
        expect(row.itemId).toBeLessThanOrEqual(0xFFFF);
      }
      for (const row of catalog.sell ?? []) {
        inventoryRows++;
        expect(row.price).toBeGreaterThan(0);
        if (!resolveItemType(row.type)) unresolvedSellDescriptors.add(row.type);
      }
    }
    // PresetMapEntry is ServUO's pricing descriptor, not an item class.
    // Runtime intentionally skips it and continues to use concrete map rows.
    expect(Object.keys(vendors)).toHaveLength(85);
    expect(inventoryRows).toBe(2024);
    expect([...unresolvedSellDescriptors]).toEqual(['PresetMapEntry']);
  });
});
