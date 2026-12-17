import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as protocol from '@uo/protocol';
import registerSpells, { ALL } from '../../scripts/src/spells/index.js';
import registerReagents from '../../scripts/src/spells/reagents.js';
import registerPolymorph from '../../scripts/src/commands/combat/polymorph.js';
import skills from '../../scripts/src/data/config/skills.json';
import monsters from '../../scripts/src/data/config/monsters.json';
import { combat, dispatchCastFromMacro } from '../src/net/handlers.js';
import { effectiveWeaponSkill, primaryWeaponSkillId } from '../src/combat-formulas.js';
import { SKILL_ACTION_IDS } from '../src/net/skill-actions.js';
import { tryGainStat } from '../src/skill-gain.js';
import * as spells from '../src/systems/spells/index.js';
import * as spellReagents from '../src/systems/spells/reagents.js';
import * as statusEffects from '../src/status-effects.js';
import * as items from '../src/world/items.js';
import * as attributes from '../src/world/attributes.js';
import * as poison from '../src/poison.js';
import { serializeMobile, restoreWorld, snapshotWorld } from '../src/world/persistence.js';
import { World } from '../src/world/world.js';

const errors = [];
let unloadSpells, unloadReagents;
beforeAll(async () => {
  const api = {
    protocol, items, poison, attributes, statusEffects, combat, systems: { spells, spellReagents },
    monsters: new Map(monsters.map((row) => [row.definitionId, row])),
    log(message) {
      if (message.includes('threw') || message.includes('unknown tag')) errors.push(message);
    },
  };
  unloadSpells = registerSpells(api);
  unloadReagents = await registerReagents(api);
  expect(errors).toEqual([]);
});
afterAll(() => { unloadSpells(); unloadReagents(); });
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(0.1);
});
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  expect(errors.splice(0)).toEqual([]);
});

function fixture() {
  const world = new World();
  const caster = world.createMobile({
    name: 'Mage', body: 0x191, hue: 0x482, sex: 1, mana: 200, manaMax: 200,
    hp: 100, hpMax: 100, x: 100, y: 100, skills: Object.fromEntries(skills.map(s => [s.id, 120])),
  });
  caster.isPlayer = true;
  // Prepared character for the complete effect/resource sweep. Unlearned
  // casts are exercised separately in mastery-learning.test.js.
  caster.masteryUnlocked = new Set([
    'bard:despair', 'bard:inspire', 'bard:invigorate', 'bard:perseverance', 'bard:resilience',
    'bard:tribulation', 'bard:whispering', 'melee:rampage', 'melee:onslaught', 'melee:stagger',
    'melee:toughness', 'caster:manashield', 'caster:mysticweapon', 'caster:heightensenses',
    'tame:combattraining', 'tame:bodyguard', 'ranged:pierce',
  ]);
  caster.tithingPoints = 20;
  const target = world.createMobile({ name: 'Target', x: 101, y: 100, hp: 250, hpMax: 250, notoriety: 5 });
  caster.youngOptOut = true;
  target.youngOptOut = true;
  const state = {
    mobile: caster, send: vi.fn(), sendSystemMessage: vi.fn(), account: { accessLevel: 'Player' },
    ctx: { world, attributes, handlers: { dispatchCast: dispatchCastFromMacro } },
  };
  caster.client = state;
  target.client = { mobile: target, send: vi.fn(), sendSystemMessage: vi.fn(), ctx: state.ctx };
  const pack = items.createItem(world, { itemId: 0xE75, layer: 21, parent: caster.serial, gumpId: 0x3C });
  const supply = id => (spellReagents.reagentsFor(id) ?? []).map(itemId =>
    items.createItem(world, { itemId, parent: pack.serial, amount: 2 }));
  const cast = (spellId, picked = null, extra = {}) => spells.castSpell({
    caster, spellId, target: picked, world, instant: true, accessLevel: 'Player', ...extra,
  });
  return { world, caster, target, state, supply, cast };
}

