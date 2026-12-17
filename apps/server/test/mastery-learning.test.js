import { afterEach, describe, expect, it, vi } from 'vitest';
import * as protocol from '@uo/protocol';
import * as masteryAbilities from '../src/systems/mastery-abilities.js';
import * as spells from '../src/systems/spells/index.js';
import { CommandRegistry } from '../src/net/commands.js';
import { dispatchCastFromMacro } from '../src/net/handlers.js';
import { World } from '../src/world/world.js';
import { restoreWorld, snapshotWorld } from '../src/world/persistence.js';
import registerSpells from '../../scripts/src/spells/index.js';
import registerParity from '../../scripts/src/spells/servuo-p1-spell-parity.js';
import registerMastery from '../../scripts/src/commands/magic/mastery.js';

const dispose = [];
afterEach(() => {
  while (dispose.length) dispose.pop()();
  vi.useRealTimers();
});

function setup() {
  vi.useFakeTimers();
  const world = new World();
  const player = world.createMobile({ mana: 200, manaMax: 200, skills: { 26: 95, 30: 120, 36: 90, 28: 90, 32: 90 } });
  player.isPlayer = true;
  const lines = [];
  const ctx = { world, handlers: { dispatchCast: dispatchCastFromMacro } };
  const state = player.client = { mobile: player, account: { accessLevel: 'Player' }, ctx,
    send: vi.fn(), sendSystemMessage: text => lines.push(text) };
  const api = { ctx, world, commands: new CommandRegistry(), protocol, systems: { masteryAbilities, spells } };
  dispose.push(registerSpells(api), registerParity(api), registerMastery(api));
  const run = text => expect(api.commands.dispatch('mastery ' + text, { state, sender: player, world })).toBe(true);
  const cast = id => spells.castSpell({ caster: player, spellId: id, world, instant: true, accessLevel: 'Player' });
  return { player, world, state, run, cast, lines };
}

describe('Mastery lessons', () => {
  it('lists all five schools and maps every active spell, including the parity wrappers', () => {
    const { run, lines } = setup();
    run('gump');
    expect(lines).toContain('@@OPEN_MASTERY_GUMP@@');
    const all = new Set();
    for (const school of ['bard', 'caster', 'ranged', 'melee', 'tame']) {
      lines.length = 0;
      run('list ' + school);
      expect(lines.length).toBeGreaterThan(1);
      for (const text of lines.slice(1)) {
        expect(text.startsWith('Mastery (' + school + ')')).toBe(true);
        const id = Number(text.match(/#(\d+)/)?.[1]);
        expect(all.has(id)).toBe(false);
        all.add(id);
        expect(spells.getSpell(id)?.effect).toBeTypeOf('function');
      }
    }
    const expected = [...spells.spellsBySchool('mastery'), ...spells.spellsBySchool('bard-mastery')];
    expect(all).toEqual(new Set(expected.map(def => def.id)));
    expect(all.size).toBe(26);
    expect(spells.getSpell(703)).toMatchObject({ name: 'Rampage', mana: 30 });
    expect(spells.getSpell(709)).toMatchObject({ name: 'Heighten Senses', mana: 10 });
  });

  it('blocks untrained, dead and numeric bypasses, then learns, casts once and survives a save', () => {
    const { world, player, run, cast, lines } = setup();
    expect(cast(702)).toMatchObject({ ok: false, reason: 'mastery-locked' });
    expect(player.mana).toBe(200);
    player.skills[26] = 89;
    run('learn Mana Shield');
    expect(lines.at(-1)).toMatch(/Train.*90 Magery/);
    player.skills[26] = 900;
    player.ghost = true;
    run('learn 702');
    expect(player.masteryUnlocked).toBeUndefined();
    player.ghost = false;
    run('learn mana-shield');
    run('learn 702');
    expect(player.masteryUnlocked).toEqual(new Set(['caster:manashield']));
    run('use Mana Shield');
    vi.advanceTimersByTime(2000);
    expect(player.mana).toBe(180);
    expect(player._manaShieldUntil).toBeGreaterThan(Date.now());
    const reload = new World();
    restoreWorld(reload, JSON.parse(JSON.stringify(snapshotWorld(world))));
    const restored = reload.mobiles.get(player.serial);
    expect(masteryAbilities.masteryLesson(restored, spells.getSpell(702))).toMatchObject({ usable: true, status: 'Known' });
    restored.skills[26] = 20;
    expect(masteryAbilities.masteryLesson(restored, spells.getSpell(702))).toMatchObject({ usable: false, status: 'Train' });
  });

  it('keeps songs quest-only, allows narrowly scoped practice and reads existing reward tags', () => {
    const { player, run, cast, lines } = setup();
    run('learn Inspire');
    expect(lines.at(-1)).toMatch(/Quest.*Bard Master/);
    expect(cast(721)).toMatchObject({ ok: false, reason: 'mastery-locked' });
    player._chainQuests = { 'bard-mastery-2-felean': { stage: 2 }, 'bard-mastery-3-hareus': { stage: 2 } };
    for (const id of [720, 725, 726]) {
      expect(masteryAbilities.masteryLesson(player, spells.getSpell(id))).toMatchObject({ status: 'Trial', usable: true });
    }
    expect(cast(726)).toEqual({ ok: true });
    player._chainQuests['bard-mastery-3-hareus'].completed = true;
    expect(cast(726)).toMatchObject({ ok: false, reason: 'mastery-locked' });
    expect(player.masteryUnlocked).toBeUndefined();
    player.masteryUnlocked = ['bard:inspire'];
    expect(cast(721)).toEqual({ ok: true });
    expect(player.mana).toBe(110);
  });
});
