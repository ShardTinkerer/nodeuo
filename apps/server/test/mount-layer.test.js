import { describe, expect, it, vi } from 'vitest';
import * as protocol from '@uo/protocol';
import { NodeUOFeature } from '@uo/nodeuo-protocol';
import { buildUseReq } from '../../client/src/net/outgoing.js';
import registerMount from '../../scripts/src/commands/economy/mount.js';
import registerPetOrders from '../../scripts/src/commands/economy/pet.js';
import registerSpawner from '../../scripts/src/npcs/ai/aggressive.js';
import registerAnimal from '../../scripts/src/npcs/ai/animal-ai.js';
import registerPet from '../../scripts/src/npcs/vendors/pet.js';
import { CommandRegistry } from '../src/net/commands.js';
import { stationForUse } from '../src/lab/field-guide.js';
import { buildHandlers } from '../src/net/handlers.js';
import { Stage } from '../src/net/net-state.js';
import { AIScheduler } from '../src/world/ai.js';
import { World } from '../src/world/world.js';
import * as itemOps from '../src/world/items.js';
import { nearbyMobiles } from '../src/world/visibility.js';

describe('mount command equipment model', () => {
  it('switches GM horses from wild AI to pet orders and handles both classic double-clicks', () => {
    const world = new World();
    const commands = new CommandRegistry();
    const ai = new AIScheduler(world, {});
    ai.stepMobile = vi.fn(() => false);
    const rider = world.createMobile({ body: 400, x: 100, y: 100, z: 0, map: 1 });
    const packets = [];
    const state = rider.client = {
      mobile: rider, stage: Stage.InWorld, account: { accessLevel: 'Admin' },
      ctx: { world, commands, config: {} },
      send: (packet) => packets.push(packet[0]), sendSystemMessage() {},
    };
    const api = {
      world, commands, ai, ctx: state.ctx, protocol, items: itemOps, spawner: {}, combat: {},
      monsters: new Map([['horse', { name: 'a horse', body: 200, hp: 50, aggroRange: 0, tameable: true }]]),
    };
    registerAnimal(api);
    registerPet(api);
    registerSpawner(api);
    registerPetOrders(api);
    registerMount(api);
    const run = (line) => commands.dispatch(line, { sender: rider, state, world });
    run('mounts horse');
    const horse = [...world.mobiles.values()].find(m => m.kind === 'horse');
    expect(horse).toMatchObject({
      controlMaster: rider.serial, aiBehavior: 'pet', petCommand: 'follow',
      _listensToSpeech: true, _speechKeywords: ['all'],
    });
    expect(world._pets.has(horse.serial)).toBe(true);
    expect(ai.bindings.get(horse.serial).behavior).toBe('pet');

    // No GM privileges or negotiated extensions are required to ride.
    state.account.accessLevel = 'Player';
    const pulse = () => {
      ai.bindings.get(horse.serial).nextEligibleAt = 0;
      ai._tickAll();
    };
    for (let i = 0; i < 12; i++) pulse();
    expect(ai.stepMobile).not.toHaveBeenCalled();
    expect(horse).toMatchObject({ x: 101, y: 100 });
    const use = buildHandlers()[0x06];
    packets.length = 0;
    use(state, buildUseReq(horse.serial));
    expect(rider.mountedFrom).toBe(horse.serial);
    expect(horse.mounted).toBe(true);
    expect(packets).toContain(0x2e);
    pulse();
    expect(ai.diagnostics.get(horse.serial).status).toBe('mounted');
    packets.length = 0;
    use(state, buildUseReq(rider.serial));
    expect(rider.mountedFrom).toBeUndefined();
    expect(horse.mounted).toBeUndefined();
    expect(packets).toContain(0x78);
    run('pet stay');
    rider.x += 9;
    world.sectors.moveMobile(rider);
    pulse();
    expect(ai.stepMobile).not.toHaveBeenCalled();
    run('pet follow');
    pulse();
    expect(ai.stepMobile).toHaveBeenCalledWith(horse, 2);
  });

  it('reserves riding for an owned adjacent mount without stealing pet dialogs or GM Land stations', () => {
    const world = new World();
    const commands = new CommandRegistry();
    registerMount({ world, commands, protocol, items: itemOps });
    const here = { x: 100, y: 100, map: 1, z: 0 };
    const rider = world.createMobile({ ...here, body: 400 });
    const create = (kind, body, x = 101, controlMaster = rider.serial) => Object.assign(
      world.createMobile({ ...here, x, name: kind, body }), { kind, controlMaster },
    );
    const dog = create('dog', 217);
    const first = create('horse', 200);
    const chosen = create('horse', 200);
    const labHorse = create('horse', 200, 101, 0);
    const distant = create('horse', 200, 103);
    const guide = create('moonwell-guide', 400, 101, 0);
    const useStation = vi.fn((state, serial) => !!stationForUse(world, state.mobile, serial, []));
    const state = rider.client = {
      mobile: rider, stage: Stage.InWorld, account: { accessLevel: 'Player' },
      ctx: { world, commandRegistry: commands, laboratory: { useStation } },
      send: vi.fn(), sendSystemMessage: vi.fn(),
      nodeUOJsonTransport: true,
      nodeUOFeatures: new Map([[NodeUOFeature.NpcDialog, 1]]),
      supportsNodeUO: (feature) => feature === NodeUOFeature.NpcDialog,
      sendNodeUOMessage: vi.fn(() => true),
    };
    const handler = buildHandlers()[0x06];
    const use = (m) => handler(state, buildUseReq(m.serial));
    use(guide);
    expect(useStation).toHaveReturnedWith(true);
    expect(state.sendNodeUOMessage).not.toHaveBeenCalled();
    for (const other of [dog, labHorse, distant]) {
      use(other);
      expect(state.sendNodeUOMessage.mock.lastCall[0].payload.data.npcSerial).toBe(other.serial);
      expect(rider.mountedFrom).toBeUndefined();
    }
    state.sendNodeUOMessage.mockClear();
    use(chosen);
    expect(state.sendNodeUOMessage).not.toHaveBeenCalled();
    expect(rider.mountedFrom).toBe(chosen.serial);
    expect(rider._requestedMountSerial).toBeUndefined();
    use(dog);
    expect(state.sendNodeUOMessage.mock.lastCall[0].payload.data.npcSerial).toBe(dog.serial);
    expect(rider.mountedFrom).toBe(chosen.serial);
    state.supportsNodeUO = () => false;
    use(dog);
    use(first);
    expect(rider.mountedFrom).toBe(chosen.serial);
    use(rider);
    expect(rider.mountedFrom).toBeUndefined();
    commands.dispatch('mount', { sender: rider, state, world });
    expect([first.serial, chosen.serial]).toContain(rider.mountedFrom);
  });

  it('migrates legacy saved mount bodies without touching unrelated mobiles', () => {
    const world = new World();
    const dragon = world.createMobile({ body: 0x0033, x: 10, y: 10, z: 0, map: 1 });
    dragon.kind = 'swamp-dragon';
    const unrelated = world.createMobile({ body: 0x0033, x: 12, y: 10, z: 0, map: 1 });
    unrelated.kind = 'unrelated-monster';
    const commands = new Map();
    const api = {
      world,
      commands: {
        register: (def) => commands.set(def.name, def),
        unregister: (name) => commands.delete(name),
      },
      protocol,
    };

    registerMount(api);

    expect(dragon.body).toBe(0x031A);
    expect(unrelated.body).toBe(0x0033);
  });

  it('keeps the rider body/clothes and equips a real Layer.Mount item', () => {
    const world = new World();
    const packets = [];
    const rider = world.createMobile({
      name: 'Rider', body: 0x0190, x: 100, y: 100, z: 0, map: 1,
    });
    rider.client = { send: (pkt) => packets.push(pkt), sendSystemMessage() {} };
    const horse = world.createMobile({
      name: 'a horse', body: 0x00C8, x: 101, y: 100, z: 0, map: 1,
    });
    horse.kind = 'horse';
    horse.controlMaster = rider.serial;
    const commands = new Map();
    const api = {
      world,
      commands: {
        register: (def) => commands.set(def.name, def),
        unregister: (name) => commands.delete(name),
      },
      protocol,
      monsters: { get: (kind) => kind === 'horse' ? { tameable: true, name: 'a horse' } : null },
      items: itemOps,
    };
    registerMount(api);
    const ctx = { sender: rider, state: rider.client };

    commands.get('mount').run(ctx);

    expect(rider.body).toBe(0x0190);
    expect(rider.mountedFrom).toBe(horse.serial);
    const mountItem = [...world.items.values()].find((it) => it.parent === rider.serial && it.layer === 25);
    expect(mountItem).toMatchObject({ itemId: 0x3E9F, movable: false, weight: 0 });
    expect(packets.some((pkt) => pkt[0] === 0x2E)).toBe(true);
    expect([...nearbyMobiles(world, rider, rider)]).not.toContain(horse);

    commands.get('mount').run(ctx);
    expect(rider.body).toBe(0x0190);
    expect(rider.mountedFrom).toBeUndefined();
    expect(world.items.has(mountItem.serial)).toBe(false);
    expect(horse.mounted).toBeUndefined();
  });
});
