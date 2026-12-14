import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { World } from '../src/world/world.js';
import { resolveItemType } from '../src/world/item-types.js';
import { rollMagicProperties } from '../src/world/loot.js';
import registerBulk from '../../scripts/src/quests/bulk-extracted.js';
import { createItem, setItemParent } from '../src/world/items.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import * as quests from '../src/systems/quests/quests.js';
import * as mlQuests from '../src/systems/quests/mlquests.js';
import registerQuests from '../../scripts/src/quests.js';
import registerJournal from '../../scripts/src/commands/quest/questbook.js';
import registerArrow from '../../scripts/src/commands/quest/quest.js';

const templates = new Map(JSON.parse(readFileSync(
  new URL('../../scripts/src/data/config/items.json', import.meta.url), 'utf8',
)).map(t => [t.definitionId, { ...t, itemId: t.artId }]));

function setup(rich = false) {
  const world = new World();
  const sender = world.createMobile({ name: 'Fisher' });
  const pack = createItem(world, { itemId: 0x0E75, parent: sender.serial, layer: 21, gumpId: 0x3C });
  const messages = [], windows = [], commands = new Map(), hooks = new Set();
  const state = { mobile: sender, sendSystemMessage: msg => messages.push(msg), supportsNodeUO: () => rich };
  sender.client = state;
  const dispatch = line => {
    const [cmd, ...args] = line.split(' ');
    return commands.get(cmd).run({ sender, state, world, args }, args);
  };
  const api = {
    world, quests, mlQuests, templates, game: createScriptGameApi({ world }),
    commands: { register: c => commands.set(c.name, c), unregister: c => commands.delete(c), dispatch },
    gumps: { send: (_state, spec, reply) => windows.push({ spec, reply }) },
    quest: { show: vi.fn() },
    corpse: { addKillHook: hook => { hooks.add(hook); return () => hooks.delete(hook); } },
  };
  const dispose = registerQuests(api);
  registerJournal(api);
  registerArrow(api);
  const gold = () => [...world.items.values()].filter(i => i.itemId === 0x0EED).reduce((n, i) => n + i.amount, 0);
  return { api, world, sender, state, pack, dispatch, hooks, dispose, messages, windows, gold };
}

afterEach(() => mlQuests.clearAll());