describe('authored spell pipeline', () => {
  it.each(ALL)('$id $slug — registers, checks resources and invokes the effect', (spell) => {
    const { caster, target, cast, supply, state } = fixture();
    const def = spells.getSpell(spell.id);
    const tile = { x: target.x, y: target.y, z: target.z, map: target.map };
    const picked = !spell.needsTarget ? null : spell.targetKind === 'location' ? tile : target;
    expect(def.trainingDifficulty == null || Number.isFinite(def.trainingDifficulty)).toBe(true);
    expect(def.requiresTarget).toBe(!!spell.needsTarget);
    if (def.requiresTarget) {
      expect(cast(spell.id)).toMatchObject({ ok: false, reason: 'missing-target' });
      if (def.targetKind === 'object') expect(cast(spell.id, tile).ok).toBe(false);
    }
    if (spell.mana && !def.tithing) {
      caster.mana = spell.mana - 1;
      expect(cast(spell.id, picked)).toMatchObject({ ok: false, reason: 'low-mana' });
      caster.mana = 200;
    }
    const stacks = supply(spell.id);
    expect(stacks.length).toBe(spell.reagents?.length ?? 0);
    const effect = vi.spyOn(def, 'effect');
    expect(cast(spell.id, picked)).toEqual({ ok: true });
    expect(effect).toHaveBeenCalledOnce();
    expect(caster.tithingPoints).toBe(20 - (def.tithing ?? 0));
    const manaPaid = def.tithing ? 0 : spell.mana;
    if (manaPaid) {
      const manaPacket = state.send.mock.calls.find(([pkt]) => pkt[0] === 0xA2)?.[0];
      expect(manaPacket).toEqual(protocol.manaUpdate({ serial: caster.serial, current: 200 - manaPaid, max: 200 }));
    } else {
      expect(caster.mana).toBe(200);
    }
    for (const stack of stacks) expect(stack.amount).toBe(1);
  });

  it('uses the right skill for bard songs and preserves elemental damage types in the registry', () => {
    const { caster, cast } = fixture();
    caster.skills = { 29: 120, 30: 20 };
    expect(cast(721)).toMatchObject({ ok: false, reason: 'low-skill' });
    for (const id of [720, 721, 722, 723, 724, 725, 726]) expect(spells.getSpell(id).skillId).toBe(30);
    for (const id of [507, 610, 686, 690, 691]) expect(spells.getSpell(id).targetKind).toBe('location');
    expect(spells.getSpell(18).damageType).toEqual({ fire: 100 });
    expect(spells.getSpell(42).damageType).toEqual({ physical: 50, energy: 50 });
    expect(spells.getSpell(110).damageType).toEqual({ poison: 100 });
  });

  it('applies equipment costs and training once after a prepared targeted cast', () => {
    const { state, caster, target } = fixture();
    caster.skills = { 26: 40 };
    caster.attributes = { fasterCasting: 2, lowerReagentCost: 100, lowerManaCost: 40 };
    dispatchCastFromMacro(state, 18, { targetSerial: target.serial });
    vi.advanceTimersByTime(spells.getSpell(18).delayMs - 501);
    expect(caster.mana).toBe(200);
    vi.advanceTimersByTime(1);
    expect(caster.mana).toBe(195);
    expect(caster.skills[26]).toBe(41);
    expect(target.hp).toBeLessThan(250);
    expect(target._lastDamageType).toEqual({ fire: 100 });
    expect(state.send.mock.calls.some(([pkt]) => pkt[0] === 0x6C)).toBe(false);
    expect(state.send.mock.calls.some(([pkt]) => pkt[0] === 0x3A && pkt[5] === 25)).toBe(true);
  });

  it('respects the element of the spell and the target armour', () => {
    const { target, cast, supply } = fixture();
    target.resist = { fire: 50, cold: 0 };
    supply(18);
    expect(cast(18, target)).toEqual({ ok: true });
    const resisted = 250 - target.hp;
    target.resist = { fire: 0, cold: 50 };
    attributes.markAttrDirty(target);
    expect(cast(18, target)).toEqual({ ok: true });
    expect(resisted).toBe(Math.floor((250 - target.hp - resisted) / 2));
  });

  it('interrupts preparation without charging or refunding unspent mana or leaving a stale cursor', () => {
    const { state, caster } = fixture();
    dispatchCastFromMacro(state, 18);
    expect(spells.disturbCast(caster)).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(caster.mana).toBe(200);
    expect(state.targetCallbacks?.size ?? 0).toBe(0);
  });

  it('keeps free stances available at zero mana and blocks dead casters', () => {
    const { caster, cast } = fixture();
    caster.mana = 0;
    expect(cast(401)).toEqual({ ok: true });
    expect(caster.mana).toBe(0);
    caster.ghost = true;
    expect(cast(401)).toMatchObject({ ok: false, reason: 'dead' });
  });
});

