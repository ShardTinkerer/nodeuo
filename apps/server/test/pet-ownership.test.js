import { describe, expect, it, vi } from 'vitest';
import { World } from '../src/world/world.js';
import registerPet from '../../scripts/src/commands/economy/pet.js';
import { releasePet } from '../../scripts/src/_mobiles.js';

function fixture() {
  const world = new World();
  const position = { x: 100, y: 120, map: 1 };
  const owner = world.createMobile({ name: 'Owner', ...position });
  const recipient = world.createMobile({ name: 'Sea Star', ...position });
  const pet = world.createMobile({ name: 'Pet', ...position });
  owner.client = { sendSystemMessage: vi.fn() };
  recipient.client = { sendSystemMessage: vi.fn() };
  owner.followers = 2;
  recipient.followers = 0;
  Object.assign(pet, { controlMaster: owner.serial, controlled: true, team: owner.serial, _followerCost: 2 });
  world._pets.add(pet.serial);
  let command;
  const api = {
    world, commands: { register(def) { command = def; } }, protocol: {}, ai: { attach: vi.fn() },
  };
  registerPet(api);
  const run = (sender, ...args) => command.run({ sender, args, state: sender.client, world });
  return { api, world, owner, recipient, pet, run };
}

describe('pet ownership', () => {
  it('lets a first-time owner accept, updates the team, then returns exactly the occupied slots on release', () => {
    const { api, world, owner, recipient, pet, run } = fixture();
    run(owner, 'transfer', 'Sea', 'Star');
    run(recipient, 'accept');
    expect(pet).toMatchObject({ controlMaster: recipient.serial, team: recipient.serial, petCommand: 'follow' });
    expect([owner.followers, recipient.followers]).toEqual([0, 2]);
    expect(releasePet(api, pet, owner)).toBe(false);
    run(recipient, 'release');
    expect(pet).toMatchObject({ controlMaster: 0, controlled: false, _followerCost: 0, aiBehavior: 'wander' });
    expect(world._pets.has(pet.serial)).toBe(false);
    expect(recipient.followers).toBe(0);
    recipient.followers = 1;
    world.removeMobile(pet.serial);
    expect(recipient.followers).toBe(1);
  });

  it.each(['abandon', 'cross-facet', 'no-room', 'owner-change'])('rejects a stale offer after %s', (action) => {
    const { owner, recipient, pet, run } = fixture();
    run(owner, 'transfer', 'Sea', 'Star');
    expect(recipient._petTransferOffer).toBeTruthy();
    if (action === 'abandon') run(owner, 'abandon');
    if (action === 'cross-facet') recipient.map = 0;
    if (action === 'no-room') recipient.followersMax = 1;
    if (action === 'owner-change') pet.controlMaster = 9999;
    const previous = [owner.followers, recipient.followers, pet.controlMaster];
    run(recipient, 'accept');
    expect([owner.followers, recipient.followers, pet.controlMaster]).toEqual(previous);
    expect(recipient._petTransferOffer).toBeNull();
  });
});
