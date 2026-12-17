import { afterEach, describe, it, expect, vi } from 'vitest';
import { World } from '../src/world/world.js';
import { AIScheduler } from '../src/world/ai.js';
import { buildScriptCombatApi } from '../src/net/handlers.js';
import { snapshotWorld, restoreWorld } from '../src/world/persistence.js';
import { stable } from '../src/systems/pets/pet-stable.js';
import { tickPetHunger } from '../src/systems/pets/pet-hunger.js';
import * as petTraining from '../src/systems/pets/pet-training.js';
import register from '../../scripts/src/npcs/vendors/pet.js';
import { landProvider } from '../src/world/land-provider.js';

afterEach(() => vi.restoreAllMocks());

function setup(command = 'attack') {
  vi.spyOn(landProvider, 'staticsAt').mockReturnValue([]);
  vi.spyOn(landProvider, 'landAt').mockReturnValue({ tileId: 3, z: 0 });
  const world = new World();
  const ai = new AIScheduler(world, {});
  world._ai = ai;
  ai.registerBehavior({ name: 'wander', tick() {} });
  const api = {
    ai,
    world,
    systems: { petTraining },
    combat: buildScriptCombatApi(world),
    monsters: { get: () => ({ dmgMin: 9, dmgMax: 9 }) },
    poison: { applyPoison: vi.fn() },
  };
  api.combat.rollHit = () => true;
  register(api);
  const point = { x: 100, y: 100, z: 0, map: 1 };
  const master = world.createMobile({ ...point, name: 'Keeper' });
  master.isPlayer = true;
  master.client = { send: vi.fn(), sendSystemMessage: vi.fn(), mobile: master };
  master.followers = 2;
  const pet = world.createMobile({
    ...point,
    name: 'Spirit',
    kind: 'lava-lizard',
    hp: 100,
    hpMax: 100,
    str: 2140,
  });
  Object.assign(pet, {
    controlMaster: master.serial,
    controlled: true,
    team: master.serial,
    _followerCost: 2,
    petCommand: command,
    aiBehavior: 'pet',
  });
  world._pets.add(pet.serial);
  const enemy = world.createMobile({ ...point, x: 101, notoriety: 5 });
  const ctx = { now: Date.now(), world, broadcastMove: vi.fn() };
  ai.attach(pet, 'pet', { targetSerial: enemy.serial });
  const state = ai.bindings.get(pet.serial).state;
  const tick = () => ai.behaviors.get('pet').tick(ctx, pet, state);
  return { api, ctx, ai, world, master, pet, enemy, tick, state };
}

describe('companion orders through the shard combat API', () => {
  it('lets a bonded spirit follow its owner to a healer without attacking or accepting release orders', () => {
    const { master, pet, enemy, tick, state } = setup('attack');
    Object.assign(pet, { bonded: true, ghost: true, hp: 0,
      _heardSpeech: [{ speaker: master, text: 'all release' }] });
    master.x = 96;
    tick();
    expect(pet.x).toBe(99);
    expect(pet.controlMaster).toBe(master.serial);
    expect(state.targetSerial).toBe(0);
    expect(enemy.hp).toBe(50);
  });
  it('respects protection, real creature damage, hit attribution, poison and kill ownership', () => {
    const { api, ctx, world, pet, enemy, tick, state } = setup();
    vi.spyOn(Math, 'random').mockReturnValue(0);
    pet._petPoisonAttack = true;
    enemy.invulnerable = true;
    tick();
    expect(enemy.hp).toBe(50);
    expect(api.poison.applyPoison).not.toHaveBeenCalled();
    enemy.invulnerable = false;
    ctx.now += 3000;
    tick();
    expect(enemy.hp).toBe(41);
    expect(enemy._lastDamageBy).toBe(pet.serial);
    expect(api.poison.applyPoison).toHaveBeenCalledExactlyOnceWith(enemy, 1, pet);
    world._corpse = { killMobile: vi.fn() };
    ctx.now += 3000;
    enemy.hp = 1;
    tick();
    expect(world._corpse.killMobile).toHaveBeenCalledExactlyOnceWith(world, enemy, pet);
    expect(state.targetSerial).toBe(0);
    expect(api.poison.applyPoison).toHaveBeenCalledTimes(1);
  });

  it.each(['follow', 'guard'])('defends its owner after an actual hit in %s mode', (command) => {
    const { api, master, enemy, world, tick, state, ctx } = setup(command);
    state.targetSerial = 0;
    tick();
    expect(enemy.hp).toBe(50);
    api.combat.damage(world, master, 2, enemy);
    tick();
    expect(enemy.hp).toBe(41);
    if (command === 'follow') {
      ctx.now = master._lastDamageAt + 8000;
      tick();
      expect(state.targetSerial).toBe(0);
      expect(enemy.hp).toBe(41);
    }
  });

  it.each(['stay', 'owner', 'other pet', 'hidden', 'roof', 'layer', 'facet', 'wall'])(
    'rejects invalid attacks (%s)',
    (condition) => {
      const { api, master, pet, enemy, tick, state } = setup();
      if (condition === 'stay') pet.petCommand = 'stay';
      if (condition === 'owner') state.targetSerial = master.serial;
      if (condition === 'other pet') enemy.controlMaster = master.serial;
      if (condition === 'hidden') enemy.hidden = true;
      if (condition === 'roof') enemy.z = 20;
      if (condition === 'layer') enemy.nodeUOWorldLayer = 'private';
      if (condition === 'facet') master.map = 0;
      if (condition === 'wall') vi.spyOn(api.ai, 'canSee').mockReturnValue(false);
      tick();
      expect(enemy.hp).toBe(50);
      expect(master.hp).toBe(50);
    },
  );

  it('keeps acquired hit points and all crossed evolution milestones through boarding and restart', () => {
    const { master, world, pet } = setup();
    petTraining.awardPetXp(pet, 1000);
    expect(petTraining.trainPet(pet, 'extra-hp').ok).toBe(true);
    petTraining.awardPetXp(pet, 2000);
    const expected = { kind: 'dragon', definitionId: 'dragon', hpMax: 330, hp: 330 };
    expect(pet).toMatchObject({ ...expected, body: 12, bodyId: 12 });
    const restored = new World();
    restoreWorld(restored, JSON.parse(JSON.stringify(snapshotWorld(world))));
    const after = restored.mobiles.get(pet.serial);
    expect(after).toMatchObject({ ...expected, body: 12, bodyId: 12 });
    const owner = restored.mobiles.get(master.serial);
    expect(stable.deposit(null, owner, after).ok).toBe(true);
    expect(stable.withdraw(null, owner, 0).snapshot).toMatchObject({ ...expected, body: 12 });
  });

  it.each(['starvation', 'speech'])(
    'releases slots once, clears bonuses and leaves pet AI on %s',
    (reason) => {
      const { world, ai, master, pet, tick } = setup();
      petTraining.awardPetXp(pet, 1000);
      petTraining.trainPet(pet, 'extra-damage');
      if (reason === 'starvation') {
        Object.assign(pet, { hunger: 0, loyalty: 0.01 });
        tickPetHunger(world, 60);
      } else {
        pet._heardSpeech = [{ speaker: master, text: 'all release' }];
        tick();
      }
      expect(master.followers).toBe(0);
      expect(world._pets.has(pet.serial)).toBe(false);
      expect(pet._petBonusDamage).toBeUndefined();
      expect(pet.hpMax).toBe(100);
      expect(ai.bindings.get(pet.serial).behavior).toBe('wander');
      master.followers = 1;
      world.removeMobile(pet.serial);
      expect(master.followers).toBe(1);
    },
  );
});
