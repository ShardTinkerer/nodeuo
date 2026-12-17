import { afterEach, describe, expect, it, vi } from 'vitest';
import * as protocol from '@uo/protocol';
import { World } from '../src/world/world.js';
import * as items from '../src/world/items.js';
import { restoreWorld, snapshotWorld } from '../src/world/persistence.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import { CommandRegistry } from '../src/net/commands.js';
import { effectiveSkill } from '../src/combat-formulas.js';
import * as monsterStealing from '../src/systems/monster-stealing.js';
import * as notoriety from '../src/notoriety.js';
import { stampStealable, STEALABLE_POOL } from '../../scripts/src/items/definitions/stealable-pool.js';
import registerStealing from '../../scripts/src/skills/steal.js';

const origin = { x: 1410, y: 1550, z: 0, map: 1 };
afterEach(() => vi.restoreAllMocks());

function setup({ withPack = true, saved } = {}) {
  const world = new World();
  if (saved) restoreWorld(world, JSON.parse(JSON.stringify(saved)));
  const commands = new CommandRegistry();
  let select;
  const api = {
    world,
    commands,
    items,
    protocol,
    notoriety,
    systems: { monsterStealing },
    ai: { wake: vi.fn() },
    game: createScriptGameApi({ world, protocol }),
    targeting: {
      request(_state, callback) {
        select = callback;
      },
    },
  };
  registerStealing(api);
  let player, target;
  if (saved) {
    player = [...world.mobiles.values()].find((m) => m.name === 'Thief');
    target = [...world.mobiles.values()].find((m) => m.kind === 'troll');
  } else {
    player = world.createMobile({ ...origin, name: 'Thief' });
    player.isPlayer = true;
    player.skills = { 34: 100 };
    if (withPack)
      items.createItem(world, {
        itemId: 0x0e75,
        gumpId: 0x3c,
        layer: 21,
        parent: player.serial,
      });
    target = world.createMobile({ ...origin, x: origin.x + 1, kind: 'troll', notoriety: 5 });
    Object.assign(target, { paragon: true, fame: 12000 });
  }
  stampStealable(target);
  const state = { mobile: player, send: vi.fn(), sendSystemMessage: vi.fn() };
  player.client = state;
  const pack = api.game.inventory.findBackpack(player);
  function steal(victim = target) {
    select = undefined;
    commands.dispatch('steal', { state, sender: player, world });
    select?.({ serial: victim.serial });
  }
  const rewards = () => [...world.items.values()].filter((i) => pack && i.parent === pack.serial);
  return { world, player, target, steal, pack, rewards, wake: api.ai.wake };
}

describe('monster stealing from the player command', () => {
  it('uses the equipped backpack, preserves remaining loot and enforces the target cooldown after restart', () => {
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const first = setup();
    expect(effectiveSkill(first.player, 34)).toBe(100);
    expect(first.pack.layer).toBe(21);
    first.steal();
    const [one, two] = STEALABLE_POOL['troll-paragon'];
    expect(first.rewards()).toMatchObject([one]);
    expect(first.target._stealablePool).toMatchObject([two]);
    first.steal();
    expect(first.rewards()).toHaveLength(1);

    // Reconstruct the shard and stamp as at boot, after the player skill
    // delay has expired but inside the creature's own cooldown.
    clock.mockReturnValue(now + 7000);
    const restored = setup({ saved: snapshotWorld(first.world) });
    expect(restored.target._stealablePool).toMatchObject([two]);
    restored.steal();
    expect(restored.rewards()).toMatchObject([one]);
    expect(restored.target._stealablePool).toMatchObject([two]);
    clock.mockReturnValue(now + 31000);
    restored.steal();
    expect(restored.rewards()).toMatchObject([one, two]);
    stampStealable(restored.target);
    expect(restored.target._stealablePool).toEqual([]);
  });

  it.each([
    ['different map', { map: 0 }],
    ['different floor', { z: 17 }],
    ['different world layer', { nodeUOWorldLayer: 'another' }],
    ['hidden target', { hidden: true }],
    ['dead creature', { hp: 0 }],
    ['friendly pet', { controlled: true, notoriety: 1 }],
  ])('does not consume loot on a refused target (%s)', (_label, data) => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const { world, target, player, rewards, steal } = setup();
    // A denied creature must not fall through to ordinary backpack theft.
    const pouch = items.createItem(world, {
      itemId: 0x0e75,
      gumpId: 0x3c,
      layer: 21,
      parent: target.serial,
    });
    const coin = items.createItem(world, { itemId: 0x0eed, parent: pouch.serial });
    Object.assign(target, data);
    if (data.controlled) target.controlMaster = player.serial;
    steal();
    expect(coin.parent).toBe(pouch.serial);
    expect(rewards()).toHaveLength(0);
    expect(target._stealablePool).toHaveLength(2);
    expect(target._stealNextAt ?? 0).toBe(0);
  });

  it('does not create orphaned loot or drain the pool when the thief has no backpack', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const { target, world, steal } = setup({ withPack: false });
    steal();
    expect(world.items.size).toBe(0);
    expect(target._stealablePool).toHaveLength(2);
    expect(target._stealNextAt ?? 0).toBe(0);
  });

  it('still permits taking ordinary loot from a nearby unprotected chest', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const { world, steal, pack } = setup();
    const chest = items.createItem(world, { ...origin, itemId: 0x0e79, gumpId: 0x40 });
    const coin = items.createItem(world, { parent: chest.serial, itemId: 0x0eed });
    steal(chest);
    expect(coin.parent).toBe(pack.serial);
  });

  it('keeps account-bound loot in a plain ground container', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const { world, steal, rewards } = setup();
    const chest = items.createItem(world, { ...origin, itemId: 0x0e79, gumpId: 0x40 });
    const coin = items.createItem(world, { parent: chest.serial, itemId: 0x0eed });
    Object.assign(coin, { accountBound: true, boundAccount: 'keeper' });
    steal(chest);
    expect(coin.parent).toBe(chest.serial);
    expect(rewards()).toHaveLength(0);
  });

  it('does not dispense or remove a reward on a failed skill check', () => {
    const { player, target, steal, rewards, wake } = setup();
    player.skills[34] = 1;
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    steal();
    expect(rewards()).toHaveLength(0);
    expect(target._stealablePool).toHaveLength(2);
    expect(target._stealNextAt).toBeGreaterThan(Date.now());
    expect(wake).toHaveBeenCalledWith(target, player);
    expect(player.criminalUntil).toBeGreaterThan(Date.now());
  });
});
