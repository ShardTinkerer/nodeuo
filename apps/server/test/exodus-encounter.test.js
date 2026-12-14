import { EventEmitter } from 'node:events';
import { it, expect, afterEach } from 'vitest';
import * as protocol from '@uo/protocol';
import { World } from '../src/world/world.js';
import { MonsterRegistry } from '../src/world/monsters.js';
import { AIScheduler } from '../src/world/ai.js';
import { registerItemScript, unregisterItemScript, dispatchItemEvent } from '../src/world/item-scripts.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import * as corpse from '../src/corpse.js';
import * as peerlessBosses from '../src/systems/bosses/peerless-bosses.js';
import monsters from '../../scripts/src/data/config/monsters.json';
import aggressive from '../../scripts/src/npcs/ai/aggressive.js';
import quests from '../../scripts/src/quests/chain-loader.js';
import commands, { payStage } from '../../scripts/src/commands/quest/chain.js';
import encounter from '../../scripts/src/systems/exodus-encounter.js';

const id = 'the-exodus-encounter';
const cleanup = [];
afterEach(() => { while (cleanup.length) cleanup.pop()(); });

function setup() {
  const world = new World();
  world.events = new EventEmitter();
  const api = {
    world, game: createScriptGameApi({ world, protocol }), corpse, protocol,
    events: world.events, lifecycle: { event: (bus, name, fn) => fn ? bus.on(name, fn) : world.events.on(bus, name) },
    itemScripts: { register: registerItemScript, unregister: unregisterItemScript },
    systems: { peerlessBosses }, ctx: {}, ai: new AIScheduler(world, {}), combat: {}, spawner: {},
    commands: { register() {}, unregister() {} }, monsters: new MonsterRegistry(),
  };
  for (const row of monsters.filter(m => m.definitionId.startsWith('exodus'))) api.monsters.register(row);
  cleanup.push(aggressive(api), quests(api), commands(api), encounter(api));
  const seed = api.systems.worldContentSeeds.get('exodus-summoning-altar');
  expect(seed.apply().added).toBe(1);
  expect(seed.apply().added).toBe(0);
  const altar = api.game.findItem(i => i.script === 'exodus-summoning-altar');
  expect(altar).toMatchObject({ itemId: 0x1c11, hue: 1943, movable: false });
  altar.parent = 0;
  expect(seed.apply().added).toBe(0);
  const pos = { x: altar.x + 1, y: altar.y, z: altar.z, map: altar.map };
  const player = world.createMobile({ ...pos, name: 'Finder', body: 400, hp: 100 });
  player.client = { send() {}, sendSystemMessage() {} };
  api.game.item.create({ itemId: 0xe75, layer: 21, parent: player.serial });
  const pack = () => [...api.game.inventory.packItems(player)];
  const parts = () => pack().filter(i => i.definitionId === 'exodus-component');
  const chain = api.systems.questChains;
  expect(chain.start(player, id).ok).toBe(true);
  const claim = () => chain.advance(player, id, pack(), reward => payStage(api, player, reward));
  const use = () => dispatchItemEvent(world, altar, 'onUse', player);
  return { api, world, player, pos, parts, pack, claim, chain, use, seed };
}

it('earns six components from real constructs, wakes an AI boss and records its death', () => {
  const { api, world, player, pos, parts, pack, claim, chain, use, seed } = setup();
  for (let i = 0; i < 6; i++) {
    const mob = api.ctx.spawnFactory(world, i % 2 ? 'exodus-minion' : 'exodus-overseer', pos);
    corpse.killMobile(world, mob, player);
  }
  expect(parts()).toHaveLength(6);
  expect(claim().ok).toBe(true);
  use();
  const boss = api.game.findMobile(m => m.kind === 'exodus');
  expect(boss).toMatchObject({ body: 1248, hp: 50000, map: 2 });
  expect(api.ai.bindings.has(boss.serial)).toBe(true);
  expect(parts()).toHaveLength(0);
  expect(chain.status(player, id).stage).toBe(2);
  boss.hp = 40100;
  peerlessBosses.tickBosses(world, 12000, {});
  expect(boss.hp).toBe(40100);
  expect(peerlessBosses.invokeBossDamaged(boss, player, 100, { lastDamageType: 'magery' })).toBe(10);
  corpse.killMobile(world, boss, player);
  expect(claim().ok).toBe(true);
  expect(chain.status(player, id).completed).toBe(true);
  expect(pack().some(i => i.definitionId === 'exodus-core')).toBe(true);
  expect(pack().filter(i => i.itemId === 0xeed).reduce((sum, i) => sum + i.amount, 0)).toBe(1500 + 800 + 25000);
  expect(seed.remove().removed).toBe(1);
});

it('refuses remote use, missing parts, invalid spawns and duplicates without charging', () => {
  const { api, player, parts, claim, chain, use } = setup();
  const stack = api.game.mobile.giveItem(player, { itemId: 0x1053, definitionId: 'exodus-component', amount: 14 });
  expect(claim().ok).toBe(true);
  player.x += 8;
  use();
  player.x -= 8;
  expect(stack.amount).toBe(14);
  stack.amount = 5;
  api.game.mobile.giveItem(player, { itemId: 0x1053, name: 'Exodus Component' });
  use();
  expect(parts()[0].amount).toBe(5);
  stack.amount = 14;
  const spawn = api.ctx.spawnFactory;
  api.ctx.spawnFactory = (world, kind, pos) => ({ ...pos, serial: 12345, kind, body: 1248, hp: 50000 });
  use();
  expect(stack.amount).toBe(14);
  expect(chain.status(player, id).stage).toBe(1);
  api.ctx.spawnFactory = spawn;
  const game = api.game;
  api.game = { ...game, mobile: { ...game.mobile, giveItem: () => null } };
  use();
  expect(api.game.findMobile(m => m.kind === 'exodus')).toBeNull();
  expect(api.ai.bindings.size).toBe(0);
  expect(chain.status(player, id)).toMatchObject({ stage: 1, counters: {} });
  expect(claim().ok).toBe(false);
  expect(stack.amount).toBe(14);
  api.game = game;
  use();
  use();
  expect(stack.amount).toBe(8);
  expect(chain.status(player, id).stage).toBe(2);
});
