import { afterEach, describe, expect, it } from 'vitest';
import { World } from '../src/world/world.js';
import { createItem } from '../src/world/items.js';
import {
  setReagentTable,
  tryConsumeReagents,
} from '../src/systems/spells/reagents.js';

afterEach(() => setReagentTable({}));

describe('spell reagent consumption', () => {
  it('ignores the bank and held items, then consumes exactly the verified pack stacks', () => {
    const world = new World();
    const caster = world.createMobile({ name: 'mage' });
    const notices = [];
    caster.client = { send: packet => notices.push(packet[0]) };
    const bank = createItem(world, { itemId: 0x09AB, layer: 29, parent: caster.serial, gumpId: 0x3C });
    const banked = createItem(world, { itemId: 0x0F7A, parent: bank.serial, amount: 10 });
    const held = createItem(world, { itemId: 0x0F7A, parent: caster.serial, amount: 4, layer: 0 });
    const pack = createItem(world, { itemId: 0x0E75, parent: caster.serial, layer: 21, gumpId: 0x3C });
    const pouch = createItem(world, { itemId: 0x0E79, parent: pack.serial, gumpId: 0x40 });
    const single = createItem(world, { itemId: 0x0F7A, parent: pack.serial, amount: 1 });
    setReagentTable({ 1: [0x0F7A, 0x0F7A] });
    expect(tryConsumeReagents(world, caster, 1)).toBe(false);
    expect(world.items.has(single.serial)).toBe(true);
    expect(notices).toEqual([]);
    const stack = createItem(world, { itemId: 0x0F7A, parent: pouch.serial, amount: 3 });
    expect(tryConsumeReagents(world, caster, 1)).toBe(true);
    expect(world.items.has(single.serial)).toBe(false);
    expect(stack.amount).toBe(2);
    expect(banked.amount).toBe(10);
    expect(held.amount).toBe(4);
    expect(notices).toEqual([0x1D, 0x25]);
  });

  it('finds and consumes reagents inside the equipped backpack', () => {
    const world = new World();
    const caster = world.createMobile({ name: 'mage' });
    const backpack = createItem(world, {
      itemId: 0x0E75,
      parent: caster.serial,
      layer: 21,
      gumpId: 0x003C,
    });
    const reagent = createItem(world, {
      itemId: 0x0F7A,
      parent: backpack.serial,
      amount: 3,
    });
    setReagentTable({ 1: [0x0F7A] });

    expect(tryConsumeReagents(world, caster, 1)).toBe(true);
    expect(world.items.get(reagent.serial)?.amount).toBe(2);
  });

  it('checks duplicate costs atomically before consuming anything', () => {
    const world = new World();
    const caster = world.createMobile({ name: 'mystic' });
    const backpack = createItem(world, {
      itemId: 0x0E75,
      parent: caster.serial,
      layer: 21,
      gumpId: 0x003C,
    });
    const bone = createItem(world, {
      itemId: 0x0F7E,
      parent: backpack.serial,
      amount: 1,
    });
    setReagentTable({ 106: [0x0F7E, 0x0F7E] });

    expect(tryConsumeReagents(world, caster, 106)).toBe(false);
    expect(world.items.get(bone.serial)?.amount).toBe(1);
  });
});
