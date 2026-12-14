import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { World } from '../src/world/world.js';
import { buildScriptCombatApi } from '../src/net/handlers.js';
import * as statusEffects from '../src/status-effects.js';
import * as poison from '../src/poison.js';
import { regenTick, setDotBroadcaster } from '../src/regen.js';
import { buildGasTrap, buildFireColumnTrap, buildSawTrap, buildDartTrap } from '../../scripts/src/items/scripts/traps/trap-extras.js';
import { buildVirtueAltar, buildPeerlessChaosAltar } from '../../scripts/src/items/scripts/world/altars.js';

describe('traps and altars through the runtime script API', () => {
  let world, user, api, now;
  const trigger = build => build(api).onWalkOn(world, { itemId: 1, serial: 0x40000001 }, user);
  beforeEach(() => {
    vi.useFakeTimers();
    now = Date.now();
    world = new World();
    user = world.createMobile({ name: 'Pilgrim', body: 400, x: 10, y: 10, map: 1 });
    Object.assign(user, { isPlayer: true, dex: 20, hp: 100, hpMax: 100 });
    api = { world, statusEffects, poison, combat: buildScriptCombatApi(world) };
  });
  afterEach(() => {
    setDotBroadcaster(null);
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it('applies real lesser poison, preserving stronger poison and immunity', () => {
    user._stoneForm = true;
    trigger(buildGasTrap);
    expect(user.poisoned).toBeFalsy();
    user._stoneForm = false;
    trigger(buildGasTrap);
    const poisonEffect = user.effects.find(e => e.name === 'poison');
    expect(poisonEffect.data.level).toBe(0);
    expect(user.poisoned).toBe(true);
    statusEffects.tickAll(world, now + poisonEffect.tickIntervalMs);
    expect(user.hp).toBeLessThan(100);
    poison.applyPoison(user, 3);
    trigger(buildGasTrap);
    expect(user.poisonLevel).toBe(3);
    expect(world.effects).toBeUndefined();
  });

  it('damages the player, stamps paralysis on a failed save and bleeds once per regen tick', () => {
    trigger(buildFireColumnTrap);
    expect(user.hp).toBeLessThan(100);
    expect(user._paralyzedUntil).toBe(now + 2_000);
    expect(statusEffects.has(user, 'paralyze')).toBe(true);
    const afterFire = user.hp;
    trigger(buildSawTrap);
    expect(user.hp).toBeLessThan(afterFire);
    expect(user._bleedUntil).toBe(now + 6_000);
    const afterSaw = user.hp;
    const damage = vi.fn();
    setDotBroadcaster(damage);
    statusEffects.tickAll(world, now + 1_000);
    expect(user.hp).toBe(afterSaw);
    regenTick(world, 1000);
    // HP regeneration also runs on this tick, so observe raw bleed separately.
    expect(damage).toHaveBeenCalledExactlyOnceWith(world, user, 3);
    expect(user.hp).toBeLessThan(afterSaw);
    const afterBleed = user.hp;
    trigger(buildDartTrap);
    expect(user.hp).toBeLessThan(afterBleed);
    statusEffects.tickAll(world, now + 6_000);
    expect(statusEffects.has(user, 'bleed')).toBe(false);
    expect(statusEffects.has(user, 'paralyze')).toBe(false);
    expect(world.effects).toBeUndefined();
  });

  it('keeps longer injuries and never applies a new one when damage was absorbed', () => {
    user._bleedUntil = now + 30_000;
    trigger(buildSawTrap);
    expect(user._bleedUntil).toBe(now + 30_000);
    user._attuneUntil = now + 5_000;
    user._attuneAbsorb = 100;
    const hp = user.hp;
    trigger(buildFireColumnTrap);
    expect(user.hp).toBe(hp);
    expect(statusEffects.has(user, 'paralyze')).toBe(false);
  });

  it('expires named altar effects on the user after two and ten minutes', () => {
    const altar = { x: 11, y: 10, virtue: 'Honor' };
    buildVirtueAltar(api).onUse(world, altar, user);
    buildPeerlessChaosAltar(api).onUse(world, altar, user);
    expect(statusEffects.has(user, 'altar:chaos')).toBe(true);
    expect(user.notoriety).toBe(4);
    expect(world.effects).toBeUndefined();
    statusEffects.tickAll(world, now + 120_000);
    expect(statusEffects.has(user, 'altar:chaos')).toBe(false);
    expect(statusEffects.has(user, 'altar:Honor')).toBe(true);
    statusEffects.tickAll(world, now + 600_000);
    expect(statusEffects.has(user, 'altar:Honor')).toBe(false);
  });
});
