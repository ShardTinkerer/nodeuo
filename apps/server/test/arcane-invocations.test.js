import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as protocol from '@uo/protocol';
import { buildGumpResponse, buildTextCommand } from '../../client/src/net/outgoing.js';
import { World } from '../src/world/world.js';
import { serializeMobile, restoreWorld, snapshotWorld } from '../src/world/persistence.js';
import { AIScheduler } from '../src/world/ai.js';
import { MonsterRegistry } from '../src/world/monsters.js';
import { landProvider } from '../src/world/land-provider.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import { buildHandlers, buildScriptCombatApi, dispatchCastFromMacro, gumps, targeting } from '../src/net/handlers.js';
import { Stage } from '../src/net/net-state.js';
import { CommandRegistry } from '../src/net/commands.js';
import * as attributes from '../src/world/attributes.js';
import * as statusEffects from '../src/status-effects.js';
import * as spells from '../src/systems/spells/index.js';
import * as spellReagents from '../src/systems/spells/reagents.js';
import * as summons from '../src/systems/pets/summon-expire.js';
import registerSpells from '../../scripts/src/spells/index.js';
import { findReagent } from '../../scripts/src/spells/_helpers.js';
import registerReagents from '../../scripts/src/spells/reagents.js';
import registerRegen from '../../scripts/src/systems/regen.js';
import registerCast from '../../scripts/src/commands/magic/cast.js';
import registerPet from '../../scripts/src/npcs/vendors/pet.js';
import templates from '../../scripts/src/data/config/monsters.json';

