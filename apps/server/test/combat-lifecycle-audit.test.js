import { afterEach, describe, expect, it, vi } from 'vitest';
import * as protocol from '@uo/protocol';
import * as corpse from '../src/corpse.js';
import * as poison from '../src/poison.js';
import { combat } from '../src/net/handlers.js';
import { regenTick } from '../src/regen.js';
import { effectiveSkill, rollDamage } from '../src/combat-formulas.js';
import { tickAll } from '../src/status-effects.js';
import { paragonize, unparagonize } from '../src/systems/paragons.js';
import { invokeMove } from '../src/systems/special-moves.js';
import { tickBossEncounters } from '../src/systems/bosses/boss-encounters.js';
import {
  executeSpellGraph,
  schemaScribingRequirements,
  validateSpellForPublication,
} from '../src/systems/spells/composer.js';
import { createItem } from '../src/world/items.js';
import { snapshotWorld, restoreWorld } from '../src/world/persistence.js';
import { World } from '../src/world/world.js';
import manaDrain from '../../scripts/src/spells/magery/circle4/mana-drain.js';

const start = 1_800_000_000_000;
function setup() {
  vi.useFakeTimers();
  vi.setSystemTime(start);
  const world = new World();
  world._corpse = corpse;
  world._combat = combat;
  const spawn = () =>
    world.createMobile({
      body: 0x191,
      name: 'Iris',
      x: 100,
      y: 100,
      z: 0,
      map: 1,
      hp: 100,
      hpMax: 100,
      mana: 100,
      manaMax: 100,
      str: 40,
      int: 60,
      dex: 45,
    });
  const victim = spawn(),
    attacker = spawn();
  victim.isPlayer = true;
  victim.accountName = 'iris';
  const drain = () =>
    manaDrain.cast(
      { world, protocol, combat },
      { state: { sendSystemMessage: vi.fn() }, sender: attacker },
      victim,
    );
  return { world, victim, attacker, drain };
}
function restart(original) {
  const copy = new World();
  restoreWorld(copy, JSON.parse(JSON.stringify(snapshotWorld(original))));
  return copy;
}
afterEach(() => {
  poison.setDamageHook(null);
  vi.useRealTimers();
});

describe('player identity and death after disconnect', () => {
  it('keeps an offline player, bank and backpack after a lethal burn, save and resurrection', () => {
    const { world, victim } = setup();
    const pack = createItem(world, { itemId: 0xe75, layer: 21, parent: victim.serial });
    const bank = createItem(world, { itemId: 0xe7c, layer: 29, parent: victim.serial });
    const book = createItem(world, { itemId: 0xefa, parent: pack.serial });
    book.spellbook = true;
    victim.hp = 1;
    victim._burnUntil = start + 3000;
    victim._burnDmg = 8;
    regenTick(world, 1000);
    expect(world.mobiles.has(victim.serial)).toBe(true);
    expect(victim).toMatchObject({ ghost: true, hp: 0, body: 0x193 });
    expect(corpse.killMobile(world, victim)).toBeNull();
    expect([...world.items.values()].filter((i) => i.itemId === 0x2006)).toHaveLength(1);
    const copy = restart(world);
    const restored = copy.mobiles.get(victim.serial);
    expect(restored).toMatchObject({ isPlayer: true, accountName: 'iris', ghost: true });
    restored.client = { send: vi.fn(), sendSystemMessage: vi.fn() };
    corpse.resurrectMobile(copy, restored);
    expect(restored).toMatchObject({ ghost: false, body: 0x191, hp: 50 });
    expect(copy.items.get(bank.serial).parent).toBe(victim.serial);
    expect(copy.items.get(pack.serial).parent).toBe(victim.serial);
    expect(copy.items.get(book.serial).parent).toBe(pack.serial);
  });

  it('drops physical coins exactly once and never mints more from the player balance', () => {
    const { world, victim } = setup();
    victim.gold = 300;
    victim.client = { send: vi.fn() };
    const pack = createItem(world, { itemId: 0xe75, layer: 21, parent: victim.serial });
    const coins = createItem(world, { itemId: 0xeed, amount: 300, parent: pack.serial });
    const remains = corpse.killMobile(world, victim);
    expect(coins.parent).toBe(remains.serial);
    expect([...world.items.values()].filter((i) => i.itemId === 0xeed)).toHaveLength(1);
  });
});

