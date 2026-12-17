import { describe, it, expect, vi } from 'vitest';
import * as protocol from '@uo/protocol';
import { World } from '../src/world/world.js';
import * as items from '../src/world/items.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import { buildHandlers } from '../src/net/handlers.js';
import { snapshotWorld, restoreWorld } from '../src/world/persistence.js';
import * as bods from '../src/systems/economy/bods.js';
import { craft, registerRecipe } from '../src/systems/crafting/index.js';
import { buildItemStore } from '../../scripts/src/commands/crafting/craft.js';
import commands from '../../scripts/src/commands/economy/bod.js';
import claim from '../../scripts/src/commands/economy/bod-claim.js';
import rewarder from '../../scripts/src/npcs/vendors/bod-rewarder.js';
import blacksmithing from '../../scripts/src/crafting/blacksmithing.js';
import tailoring from '../../scripts/src/crafting/tailoring.js';
import fletching from '../../scripts/src/crafting/fletching.js';
import inscription from '../../scripts/src/crafting/inscription.js';

function setup(source) {
  const world = new World();
  const pos = { x: 100, y: 100, z: 0, map: 1 };
  if (source) restoreWorld(world, JSON.parse(JSON.stringify(snapshotWorld(source))));
  const player = source
    ? [...world.mobiles.values()].find((m) => m.name === 'Artisan')
    : world.createMobile({ ...pos, name: 'Artisan' });
  player.isPlayer = true;
  const vendor = world.createMobile({ ...pos, name: 'Smith' });
  vendor.vendorKind = 'blacksmith';
  const game = createScriptGameApi({ world, protocol });
  const state = {
    mobile: player,
    stage: 'inWorld',
    ctx: { world, config: {} },
    send: vi.fn(),
    sendSystemMessage: vi.fn(),
    openContainers: new Set(),
  };
  player.client = state;
  const emit = vi.fn();
  world.events = { emit };
  const pack = source
    ? game.inventory.findBackpack(player)
    : items.createItem(world, { ...pos, parent: player.serial, itemId: 0xe75, layer: 21, gumpId: 0x3c });
  const registry = new Map();
  const targeting = { request: vi.fn() };
  const api = {
    world,
    game,
    protocol,
    items,
    targeting,
    systems: { bods },
    commands: { register: (c) => registry.set(c.name, c) },
  };
  for (const fn of [commands, claim, rewarder]) fn(api);
  function run(name, ...args) {
    registry.get(name).run({ sender: player, state, args }, args);
  }
  function contents() {
    return [...game.inventory.packItems(player)];
  }
  function events() {
    return emit.mock.calls.filter(([name]) => name === 'bod:turnedIn').map(([, entry]) => entry);
  }
  function give(bod, parent = pack) {
    const it = items.createItem(world, { parent: parent.serial, itemId: 0x14ef, script: 'bulk-order-deed' });
    it.bod = bod;
    return it;
  }
  return { world, api, player, pack, state, run, contents, events, vendor, give, targeting };
}

