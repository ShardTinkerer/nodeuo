import { afterEach, describe, expect, it, vi } from 'vitest';
import { containerContentUpdate, removeEntity } from '@uo/protocol';
import { World } from '../src/world/world.js';
import { createItem, destroyItem, setItemParent, findMergeableStack, mergeStacks } from '../src/world/items.js';
import { snapshotWorld, restoreWorld } from '../src/world/persistence.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import { createWorldQueryApi } from '../src/world/query-api.js';
import { createWorldOpsApi } from '../src/world/ops-api.js';
import * as auctionHouse from '../src/systems/economy/auction-house.js';
import * as playerVendor from '../src/systems/economy/player-vendor.js';
import registerAuction from '../../scripts/src/commands/economy/auction.js';
import registerPlayerVendor from '../../scripts/src/commands/economy/playervendor.js';

const scroll = {
  definitionId: 'custom-spell-scroll', artId: 0x1f2d, hue: 0x0481, weight: 1,
  script: 'custom-spell-scroll', customSpellId: 61001, stackable: false, author: 'Aster',
  name: 'Schema Scroll: Moon Tide · Aster #61001 [Study]',
};
const pos = { x: 10, y: 10, z: 0, map: 1 };

function createPlayer(world, name, amount) {
  const mob = world.createMobile({ ...pos, name, body: 0x190, isPlayer: true });
  const pack = createItem(world, { ...pos, itemId: 0x0e75, parent: mob.serial, layer: 21, gumpId: 0x3c });
  createItem(world, { ...pos, parent: pack.serial, itemId: 0x0eed, amount });
  return { mob, pack };
}

function commands(world) {
  const registry = new Map();
  const api = {
    world, systems: { auctionHouse, playerVendor },
    query: createWorldQueryApi(world), ops: createWorldOpsApi(world),
    protocol: { containerContentUpdate, removeEntity },
    items: { createItem, destroyItem, setItemParent },
    targeting: { request: vi.fn() },
    commands: { register: command => registry.set(command.name, command) },
  };
  api.game = createScriptGameApi(api);
  registerAuction(api);
  registerPlayerVendor(api);
  const run = (sender, cmd, ...args) => {
    sender.client ??= { mobile: sender, send: vi.fn(), sendSystemMessage: vi.fn() };
    const command = registry.get(cmd);
    expect(command.access).toBe('Player');
    command.run({ sender, state: sender.client, args }, args);
  };
  const pick = item => api.targeting.request.mock.lastCall[1]({ serial: item.serial });
  const gold = mobile => [...api.game.inventory.packItems(mobile)]
    .reduce((n, item) => n + (item.itemId === 0x0eed ? item.amount : 0), 0);
  return { run, pick, gold, inventory: api.game.inventory };
}

afterEach(() => playerVendor.rebuildVendorIndex(new World()));

it('withdraws player vendor proceeds in protocol-sized piles or leaves the balance intact', () => {
  const world = new World();
  const { mob, pack } = createPlayer(world, 'Scribe', 1);
  const vendor = playerVendor.placeVendor(world, mob, { deposit: 75000 });
  const { run, gold, inventory } = commands(world);
  pack.capacity = 2;
  run(mob, 'pv', 'withdraw', '75000');
  expect(gold(mob)).toBe(1);
  expect(vendor.playerVendor.bankBalance).toBe(75000);
  pack.capacity = 3;
  run(mob, 'pv', 'withdraw', '75000');
  expect(gold(mob)).toBe(75001);
  expect(vendor.playerVendor.bankBalance).toBe(0);
  expect([...inventory.packItems(mob)].map(i => i.amount)).toEqual([1, 60000, 15000]);
});