describe('form and stat rollback', () => {
  it.each([[56, 0xD9], [503, 0xE1], [609, 0x11D], [684, 705], [107, 749], [106, 746], [116, 748], [113, 0x191]])(
    'restores both body fields, owner and observer after spell %i', (id, body) => {
      const { world, caster, target, state, cast, supply } = fixture();
      supply(id);
      expect(cast(id)).toEqual({ ok: true });
      expect(caster).toMatchObject({ body, bodyId: body });
      expect(serializeMobile(caster)).toMatchObject({ body: 0x191, bodyId: 0x191, hue: 0x482 });
      expect(serializeMobile(caster)._origBody).toBeUndefined();
      expect(serializeMobile(caster)._resistOverlay ?? null).toBeNull();
      expect(caster.body).toBe(body);
      state.send.mockClear();
      target.client.send.mockClear();
      statusEffects.tickAll(world, Date.now() + 200_000);
      expect(caster).toMatchObject({ body: 0x191, bodyId: 0x191, hue: 0x482 });
      expect(caster._origBody).toBeUndefined();
      expect(state.send.mock.calls.some(([pkt]) => pkt[0] === 0x20)).toBe(true);
      expect(target.client.send.mock.calls.some(([pkt]) => pkt[0] === 0x77)).toBe(true);
    });

  it('charges the selected command form once and removes the timer when manually reverting', () => {
    const { world, caster, state, supply, cast } = fixture();
    let command;
    registerPolymorph({ world, ctx: state.ctx, statusEffects, commands: { register: cmd => { command = cmd; } } });
    supply(56);
    command.run({ sender: caster, state }, ['ratman']);
    vi.advanceTimersByTime(spells.getSpell(56).delayMs);
    expect(caster.body).toBe(0x2A);
    expect(cast(56)).toMatchObject({ ok: false, reason: 'already-transformed' });
    expect(caster.mana).toBe(160);
    command.run({ sender: caster, state }, ['revert']);
    expect(caster.body).toBe(0x191);
    expect(statusEffects.has(caster, 'polymorph')).toBe(false);
    caster.mountedFrom = 123;
    expect(cast(56)).toMatchObject({ ok: false, reason: 'dismount-first' });
    expect(caster.mana).toBe(160);
  });

  it('saves the underlying stats and locks without dropping active buffs in the live world', () => {
    const { world, caster, supply, cast, state } = fixture();
    caster.statLocks = { str: 1, dex: 2, int: 0 };
    caster.statCap = 240;
    caster._resistOverlay = { fire: 12, cold: 0, physical: 0, energy: 0, poison: 0 };
    for (const id of [16, 17, 27]) {
      supply(id);
      expect(cast(id, caster)).toEqual({ ok: true });
    }
    expect(caster.str).toBe(60);
    const restored = new World();
    restoreWorld(restored, JSON.parse(JSON.stringify(snapshotWorld(world))));
    expect(restored.mobiles.get(caster.serial)).toMatchObject({
      str: 50, dex: 50, int: 50, statLocks: caster.statLocks, statCap: 240, _resistOverlay: { fire: 12 },
    });
    expect(caster._resistOverlay.fire).toBe(2);
    statusEffects.tickAll(world, Date.now() + 100_000);
    expect(caster).toMatchObject({ str: 50, dex: 50, int: 50, _resistOverlay: { fire: 12 } });
    expect(state.send.mock.calls.filter(([pkt]) => pkt[0] === 0x11)).toHaveLength(6);
  });

  it('repairs old saves containing a living body id on a ghost', () => {
    const { world } = fixture();
    const snapshot = snapshotWorld(world);
    Object.assign(snapshot.mobiles[0], { ghost: true, hp: 0 });
    restoreWorld(world, snapshot);
    expect(world.mobiles.get(snapshot.mobiles[0].serial)).toMatchObject({ ghost: true, body: 0x193, bodyId: 0x193 });
  });
});

