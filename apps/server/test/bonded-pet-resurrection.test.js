import { describe, it, expect, vi } from 'vitest';
import * as protocol from '@uo/protocol';
import * as corpse from '../src/corpse.js';
import * as items from '../src/world/items.js';
import { World } from '../src/world/world.js';
import { restoreWorld, snapshotWorld } from '../src/world/persistence.js';
import { CommandRegistry } from '../src/net/commands.js';
import registerVet from '../../scripts/src/skills/vet.js';
import registerBandage from '../../scripts/src/skills/bandage.js';

function login(world, owner, pet) {
  const state = owner.client = { mobile: owner, account: { accessLevel: 'Player' }, send: vi.fn(), sendSystemMessage: vi.fn() };
  const commands = new CommandRegistry();
  const requests = [];
  const api = { world, commands, protocol, items, corpse, templates: {}, skillGain: { tryGain: vi.fn() },
    targeting: { request: (_state, resolve) => requests.push(resolve) } };
  registerVet(api);
  registerBandage(api);
  const run = (line = 'petres') => expect(commands.dispatch(line, { state, sender: owner, world })).toBe(true);
  const select = (mobile = pet) => requests.shift()({ serial: mobile.serial });
  return { state, run, select, requests };
}

function setup() {
  const world = new World();
  const owner = world.createMobile({ name: 'Owner', x: 100, y: 100, skills: { 40: 80, 3: 800, 18: 120, 2: 120 } });
  Object.assign(owner, { isPlayer: true, followers: 2 });
  const pet = world.createMobile({ name: 'Ash', x: 102, y: 100, body: 0xd0, hue: 0x481, hp: 100, hpMax: 100 });
  Object.assign(pet, { controlMaster: owner.serial, controlled: true, bonded: true, _followerCost: 2, petLevel: 3 });
  world._pets.add(pet.serial);
  const pack = items.createItem(world, { itemId: 0xe75, layer: 21, parent: owner.serial, container: true });
  const bandage = items.createItem(world, { itemId: 0xe21, parent: pack.serial, amount: 2 });
  return { world, owner, pet, bandage, ...login(world, owner, pet) };
}

describe('bonded companion spirits', () => {
  it('keeps the original pet through death, save, recovery and one paid resurrection', () => {
    const { world, owner, pet, bandage } = setup();
    expect(corpse.killMobile(world, pet, owner)).toBeNull();
    expect(corpse.killMobile(world, pet, owner)).toBeNull();
    expect(pet).toMatchObject({ ghost: true, hp: 0, body: 0xd0, hue: 0x4001 });
    expect(world.items.size).toBe(2);
    const restored = new World();
    restoreWorld(restored, JSON.parse(JSON.stringify(snapshotWorld(world))));
    const keeper = restored.mobiles.get(owner.serial);
    const spirit = restored.mobiles.get(pet.serial);
    expect(restored._pets.has(pet.serial)).toBe(true);
    expect(spirit).toMatchObject({ ghost: true, body: 0xd0, hue: 0x4001, petLevel: 3 });
    const { run, select, state } = login(restored, keeper, spirit);
    keeper._pendingResurrect = { casterSerial: 30, expiresAt: Date.now() + 30000 };
    run(); select();
    expect(keeper._pendingResurrect.casterSerial).toBe(30);
    expect(spirit).toMatchObject({ ghost: false, hp: 10, body: 0xd0, hue: 0x481, controlMaster: keeper.serial });
    expect(keeper.followers).toBe(2);
    expect(restored.items.get(bandage.serial).amount).toBe(1);
    expect(state.sendSystemMessage).toHaveBeenCalledWith('Ash returns to life.');
    expect(state.send.mock.calls.some(([packet]) => packet[0] === 0xa1)).toBe(true);
    run();
    expect(state.sendSystemMessage).toHaveBeenLastCalledWith('You must wait before bandaging again.');
  });

  it.each(['other owner', 'layer', 'map', 'floor', 'distance', 'wall', 'summon', 'mounted', 'alive',
    'no bond', 'dead owner', 'low skill', 'lost bandages', 'disconnect'])('revalidates %s at target time without spending', reason => {
    const { owner, pet, world, run, select, bandage, state } = setup();
    corpse.killMobile(world, pet);
    run();
    if (reason === 'other owner') pet.controlMaster++;
    if (reason === 'layer') pet.nodeUOWorldLayer = 'hidden';
    if (reason === 'map') pet.map++;
    if (reason === 'floor') pet.z = owner.z + 20;
    if (reason === 'distance') pet.x++;
    if (reason === 'wall') world._ai = { canSee: () => false };
    if (reason === 'summon') pet.summoned = true;
    if (reason === 'mounted') pet.mounted = true;
    if (reason === 'alive') pet.ghost = false;
    if (reason === 'no bond') pet.bonded = false;
    if (reason === 'dead owner') owner.ghost = true;
    if (reason === 'low skill') owner.skills[40] = 75;
    if (reason === 'lost bandages') items.setItemParent(world, bandage, null);
    if (reason === 'disconnect') state._closed = true;
    select();
    expect(bandage.amount).toBe(2);
    expect(pet.hp).toBe(0);
  });

  it('does not turn a pet into a human or let veterinary healing skip resurrection checks', () => {
    const { owner, pet, world, run, select, bandage } = setup();
    corpse.killMobile(world, pet);
    corpse.resurrectMobile(world, pet, owner);
    run('vet'); select();
    run('bandage'); select();
    expect(pet).toMatchObject({ ghost: true, hp: 0, body: 0xd0 });
    expect(bandage.amount).toBe(2);
    bandage.amount = 1;
    run(); select();
    expect(world.items.has(bandage.serial)).toBe(false);
    expect(pet.hp).toBe(10);
  });

  it('lets an untrained owner opt in at a nearby healer, debiting only complete, in-range payments', () => {
    const { owner, pet, world, run, select, requests, bandage, state } = setup();
    owner.skills = {};
    corpse.killMobile(world, pet);
    const healer = world.createMobile({ kind: 'healer', x: 100, y: 101, hp: 100 });
    const pile = items.createItem(world, { itemId: 0xeed, parent: bandage.parent, amount: 80 });
    run('petres healer');
    expect(requests).toHaveLength(0);
    expect(state.sendSystemMessage).toHaveBeenLastCalledWith('You need 100 gold in your backpack.');
    const bag = items.createItem(world, { itemId: 0xe76, parent: bandage.parent, gumpId: 0x3c });
    const change = items.createItem(world, { itemId: 0xeed, parent: bag.serial, amount: 30 });
    run();
    expect(requests).toHaveLength(0);
    run('petres healer');
    healer.nodeUOWorldLayer = 'hidden';
    select();
    expect(pile.amount).toBe(80);
    delete healer.nodeUOWorldLayer;
    run('petres healer');
    change.amount = 10;
    select();
    expect(pile.amount).toBe(80);
    expect(pet.ghost).toBe(true);
    change.amount = 30;
    run('petres healer');
    select();
    expect(world.items.has(pile.serial)).toBe(false);
    expect(change.amount).toBe(10);
    expect(bandage.amount).toBe(2);
    expect(pet).toMatchObject({ ghost: false, hp: 10 });
  });
});