describe('custom spell scroll sales', () => {
  it('sells via standard targeting and buyout, including a save between the two commands', () => {
    const source = new World();
    const seller = createPlayer(source, 'Scribe', 20);
    const buyer = createPlayer(source, 'Mage', 325);
    const item = createItem(source, { ...pos, ...scroll, parent: seller.pack.serial });
    const market = commands(source);
    market.run(buyer.mob, 'auction', 'sell', '250');
    market.pick(item);
    expect(auctionHouse.listOpen(source)).toHaveLength(0);
    market.run(seller.mob, 'auction', 'sell', '250');
    market.pick(item);
    expect(source.items.has(item.serial)).toBe(false);
    expect(market.gold(seller.mob)).toBe(15);
    expect(seller.mob.client.send).toHaveBeenCalledWith(removeEntity(item.serial));
    expect(auctionHouse.lotById(source, 1).item).toMatchObject(scroll);

    const restored = new World();
    restoreWorld(restored, JSON.parse(JSON.stringify(snapshotWorld(source))));
    const scribe = restored.mobiles.get(seller.mob.serial);
    const mage = restored.mobiles.get(buyer.mob.serial);
    const { run, gold, inventory } = commands(restored);
    run(scribe, 'auction', 'buy', '1');
    expect(gold(scribe)).toBe(15);
    run(mage, 'auction', 'list', 'Moon', 'Tide');
    expect(mage.client.sendSystemMessage).toHaveBeenCalledWith(expect.stringContaining('buy 250gp'));
    run(mage, 'auction', 'buy', '1');
    run(mage, 'auction', 'buy', '1');
    run(mage, 'auction', 'reclaim', '1');
    expect(gold(scribe)).toBe(265);
    expect(gold(mage)).toBe(75);
    const items = [...inventory.packItems(mage)].filter(i => i.customSpellId);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ ...scroll, amount: 1, parent: buyer.pack.serial });
    expect(inventory.isInPack(items[0], mage)).toBe(true);
    expect(inventory.isInPack(items[0], scribe)).toBe(false);
    expect(mage.client.send).toHaveBeenCalledWith(containerContentUpdate(items[0], buyer.pack.serial));
  });

  it('transfers the original item through a player vendor and refuses stale listings', () => {
    const world = new World();
    const seller = createPlayer(world, 'Scribe', 10);
    const buyer = createPlayer(world, 'Mage', 275);
    const other = createPlayer(world, 'Observer', 2);
    const { run, gold } = commands(world);
    const item = createItem(world, { ...scroll, ...pos, parent: seller.pack.serial });
    const vendor = playerVendor.placeVendor(world, seller.mob, { deposit: 0 });
    const ids = [vendor.serial.toString(16), item.serial.toString(16)];
    run(seller.mob, 'pv', 'stock', ids[1], '250');
    expect(item.parent).toBe(vendor.serial);
    run(other.mob, 'pv-buy', ...ids);
    expect(gold(other.mob)).toBe(2);
    expect(item.parent).toBe(vendor.serial);
    run(buyer.mob, 'pv-buy', ...ids);
    expect(world.items.get(item.serial)).toBe(item);
    expect(item).toMatchObject({ ...scroll, amount: 1, parent: buyer.pack.serial });
    expect(gold(buyer.mob)).toBe(25);
    expect(vendor.playerVendor.bankBalance).toBe(250);
    run(seller.mob, 'pv', 'withdraw', '250');
    expect(gold(seller.mob)).toBe(260);
    vendor.playerVendor.items.set(item.serial, { serial: item.serial, price: 1 });
    run(other.mob, 'pv-buy', ...ids);
    expect(item.parent).toBe(buyer.pack.serial);
    expect(gold(other.mob)).toBe(2);
  });

  it('keeps individual scroll identities even with identical graphics and hue', () => {
    const world = new World();
    const { pack } = createPlayer(world, 'Collector', 1);
    const a = createItem(world, { ...pos, ...scroll, parent: pack.serial });
    const b = createItem(world, { ...pos, ...scroll, customSpellId: 61002 });
    expect(findMergeableStack(world, pack.serial, b)).toBeNull();
    delete a.stackable;
    delete b.stackable;
    expect(findMergeableStack(world, pack.serial, b)).toBeNull();
    expect(mergeStacks(world, a, b)).toBeNull();
    expect(world.items.get(b.serial)).toBe(b);
    expect(a.amount).toBe(1);
    const ordinary = createItem(world, { ...pos, artId: 0x1f2d, parent: pack.serial });
    const duplicate = createItem(world, { ...pos, artId: 0x1f2d });
    expect(findMergeableStack(world, pack.serial, duplicate)).toBe(ordinary);
    ordinary.stackable = false;
    expect(findMergeableStack(world, pack.serial, duplicate)).toBeNull();
  });

  it('refuses a bound codex directly and inside a listed bag without charging a fee', () => {
    const world = new World();
    const seller = createPlayer(world, 'Scribe', 10);
    const { run, pick, gold } = commands(world);
    const vendor = playerVendor.placeVendor(world, seller.mob, { deposit: 0 });
    const bag = createItem(world, { ...pos, itemId: 0x0e76, gumpId: 0x003c, parent: seller.pack.serial });
    const codex = createItem(world, { ...pos, itemId: 0x0ff0, accountBound: true, parent: bag.serial });
    for (const item of [codex, bag]) {
      run(seller.mob, 'pv', 'stock', item.serial.toString(16), '250');
      run(seller.mob, 'auction', 'sell', '250');
      pick(item);
    }
    expect(gold(seller.mob)).toBe(10);
    expect(vendor.playerVendor.items.size).toBe(0);
    expect(auctionHouse.listOpen(world)).toHaveLength(0);
    expect(bag.parent).toBe(seller.pack.serial);
    expect(codex.parent).toBe(bag.serial);
  });

  it('returns the original unsold scroll and only real proceeds when dismissing a new vendor', () => {
    const world = new World();
    const seller = createPlayer(world, 'Scribe', 15);
    const buyer = createPlayer(world, 'Mage', 275);
    const { run, gold } = commands(world);
    run(seller.mob, 'pv', 'place', 'Scrolls');
    const vendor = playerVendor.findVendorByOwner(seller.mob.serial);
    run(seller.mob, 'pv', 'withdraw', '1000');
    expect(gold(seller.mob)).toBe(15);
    expect(vendor.playerVendor.bankBalance).toBe(0);
    const stock = () => {
      const item = createItem(world, { ...scroll, ...pos, parent: seller.pack.serial });
      run(seller.mob, 'pv', 'stock', item.serial.toString(16), '250');
      return item;
    };
    const sold = stock();
    const unsold = stock();
    playerVendor.tickPlayerVendors(world);
    expect(vendor.playerVendor.abandonAt).toBeGreaterThan(0);
    run(buyer.mob, 'pv-buy', vendor.serial.toString(16), sold.serial.toString(16));
    expect(vendor.playerVendor.abandonAt).toBeNull();
    run(seller.mob, 'pv', 'reclaim');
    expect(gold(seller.mob)).toBe(265);
    expect(gold(buyer.mob)).toBe(25);
    expect(world.items.get(unsold.serial)).toMatchObject({ ...scroll, parent: seller.pack.serial });
    expect(world.items.get(sold.serial)).toMatchObject({ ...scroll, parent: buyer.pack.serial });
    expect(world.mobiles.has(vendor.serial)).toBe(false);
  });

  it('moves each original item once when an abandoned shop expires', () => {
    const world = new World();
    const seller = createPlayer(world, 'Scribe', 0);
    const item = createItem(world, { ...scroll, ...pos, parent: seller.pack.serial });
    const vendor = playerVendor.placeVendor(world, seller.mob);
    playerVendor.addStock(vendor, item, 250, '', world);
    vendor.playerVendor.abandonAt = Date.now() - 1;
    playerVendor.tickPlayerVendors(world);
    expect(world.items.get(item.serial)).toMatchObject({ ...scroll, ...pos, parent: null });
    expect([...world.items.values()].filter(i => i.itemId === scroll.artId)).toHaveLength(1);
  });
});