describe('bulk order handoff', () => {
  it('generates only craftable targets and quality requirements for all four professions', () => {
    const all = [];
    for (const fn of [blacksmithing, tailoring, fletching, inscription])
      fn({ systems: { crafting: { registerRecipe: (r) => all.push(r) } } });
    for (const key of Object.keys(bods._LARGE_BOD_RECIPES)) {
      const large = bods.makeLargeBOD(key);
      for (const slot of large.slots) {
        const small = bods.makeRandomBOD(large.skill, large);
        const recipe = all.find((r) => r.outputItemId === slot.itemId && r.skillId === large.skill);
        expect(recipe, slot.label).toBeDefined();
        expect(small.itemId).toBe(slot.itemId);
        if (small.exceptional) expect(recipe.exceptionalChance).toBeGreaterThan(0);
        if (small.material !== 'iron') expect(large.skill).toBe(8);
        slot.done = true;
      }
    }
  });

  it('requests a deed, crafts in a nested bag, restores progress, drops on a smith and pays once', () => {
    const first = setup();
    first.run('bod', 'request');
    const deed = first.contents().find((item) => item.bod);
    expect(deed).toBeDefined();
    const bag = items.createItem(first.world, { parent: first.pack.serial, itemId: 0xe76, gumpId: 0x3c });
    items.setItemParent(first.world, deed, bag.serial);
    Object.assign(deed.bod, { quantity: 2, material: 'dull copper', exceptional: false });
    registerRecipe({
      id: 99045,
      name: 'Order',
      category: 'Tests',
      skillId: 8,
      minSkill: 0,
      maxSkill: 100,
      outputItemId: deed.bod.itemId,
      outputCount: 1,
      inputs: [{ itemId: 0x1bf2, count: 1 }],
      toolKind: 'smith',
      exceptionalChance: 0,
    });
    function make(f) {
      f.player.skills = { 8: 100 };
      items.createItem(f.world, { parent: f.pack.serial, itemId: 0x1bf2, hue: 0x973, amount: 1 });
      expect(
        craft({
          recipeId: 99045,
          crafter: f.player,
          world: f.world,
          itemStore: buildItemStore(f.api),
          material: { name: 'dull-copper' },
          emitSfx: false,
        }).ok,
      ).toBe(true);
    }
    make(first);
    const f = setup(first.world);
    const live = f.world.items.get(deed.serial);
    expect(live.bod.progress).toBe(1);
    make(f);
    expect(live.bod.progress).toBe(2);
    f.state.openContainers.add(bag.serial);
    const pickup = new protocol.PacketWriter(7);
    pickup.writeU8(7);
    pickup.writeU32(live.serial);
    pickup.writeU16(1);
    const handlers = buildHandlers();
    handlers[7](f.state, pickup.bytes());
    expect(f.state.heldItem).toBe(live);
    const packet = new protocol.PacketWriter(14);
    packet.writeU8(8);
    packet.writeU32(live.serial);
    packet.writeU16(50);
    packet.writeU16(50);
    packet.writeI8(0);
    packet.writeU8(0);
    packet.writeU32(f.vendor.serial);
    handlers[8](f.state, packet.bytes());
    expect(f.events()).toHaveLength(1);
    expect(f.events()[0]).toEqual({
      player: f.player,
      vendor: f.vendor,
      deed: live,
      bod: live.bod,
      gold: 100,
    });
    expect(f.contents().find((i) => i.itemId === 0xeed)?.amount).toBe(100);
    expect(bods.tryTurnInBod(f.world, f.vendor, f.player, live).ok).toBe(false);
    expect(f.events()).toHaveLength(1);
  });

  it('uses the quoted deed key, rejects unrelated keys and preserves a failed reward', () => {
    const f = setup();
    f.run('bod', 'claim', 'eed');
    expect(f.contents()).toHaveLength(0);
    const deed = f.give({ skill: 8, material: 'iron', quantity: 10, progress: 10 });
    const key = deed.serial.toString(16);
    f.run('bod', 'rewards');
    expect(f.state.sendSystemMessage).toHaveBeenCalledWith(`REWARD ${key} ×50 :: iron ingots`);
    expect(bods.claimBodReward(f.world, f.player, deed, { createItem: () => null })).toBeNull();
    expect(f.events()).toHaveLength(0);
    f.run('bod', 'claim', key);
    f.run('bod', 'claim', key);
    expect(f.contents()).toHaveLength(1);
    expect(f.contents()[0]).toMatchObject({ amount: 50, itemId: 0x1bf2, parent: f.pack.serial });
    expect(f.events()).toHaveLength(1);
  });

  it('validates bound small deeds, entire large order and trader command', () => {
    const f = setup();
    const large = f.give(bods.makeLargeBOD('ringmail-set'));
    const children = large.bod.slots.map((slot) => {
      const child = f.give({ ...bods.makeRandomBOD(8, large.bod), itemId: slot.itemId, progress: 20 });
      f.run('bod', 'combine', child.serial.toString(16), large.serial.toString(16));
      return child;
    });
    expect(bods.isLargeBodComplete(large.bod)).toBe(true);
    expect(bods.claimBodReward(f.world, f.player, children[0])).toBeNull();
    items.setItemParent(f.world, children[0], null);
    expect(bods.claimBodReward(f.world, f.player, large)).toBeNull();
    items.setItemParent(f.world, children[0], f.pack.serial);
    f.vendor.kind = 'bod-rewarder';
    f.run('turninbod');
    f.run('turninbod');
    expect(f.contents().filter((i) => i.bod)).toHaveLength(0);
    expect(f.events()).toHaveLength(1);
    expect(f.events()[0].vendor).toBe(f.vendor);
    const next = f.give({ skill: 8, quantity: 10, progress: 10 });
    f.run('bod-claim');
    const pick = f.targeting.request.mock.lastCall[1];
    pick({ serial: next.serial });
    pick({ serial: next.serial });
    expect(f.events()).toHaveLength(2);
  });
});