describe('poison, deadlines and damage attribution', () => {
  it('consumes both weapon charge counters and attaches even a lesser poison on Infectious Strike', () => {
    const { world, victim, attacker } = setup();
    attacker.skills = { 41: 80, 31: 80 };
    const weapon = createItem(world, { itemId: 0x13b9, parent: attacker.serial, layer: 1 });
    weapon.poison = { level: 0, charges: 2 };
    weapon.poisonLevel = 0;
    weapon.poisonCharges = 2;
    const result = invokeMove(world, attacker, victim, 'InfectiousStrike');
    expect(result.ok).toBe(true);
    expect(poison.levelOf(victim)).toBe(0);
    expect(weapon).toMatchObject({ poisonCharges: 1, poison: { charges: 1 } });
    const hp = victim.hp;
    tickAll(world, start + 2500);
    expect(victim.hp).toBeLessThan(hp);
  });
  it.each([
    ['paroxysmus', 4, 12000],
    ['stygian-dragon', 3, 8000],
  ])('applies a curable, short poison for %s', (encounter, level, duration) => {
    const { world, victim, attacker } = setup();
    victim.client = { send: vi.fn() };
    attacker.boss = { encounter };
    attacker._breathIdx = 1;
    attacker.direction = 0;
    attacker.y++;
    tickBossEncounters(world, { applyDamage: vi.fn() });
    expect(poison.levelOf(victim)).toBe(level);
    expect(victim._poisonExpiresAt).toBe(start + duration);
    for (let ms = 0; ms <= duration; ms += 500) tickAll(world, start + ms);
    expect(victim.hp).toBeLessThan(100);
    expect(poison.levelOf(victim)).toBe(-1);
  });
  it('keeps a stronger poison through a custom venom cast and actually cancels the pulses on cleanse', () => {
    const { world, victim, attacker } = setup();
    const cast = (type) =>
      executeSpellGraph(
        {
          graph: {
            nodes: [{ id: 'one', type, config: { scope: 'target', amount: 2, durationMs: 6000 } }],
            edges: [],
          },
        },
        { world, target: victim, caster: attacker },
      );
    cast('poison');
    expect(poison.levelOf(victim)).toBe(1);
    expect(victim._poisonExpiresAt).toBe(start + 6000);
    poison.applyPoison(victim, 4, attacker);
    cast('poison');
    vi.advanceTimersByTime(6000);
    expect(victim).toMatchObject({ poisoned: true, poisonLevel: 4 });
    cast('cleanse');
    expect(poison.levelOf(victim)).toBe(-1);
    tickAll(world, start + 8000);
    expect(victim.hp).toBe(100);
  });
  it('charges for the full damage potential of a long lethal spell without granting extra pulses', () => {
    const { world, victim, attacker } = setup();
    const node = { id: 'one', type: 'poison', config: { scope: 'target', amount: 5, durationMs: 120000 } };
    const draft = { graph: { nodes: [node], edges: [] } };
    expect(schemaScribingRequirements(draft)).toContainEqual(
      expect.objectContaining({ definitionId: 'ruby', amount: 3 }),
    );
    executeSpellGraph(draft, { world, target: victim, caster: attacker });
    expect(victim._poisonExpiresAt).toBe(start + 105000);
    expect(poison.levelOf(victim)).toBe(4);
  });
  it.each(['poison', 'cleanse'])('rejects %s aimed at an empty tile with no area', (type) => {
    const result = validateSpellForPublication({
      name: 'Venom',
      school: 'custom',
      target: 'location',
      mana: 30,
      range: 10,
      castTimeMs: 750,
      cooldownMs: 2500,
      area: { shape: 'single', radius: 0 },
      graph: {
        version: 1,
        nodes: [
          { id: 'start', type: 'start', config: {} },
          { id: 'venom', type, config: { scope: 'target', amount: 1, durationMs: 6000 } },
        ],
        edges: [{ from: 'start', to: 'venom' }],
      },
    });
    expect(result.errors).toContain('Location-targeted mechanical spells require an area shape.');
  });
  it.each([0, 1, 2, 3, 4])('delivers all configured pulses once on a 500ms sweep for level %i', (level) => {
    const { world, victim, attacker } = setup();
    const damage = vi.fn();
    poison.setDamageHook(damage);
    poison.applyPoison(victim, level, attacker);
    const def = poison.poisonTable()[level];
    const end = def.intervalMs * def.count;
    for (let ms = 0; ms <= end + 1000; ms += 500) tickAll(world, start + ms);
    expect(damage).toHaveBeenCalledTimes(def.count);
    expect(victim.poisoned).toBe(false);
    expect(victim._poisonExpiresAt).toBe(0);
    expect(victim.effects).toHaveLength(0);
  });
  it.each([0, 3])('resumes the original phase and source of level %i poison after restart', (level) => {
    const { world, victim, attacker } = setup();
    const damage = vi.fn();
    poison.setDamageHook(damage);
    poison.applyPoison(victim, level, attacker);
    const interval = poison.poisonTable()[level].intervalMs;
    vi.setSystemTime(start + interval - 100);
    const copy = restart(world);
    expect(poison.reapplyPoisonAfterRestore(copy)).toBe(1);
    tickAll(copy, start + interval - 1);
    expect(damage).not.toHaveBeenCalled();
    tickAll(copy, start + interval);
    expect(damage).toHaveBeenCalledExactlyOnceWith(
      copy.mobiles.get(victim.serial),
      expect.any(Number),
      copy.mobiles.get(attacker.serial),
    );
  });
});

