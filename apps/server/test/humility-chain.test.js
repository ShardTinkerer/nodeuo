import { afterEach, expect, it, vi } from 'vitest';
import { PacketWriter } from '@uo/protocol';
import { buildHandlers } from '../src/net/handlers.js';
import { Stage } from '../src/net/net-state.js';
import { World } from '../src/world/world.js';
import * as items from '../src/world/items.js';
import { registerItemScript, unregisterItemScript, dispatchItemEvent } from '../src/world/item-scripts.js';
import { resolveItemType } from '../src/world/item-types.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import * as shrines from '../src/systems/shrines.js';
import registerVendor from '../../scripts/src/npcs/vendors/vendor.js';
import registerChains from '../../scripts/src/quests/chain-loader.js';
import { payStage } from '../../scripts/src/commands/quest/chain.js';
import registerRewards from '../../scripts/src/items/loaders/quest-rewards.js';
import registerShrines, { placeCanonicalShrines } from '../../scripts/src/items/behaviors/shrines.js';
import buildRobe from '../../scripts/src/items/scripts/functional/beggars-robe.js';
import registerBeg from '../../scripts/src/skills/beg.js';

const dispose = [];
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  for (const fn of dispose.splice(0).reverse()) fn();
  unregisterItemScript('beggars-robe');
  unregisterItemScript('shrine');
});

it('buys and equips the robe over UO, receives five actual donations and visits the shrine', () => {
  vi.useFakeTimers();
  const world = new World();
  const point = { x: 100, y: 100, z: 0, map: 1 };
  const player = world.createMobile({ ...point, str: 50, dex: 50, int: 50 });
  const state = {
    stage: Stage.InWorld, mobile: player, heldItem: null, openContainers: new Set(),
    accountName: 'humility-test', account: { accessLevel: 'Player' },
    ctx: { world, config: { logPackets: false }, commands: null, handlers: null },
    send: vi.fn(), sendSystemMessage: vi.fn(),
  };
  player.client = state;
  player.karma = 0;
  player.skills = {};
  const bag = mob => items.createItem(world, { itemId: 0x0E75, gumpId: 0x3C, layer: 21, parent: mob.serial });
  const pack = bag(player);
  const gold = items.createItem(world, { itemId: 0x0EED, amount: 80, parent: pack.serial });
  const tailor = world.createMobile({ ...point, body: 0x191 });
  tailor.vendorKind = 'tailor';
  const donor = world.createMobile({ ...point, body: 0x190 });
  const coins = items.createItem(world, { itemId: 0x0EED, amount: 8, parent: bag(donor).serial });
  const commands = new Map(), templates = new Map();
  let shop, reply;
  const api = {
    world, items, game: createScriptGameApi({ world }), systems: { shrines },
    itemTypes: { resolve: resolveItemType }, itemScripts: { register: registerItemScript },
    templates: { registerTemplate: t => templates.set(t.name, t), get: key => templates.get(key) },
    vendors: { register: binding => { shop = binding; } },
    commands: { register: c => commands.set(c.name, c), unregister: key => commands.delete(key) },
    targeting: { request: (_state, callback) => { reply = callback; } },
    ai: { registerBehavior() {}, unregisterBehavior() {}, attach() {} },
    protocol: { mobileIncoming: () => [], containerContentUpdate: () => [], removeEntity: () => [] },
  };
  dispose.push(registerChains(api), registerVendor(api), registerShrines(api), registerBeg(api), registerRewards(api));
  registerItemScript(buildRobe(api));
  placeCanonicalShrines(api);
  const chains = api.systems.questChains;
  const id = 'cloak-of-humility';
  const settle = () => chains.advance(player, id, [], reward => payStage(api, player, reward));
  expect(chains.start(player, id).ok).toBe(true);
  const stock = shop.listStock().find(i => i.definitionId === 'beggars-robe');
  shop.onBuy(state, [{ serial: stock.serial, amount: 1 }]);
  expect(gold.amount).toBe(10);
  const robe = [...world.items.values()].find(i => i.definitionId === 'beggars-robe');
  expect(robe).toMatchObject({ clothing: true, equipLayer: 22, parent: pack.serial, script: 'beggars-robe' });
  expect(settle().ok).toBe(false);
  const handlers = buildHandlers();
  function wear(item, layer) {
    const lift = new PacketWriter(7);
    lift.writeU8(7); lift.writeU32(item.serial); lift.writeU16(1);
    handlers[7](state, lift.bytes());
    const equip = new PacketWriter(10);
    equip.writeU8(0x13); equip.writeU32(item.serial); equip.writeU8(layer); equip.writeU32(player.serial);
    handlers[0x13](state, equip.bytes());
    expect(item).toMatchObject({ parent: player.serial, layer });
  }
  wear(robe, 22);
  expect(settle().ok).toBe(true);

  player.karma = 6000;
  player.skills[7] = 100;
  const beg = () => {
    commands.get('beg').run({ sender: player, state });
    reply({ serial: donor.serial });
    vi.advanceTimersByTime(31_000);
  };
  vi.spyOn(Math, 'random').mockReturnValue(0.1);
  donor.map = 0;
  beg();
  donor.map = 1;
  items.setItemParent(world, pack, null);
  beg();
  expect(coins.amount).toBe(8);
  items.setItemParent(world, pack, player.serial);
  pack.layer = 21;
  for (let i = 0; i < 4; i++) beg();
  expect(settle().ok).toBe(false);
  beg();
  expect(coins.amount).toBe(3);
  expect(settle().ok).toBe(true);

  const shrine = [...world.items.values()].find(i => i.shrine?.name === 'Humility');
  dispatchItemEvent(world, shrine, 'onUse', player);
  expect(settle().ok).toBe(false);
  api.game.mobile.move(player, { map: shrine.map, x: shrine.x + 1, y: shrine.y, z: shrine.z });
  dispatchItemEvent(world, shrine, 'onUse', player);
  expect(settle().completedChain).toBe(true);
  expect(player.virtues.humility).toBe(10);
  const cloak = [...world.items.values()].find(i => i.definitionId === id);
  expect(cloak).toMatchObject({ itemId: 5397, clothing: true, equipLayer: 20, parent: pack.serial });
  wear(cloak, 20);
});