const cleanup = [];
let api, world, player, state, pack, query;
beforeEach(async () => {
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(0.1);
  vi.spyOn(landProvider, 'landAt').mockReturnValue({ tileId: 3, z: 0 });
  vi.spyOn(landProvider, 'staticsAt').mockReturnValue([]);
  world = new World();
  query = {};
  api = {
    world, game: createScriptGameApi({ world, protocol, query }), protocol, attributes, statusEffects,
    gumps, targeting, combat: buildScriptCombatApi(world), commands: new CommandRegistry(),
    ctx: { world, attributes, handlers: { dispatchCast: dispatchCastFromMacro } },
    monsters: new MonsterRegistry(), ai: new AIScheduler(world, {}),
    systems: { spells, spellReagents, summons },
  };
  api.monsters.register(templates.find((t) => t.definitionId === 'arcane-construct'));
  registerCast(api);
  cleanup.push(registerPet(api), registerSpells(api), await registerReagents(api));
  player = world.createMobile({
    name: 'Scribe', x: 100, y: 100, body: 0x191, hp: 100, hpMax: 100, mana: 200, manaMax: 200,
    skills: { 17: 100, 26: 120, 51: 100, 55: 120, 56: 100 },
  });
  player.isPlayer = true;
  player.youngOptOut = true;
  state = player.client = {
    ctx: api.ctx, mobile: player, stage: Stage.InWorld, account: { accessLevel: 'Player' },
    send: vi.fn(), sendSystemMessage: vi.fn(),
  };
  pack = world.createItem({ itemId: 0xe75, layer: 21, parent: player.serial, gumpId: 0x3c });
});
afterEach(() => {
  while (cleanup.length) cleanup.pop()();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function command(name) {
  expect(api.commands.dispatch('cast ' + name, { sender: player, state, world })).toBe(true);
}
function cast(spellId, target = null) {
  return spells.castSpell({ caster: player, world, spellId, target, instant: true, accessLevel: 'Player' });
}
function supply(id) {
  return (spellReagents.reagentsFor(id) ?? []).map((itemId) =>
    world.createItem({ itemId, amount: 4, parent: pack.serial }));
}

describe('NodeUO invocations over the classic cast path', () => {
  it.each([[9001, 'hammer-form'], [9002, 'arcane-form'], [9003, 'arcane-summon']])(
    'accepts the advertised %i button once and the text alias %s', (id, name) => {
      supply(id);
      command('extras');
      expect(state.send.mock.calls[0][0][0]).toBe(0xb0);
      const [[gumpSerial]] = state.activeGumps;
      const press = (buttonId) => buildHandlers()[0xb1](state,
        buildGumpResponse({ serverSerial: player.serial, gumpSerial, buttonId }));
      press(18);
      expect(player.mana).toBe(200);
      press(id);
      expect(player._castDef.id).toBe(id);
      expect(player.mana).toBe(200 - spells.getSpell(id).mana);
      spells.disturbCast(player);
      vi.advanceTimersByTime(4_000);
      press(id);
      expect(player._castTimer).toBeFalsy();
      command(name);
      expect(player._castDef.id).toBe(id);
    });

  it('excludes quest finds with reagent artwork from spell costs', () => {
    api.templates = new Map([['reagent-mandrake', { itemId: 0x0F86 }]]);
    const pristine = api.game.mobile.giveItem(player, {
      itemId: 0x0F86, definitionId: 'pristine-mandrake', amount: 5, questItem: true, hue: 0x481,
    });
    const stacks = supply(9001);
    const ordinary = stacks.find(s => s.itemId === 0x0F86);
    ordinary.amount = 1;
    expect(findReagent(api, player, 'reagent-mandrake')).toBe(ordinary);
    expect(spellReagents.tryConsumeReagents(world, player, 9001)).toBe(true);
    expect(findReagent(api, player, 'reagent-mandrake')).toBeNull();
    expect(cast(9001)).toMatchObject({ ok: false, reason: 'no-reagents' });
    expect(pristine.amount).toBe(5);
    expect(player.mana).toBe(200);
  });

  it('charges only a valid Hammer Form and restores the body even if regen precedes the expiry sweep', async () => {
    let regen;
    cleanup.push(await registerRegen({ regen: { setFormulas: (formula) => { regen = formula; } } }));
    player.mana = 180;
    const base = regen.manaPerSecond(player);
    expect(cast(9001)).toMatchObject({ ok: false, reason: 'no-reagents' });
    const stacks = supply(9001);
    player.mountedFrom = 1;
    expect(cast(9001)).toMatchObject({ ok: false, reason: 'dismount-first' });
    delete player.mountedFrom;
    buildHandlers()[0x12](state, buildTextCommand(0x56, '9001'));
    vi.advanceTimersByTime(2000);
    expect(player.body).toBe(752);
    expect(attributes.effectiveResistance(player).physical).toBe(6);
    expect(regen.manaPerSecond(player)).toBeCloseTo(base + 1);
    expect(cast(9001)).toMatchObject({ ok: false, reason: 'already-transformed' });
    expect(player.mana).toBe(157);
    expect(stacks.map((s) => s.amount)).toEqual([3, 3, 3]);
    vi.advanceTimersByTime(60_000);
    expect(regen.manaPerSecond(player)).toBeCloseTo(base);
    statusEffects.tickAll(world, Date.now());
    expect(player.body).toBe(0x191);
    expect(attributes.effectiveResistance(player).physical).toBe(0);
  });

  it('changes real Fireball damage and cost, caps gear stacking and drops every bonus on dispel or timeout', () => {
    const foe = world.createMobile({ x: 100, y: 101, hp: 500, hpMax: 500, notoriety: 5 });
    const fire = () => {
      const mana = player.mana, hp = foe.hp;
      expect(cast(18, foe).ok).toBe(true);
      return { damage: hp - foe.hp, cost: mana - player.mana };
    };
    supply(18);
    supply(9002);
    const base = fire();
    expect(base.cost).toBe(9);
    expect(cast(9002).ok).toBe(true);
    expect(cast(9002)).toMatchObject({ ok: false, reason: 'already-in-arcane-form' });
    expect(fire()).toEqual({ damage: base.damage + 1, cost: 8 });
    expect(serializeMobile(player)._arcaneFormUntil).toBeUndefined();
    expect(statusEffects.remove(player, 'arcane-form')).toBe(true);
    expect(fire()).toEqual(base);
    expect(cast(9002).ok).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(fire()).toEqual(base);
    player.attributes = { lowerManaCost: 40, lowerReagentCost: 100, spellDamageIncrease: 15 };
    attributes.markAttrDirty(player);
    foe.client = { send: vi.fn() };
    const capped = fire();
    expect(cast(9002).ok).toBe(true);
    expect(player._arcaneFormSDI).toBe(10);
    expect(fire()).toEqual(capped);
    statusEffects.tickAll(world, Date.now() + 60_000);
    expect(player._arcaneFormUntil).toBeUndefined();
    expect(player._arcaneFormSDI).toBeUndefined();
    expect(player._arcaneFormLMC).toBeUndefined();
  });

  it('summons a temporary ally that follows combat changes, obeys stay and releases slots after restart', () => {
    const foe = world.createMobile({ x: 101, y: 100, notoriety: 5 });
    state.combatant = foe.serial;
    expect(cast(9003)).toEqual({ ok: true });
    const pet = api.game.findMobile((m) => m.kind === 'arcane-construct');
    expect(pet).toMatchObject({
      body: 752, hue: 0x4d2, hp: 105, gold: 0, controlled: true, controlMaster: player.serial,
      summonedUntil: Date.now() + 90_000, petCommand: 'follow', aiBehavior: 'pet',
    });
    expect(pet.x === foe.x && pet.y === foe.y).toBe(false);
    expect(player.followers).toBe(2);
    expect(world._summons.has(pet.serial)).toBe(true);
    api.combat.rollHit = () => true;
    const binding = api.ai.bindings.get(pet.serial);
    const tick = () => api.ai.behaviors.get('pet').tick({ world, now: Date.now() }, pet, binding.state);
    tick();
    expect(foe.hp).toBe(42);
    vi.advanceTimersByTime(2_000);
    state.combatant = 0;
    tick();
    expect(foe.hp).toBe(42);
    const next = world.createMobile({ x: pet.x + 1, y: pet.y, notoriety: 5 });
    state.combatant = next.serial;
    pet.petCommand = 'stay';
    tick();
    expect(next.hp).toBe(50);
    pet.petCommand = 'follow';
    tick();
    expect(next.hp).toBe(42);
    const restored = new World();
    restoreWorld(restored, JSON.parse(JSON.stringify(snapshotWorld(world))));
    vi.advanceTimersByTime(88_000);
    for (const shard of [world, restored]) {
      expect(shard.mobiles.has(pet.serial)).toBe(true);
      summons.tickSummons(shard);
      expect(shard.mobiles.has(pet.serial)).toBe(false);
      expect(shard.mobiles.get(player.serial).followers).toBe(0);
    }
  });

  it('rejects occupied summon sites and full follower slots before spending mana', () => {
    const other = world.createMobile({ x: 101, y: 100 });
    Object.assign(other, { controlMaster: player.serial, _followerCost: 4 });
    expect(cast(9003)).toMatchObject({ ok: false, reason: 'too-many-followers' });
    world.destroyMobile(other.serial);
    for (let x = 98; x <= 102; x++) {
      for (let y = 98; y <= 102; y++) world.createMobile({ x, y });
    }
    expect(cast(9003)).toMatchObject({ ok: false, reason: 'no-summon-space' });
    expect(player.mana).toBe(200);
  });

  it('does not place a construct on a roof or beyond a ring of blocked tiles', () => {
    query.findStandingZ = () => 20;
    query.resolveStep = (_map, _x, _y, _z, x, y) =>
      Math.max(Math.abs(x - player.x), Math.abs(y - player.y)) === 1 ? null : 0;
    expect(cast(9003)).toMatchObject({ ok: false, reason: 'no-summon-space' });
    expect(player.mana).toBe(200);
  });
});