describe('temporary mana drain', () => {
  it('refunds once when regen reaches the deadline before the callback', () => {
    const { world, victim, drain } = setup();
    drain();
    victim.mana = 10;
    vi.setSystemTime(start + 5000);
    regenTick(world, 0);
    expect(victim.mana).toBe(50);
    vi.advanceTimersByTime(5000);
    expect(victim.mana).toBe(50);
  });
  it('settles an overdue refund on recast and never credits the old life after death', () => {
    const { world, victim, drain } = setup();
    victim.client = { send: vi.fn() };
    drain();
    vi.setSystemTime(start + 5000);
    drain();
    expect(victim.mana).toBe(60);
    corpse.killMobile(world, victim);
    vi.advanceTimersByTime(5000);
    expect(victim.mana).toBe(0);
    expect(victim._manaDrainAmount).toBe(0);
  });
});

it('does not turn a veteran paragon into a novice by crossing the legacy tenths threshold', () => {
  const { attacker } = setup();
  attacker.skills = { 41: 110, 42: 1150 };
  paragonize(attacker);
  expect(effectiveSkill(attacker, 41)).toBe(120);
  expect(effectiveSkill(attacker, 42)).toBe(120);
  unparagonize(attacker);
  expect(attacker.skills).toEqual({ 41: 110, 42: 1150 });
});

it('keeps paragon damage and reversible baselines across a real save', () => {
  const { world, attacker } = setup();
  attacker.skills = { 17: 90 };
  attacker.fame = 1000;
  attacker.karma = -100;
  const cfg = { dmgMin: 8, dmgMax: 10 };
  const base = rollDamage(attacker, {}, () => 0, cfg);
  paragonize(attacker);
  expect(rollDamage(attacker, {}, () => 0, cfg)).toBe(base + 5);
  const loaded = restart(world).mobiles.get(attacker.serial);
  expect(rollDamage(loaded, {}, () => 0, cfg)).toBe(base + 5);
  unparagonize(loaded);
  expect(loaded).toMatchObject({ str: 40, int: 60, dex: 45, fame: 1000, karma: -100, skills: { 17: 90 } });
  expect(rollDamage(loaded, {}, () => 0, cfg)).toBe(base);
});
