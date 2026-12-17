import { afterEach, describe, it, expect, vi } from 'vitest';
import { World } from '../src/world/world.js';
import { landProvider } from '../src/world/land-provider.js';
import { AIScheduler } from '../src/world/ai.js';
import { snapshotWorld, restoreWorld } from '../src/world/persistence.js';
import { RegionRegistry } from '../src/regions.js';
import * as mlQuests from '../src/systems/quests/mlquests.js';
import regions from '../../scripts/src/regions/default.js';
import catalog from '../../scripts/src/quests/escortables.js';
import commands from '../../scripts/src/npcs/escortable-commands.js';

const yew = { x: 646, y: 982, z: 0, map: 1 };
const britain = { x: 1430, y: 1560, z: 0, map: 1 };
const id = 'escort-yew-to-britain';
afterEach(() => {
  vi.restoreAllMocks();
  mlQuests.clearAll();
});

function setup(snapshot) {
  const world = new World();
  const ai = new AIScheduler(world, {});
  const handlers = new Map();
  ai.registerBehavior({ name: 'wander', tick() {} });
  const api = {
    world,
    ai,
    mlQuests,
    regions: new RegionRegistry(),
    commands: {
      register: (cmd) => handlers.set(cmd.name, cmd),
      unregister: (name) => handlers.delete(name),
    },
  };
  regions(api);
  catalog(api);
  let player, npc;
  if (snapshot) {
    restoreWorld(world, JSON.parse(JSON.stringify(snapshot)));
    player = [...world.mobiles.values()].find((m) => m.name === 'Guide');
    npc = [...world.mobiles.values()].find((m) => m.kind === 'pilgrim');
  } else {
    player = world.createMobile({ ...yew, name: 'Guide' });
    player.isPlayer = true;
    npc = world.createMobile({ ...yew, kind: 'pilgrim' });
    ai.attach(npc, 'wander');
  }
  player.client = { send: vi.fn(), sendSystemMessage: vi.fn(), mobile: player };
  const dispose = commands(api);
  const run = (action = 'accept', sender = player) => {
    const args = [action, String(npc.serial)];
    handlers.get('escort').run({ sender, state: sender.client, args }, args);
  };
  const tick = (now = Date.now()) => {
    const b = ai.bindings.get(npc.serial);
    ai.behaviors.get(b.behavior).tick({ world, now }, npc, b.state);
  };
  return { api, ai, world, npc, player, run, tick, dispose };
}

describe('mainland escorts', () => {
  it('walks towards the guide on actual terrain and stops when the guide leaves the map', () => {
    vi.spyOn(landProvider, 'staticsAt').mockReturnValue([]);
    vi.spyOn(landProvider, 'landAt').mockReturnValue({ tileId: 3, z: 0 });
    const { npc, player, run, tick } = setup();
    run();
    player.x += 5;
    const now = Date.now();
    tick(now);
    expect(npc.x).toBe(yew.x + 1);
    player.map = 0;
    tick(now + 1000);
    expect(npc.x).toBe(yew.x + 1);
  });

  it('migrates a legacy follower without leaving a pet behind', () => {
    const { player, npc, world } = setup();
    mlQuests.offer(player, id);
    Object.assign(npc, {
      controlMaster: player.serial,
      escortMasterSerial: player.serial,
      escortQuestId: id,
      escortDestination: 'britain',
      escortExpiresAt: Date.now() + 60_000,
      petCommand: 'follow',
    });
    const restored = setup(snapshotWorld(world));
    expect(restored.world._pets.has(npc.serial)).toBe(false);
    expect(restored.npc.controlMaster).toBeFalsy();
    expect(restored.ai.bindings.get(npc.serial)?.behavior).toBe('ml-escort');
  });

  it('requires a nearby live unclaimed NPC at the starting town and rejects takeover', () => {
    const { npc, player, run, world } = setup();
    Object.assign(npc, britain);
    run();
    Object.assign(player, britain);
    run();
    Object.assign(npc, yew, { nodeUOWorldLayer: 'other' });
    Object.assign(player, yew);
    run();
    expect(player.mlQuests ?? []).toHaveLength(0);
    npc.nodeUOWorldLayer = 'base';
    run();
    const thief = world.createMobile({ ...yew, name: 'Thief' });
    thief.client = { sendSystemMessage: vi.fn() };
    run('accept', thief);
    run('abandon', thief);
    expect(thief.mlQuests ?? []).toHaveLength(0);
    expect(npc.escortMasterSerial).toBe(player.serial);
    expect(npc.controlMaster).toBeFalsy();
  });

  it('requires both actors in the destination and advances only their own quest across restart', () => {
    const first = setup();
    first.run();
    mlQuests.offer(first.player, 'escort-trinsic-to-britain');
    const { ai, npc, player, tick } = setup(snapshotWorld(first.world));
    expect(ai.bindings.get(npc.serial)?.behavior).toBe('ml-escort');
    Object.assign(player, britain);
    tick();
    Object.assign(npc, britain, { nodeUOWorldLayer: 'other' });
    tick();
    expect(player.mlQuests[0].completed).toBe(false);
    npc.nodeUOWorldLayer = 'base';
    tick();
    expect(player.mlQuests[0]).toMatchObject({ id, completed: true });
    expect(player.mlQuests[1].completed).toBe(false);
    expect(npc.escortMasterSerial).toBe(0);
    expect(ai.bindings.get(npc.serial)?.behavior).toBe('wander');
    expect(player.client.sendSystemMessage).toHaveBeenCalledWith(
      expect.stringContaining('[mlquest turn ' + id),
    );
  });

  it.each(['timeout', 'abandon', 'journal'])('releases the escort on %s', (scenario) => {
    const { player, npc, run, tick, ai } = setup();
    run();
    if (scenario === 'abandon') run('abandon');
    if (scenario === 'journal') mlQuests.abandon(player, id);
    tick(scenario === 'timeout' ? npc.escortExpiresAt : Date.now());
    expect(npc.escortMasterSerial).toBe(0);
    expect(player.mlQuests).toHaveLength(0);
    expect(ai.bindings.get(npc.serial)?.behavior).toBe('wander');
  });
  it('does not rebind escorts owned by a different quest system during reload', () => {
    const { api, player, npc, ai, dispose } = setup();
    dispose();
    Object.assign(npc, { escortMasterSerial: player.serial, escortQuestId: 'haochis-trials' });
    commands(api);
    expect(ai.bindings.get(npc.serial)?.behavior).toBe('wander');
  });
});