describe('classic gameplay quest lifecycle', () => {
  it('counts current nested backpack items, settles only the required logs and delivers a functional reward', () => {
    const { world, sender, pack, dispatch, gold } = setup();
    dispatch('questaccept chop-chop');
    const bag = createItem(world, { itemId: 0x0E79, parent: pack.serial, gumpId: 0x40 });
    const logs = createItem(world, { itemId: 0x1BDD, parent: bag.serial, amount: 27 });
    dispatch('questprogress');
    expect(sender.activeQuests[0].progress[0]).toBe(25);
    setItemParent(world, logs, null);
    dispatch('questturn chop-chop');
    expect(gold()).toBe(0);
    expect(sender.activeQuests[0].progress[0]).toBe(0);
    setItemParent(world, logs, bag.serial);
    dispatch('questturn chop-chop');
    dispatch('questturn chop-chop');
    expect(gold()).toBe(350);
    expect(logs.amount).toBe(2);
    expect(sender.activeQuests).toHaveLength(0);
    expect([...world.items.values()].find(i => i.definitionId === 'hatchet')).toMatchObject({
      parent: pack.serial, script: 'hatchet',
    });
  });

  it('accepts the exact quest item and grants one bag when BaseReward carries a cliloc', () => {
    const { api, world, sender, pack, dispatch } = setup();
    api.itemTypes = { resolve: resolveItemType };
    api.loot = { rollMagicProperties };
    dispatch('questaccept sub-contracting');
    const data = { parent: pack.serial, itemId: 0x0EFE, blessed: true, definitionId: 'SamplesOfCorruptedWater' };
    const other = createItem(world, data);
    for (let i = 0; i < 2; i++) createItem(world, { ...data, questItem: true });
    dispatch('questturn sub-contracting');
    expect(sender.activeQuests[0].progress[0]).toBe(2);
    createItem(world, { ...data, questItem: true });
    dispatch('questturn sub-contracting');
    expect(sender.activeQuests).toHaveLength(0);
    expect(world.items.has(other.serial)).toBe(true);
    const bags = [...world.items.values()].filter(i => i.definitionId === 'LargeTreasureBag');
    expect(bags).toHaveLength(1);
    expect(bags[0]).toMatchObject({ amount: 1, parent: pack.serial, gumpId: 0x003D });
    const children = [...world.items.values()].filter(i => i.parent === bags[0].serial);
    expect(children).toHaveLength(4);
    expect(children.every(item => item.definitionId && item._magicProps.length > 0)).toBe(true);
  });

  it('distinguishes extracted ML quantities and removes an incomplete bag before retry', () => {
    const { api, world, sender, pack, dispatch, messages } = setup(true);
    registerBulk(api);
    const def = mlQuests.getQuest('sub-contracting');
    expect(def.rewards[0]).toMatchObject({ definitionId: 'LargeTreasureBag', amount: 1 });
    expect(mlQuests.listQuests().flatMap(q => q.rewards)).toContainEqual(
      expect.objectContaining({ definitionId: 'Gold', amount: 500 }),
    );
    api.itemTypes = { resolve: resolveItemType };
    mlQuests.offer(sender, def.id);
    mlQuests.trackCollect(sender, def.objectives[0].itemType, 3);
    dispatch('mlquest turn sub-contracting');
    expect(sender.mlQuests[0].turnedIn).toBeFalsy();
    const samples = createItem(world, {
      parent: pack.serial, itemId: 0x0EFE, definitionId: 'SamplesOfCorruptedWater',
      blessed: true, questItem: true, amount: 3,
    });
    dispatch('quest list-gump');
    expect(messages.some(m => m.startsWith('MLQ obj sub-contracting 0 3/3'))).toBe(true);
    const game = api.game;
    let n = 0;
    api.game = { ...game, item: { ...game.item, create: data => ++n === 2 ? null : game.item.create(data) } };
    dispatch('mlquest turn sub-contracting');
    expect(n).toBe(2);
    expect(world.items.size).toBe(2);
    expect(world.items.get(samples.serial).amount).toBe(3);
    expect(sender.mlQuests[0].turnedIn).toBeFalsy();
    api.game = game;
    dispatch('mlquest turn sub-contracting');
    expect(world.items.size).toBe(6);
    expect(sender.mlQuests[0].turnedIn).toBe(true);
  });

  it('does not spend fish or award partial gold when creation of the pole fails', () => {
    const { api, world, pack, dispatch, sender, gold } = setup();
    const fish = createItem(world, { itemId: 0x09CC, parent: pack.serial, amount: 10 });
    dispatch('questaccept first-bite');
    const game = api.game;
    api.game = { ...game, mobile: { giveItem: (mob, data) =>
      data.definitionId === 'fishing-pole' ? null : game.mobile.giveItem(mob, data) } };
    dispatch('questturn first-bite');
    expect(gold()).toBe(0);
    expect(sender.activeQuests).toHaveLength(1);
    expect(world.items.get(fish.serial)?.amount).toBe(10);
    api.game = game;
    dispatch('questturn first-bite');
    expect(world.items.has(fish.serial)).toBe(false);
    expect(gold()).toBe(150);
  });

  it('keeps dialogue rewards claimable without a pack, and disposes the kill hook on reload', () => {
    const { api, world, pack, dispatch, hooks, dispose, sender, gold } = setup();
    dispose();
    registerQuests(api);
    expect(hooks.size).toBe(1);
    dispatch('questaccept rats-in-the-cellar');
    expect(quests.completeQuest(sender, 'rats-in-the-cellar')).toBeNull();
    for (let n = 0; n < 5; n++) for (const hook of hooks) hook(world, { kind: 'rat' }, sender);
    dispatch('questtalk rats-in-the-cellar');
    setItemParent(world, pack, null);
    dispatch('questchoose rats-in-the-cellar 1');
    expect(sender.activeQuests).toHaveLength(1);
    expect(gold()).toBe(0);
    setItemParent(world, pack, sender.serial);
    pack.layer = 21;
    dispatch('questchoose rats-in-the-cellar 1');
    expect(gold()).toBe(200);
  });

  it('groups both registries in the ordinary journal and gives executable hints', () => {
    const { dispatch, windows, messages, sender } = setup();
    mlQuests.registerQuest({ id: 'help', title: 'Help!', objectives: [{ type: 'slay', kind: 'rat' }] });
    mlQuests.offer(sender, 'help');
    mlQuests.trackKill(sender, 'rat');
    dispatch('questaccept chop-chop');
    dispatch('quest list-gump');
    const { spec, reply } = windows[0];
    expect(spec.texts).toContain('Active: Chop Chop');
    expect(spec.texts).toContain('Complete: Help!');
    reply({ buttonId: 101 });
    expect(messages.at(-1)).toContain('[mlquest turn help');
    expect(messages.some(m => m.startsWith('MLQ '))).toBe(false);
  });

  it('feeds the negotiated quest board without replacing the coordinate arrow', () => {
    const { api, sender, state, messages, dispatch } = setup(true);
    dispatch('quest 123 456');
    expect(api.quest.show).toHaveBeenCalledWith(state, 123, 456);
    dispatch('quest accept chop-chop');
    dispatch('quest list-gump');
    expect(messages).toContain('MLQ active chop-chop 0 Chop Chop');
    expect(messages).toContain('MLQ obj chop-chop 0 0/25 Bring 25 logs');
    expect(messages.at(-1)).toBe('MLQ end');
    dispatch('quest abandon chop-chop');
    expect(sender.activeQuests).toHaveLength(0);
  });

  it('looks up the definition and script of a selected ML item reward', () => {
    const { sender, world, dispatch, gold } = setup();
    mlQuests.registerQuest({ id: 'tools', objectives: [{ type: 'slay', kind: 'rat' }],
      rewards: [{ type: 'gold', amount: 65_000 }],
      rewardChoices: [{ key: 'axe', item: { itemType: 'hatchet' } }] });
    mlQuests.offer(sender, 'tools');
    mlQuests.trackKill(sender, 'rat');
    dispatch('mlquest turn tools axe');
    dispatch('mlquest turn tools axe');
    const rewards = [...world.items.values()].filter(i => i.definitionId === 'hatchet');
    expect(rewards).toHaveLength(1);
    expect(rewards[0].script).toBe('hatchet');
    expect(gold()).toBe(65_000);
    expect([...world.items.values()].filter(i => i.itemId === 0x0EED).map(i => i.amount)).toEqual([60_000, 5_000]);
    expect(sender.mlQuests[0]).toMatchObject({ turnedIn: true, rewardChoice: 'axe' });
  });
});