describe('skill progression', () => {
  it('classifies all 58 skills and honors skill locks on the same ids used by wire deltas', () => {
    const passive = [6, 26, 27, 28, 32, 41, 42, 43, 44, 50, 51, 52, 53, 54, 55, 56, 58];
    expect([...SKILL_ACTION_IDS, ...passive].sort((a, b) => a - b)).toEqual(skills.map(s => s.id));
    expect(skills).toHaveLength(58);
    for (const { id, primary } of skills) {
      expect(['STR', 'DEX', 'INT']).toContain(primary);
      const mob = { skills: { [id]: 40 }, skillLocks: { [id]: 'locked' }, client: { send: vi.fn() } };
      expect(combat.awardSkill(mob, id, 40, () => 0)).toBeNull();
      mob.skillLocks[id] = 1;
      expect(combat.awardSkill(mob, id, 40, () => 0)).toBeNull();
      mob.skillLocks[id] = 'up';
      expect(combat.awardSkill(mob, id, 40, () => 0)).toBe(41);
      expect(mob.client.send.mock.calls.at(-1)[0]).toEqual(protocol.sendSkills({
        skills: [{ id, value: 41, base: 41, lock: 0, cap: 100 }], type: 0xDF,
      }));
    }
  });

  it('uses and trains the wielded skill even if another weapon is better', () => {
    const mob = { skills: { 41: 120 }, _weapon: { skill: 32 } };
    expect(primaryWeaponSkillId(mob)).toBe(32);
    expect(effectiveWeaponSkill(mob)).toBe(0);
    mob.skills[32] = 62;
    expect(effectiveWeaponSkill(mob)).toBe(62);
  });

  it('trains the primary stat, respecting caps, locks, buffs and resource limits', () => {
    const { caster } = fixture();
    Object.assign(caster, { str: 89, dex: 75, int: 70, stam: 75, stamMax: 75, statCap: 225 });
    caster.effects = [{ data: { statDeltas: { str: 10 } } }];
    caster.statLocks = { str: 0, dex: 2, int: 0 };
    expect(tryGainStat(caster, 'STR', () => 0)).toEqual({ stat: 'str', donor: null });
    expect(caster).toMatchObject({ str: 90, hpMax: 101, hp: 100 });
    expect(tryGainStat(caster, 'DEX', () => 0)).toBeNull();
    expect(tryGainStat(caster, 'INT', () => 0)).toBeNull();
    caster.statLocks.dex = 1;
    expect(tryGainStat(caster, 'INT', () => 0)).toEqual({ stat: 'int', donor: 'dex' });
    expect(caster).toMatchObject({ dex: 74, stamMax: 74, stam: 74, int: 71, manaMax: 201, mana: 200 });
    caster.statCaps = { int: 71 };
    expect(tryGainStat(caster, 'INT', () => 0)).toBeNull();
    expect(caster.dex).toBe(74);
  });
});
