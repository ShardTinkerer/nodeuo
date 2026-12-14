import { describe, expect, it, vi } from 'vitest';
import { World } from '../src/world/world.js';
import { MonsterRegistry } from '../src/world/monsters.js';
import { Stage } from '../src/net/net-state.js';
import { contextMenus } from '../src/net/handlers.js';
import * as conversations from '../src/systems/quests/quest-conversation.js';
import { mobileIncoming } from '@uo/protocol';
import registerMobileCatalog from '../../scripts/src/npcs/00-servuo-mobile-catalog.js';
import registerAggressive from '../../scripts/src/npcs/ai/aggressive.js';
import registerServUOP1QuestParity from '../../scripts/src/quests/servuo-p1-quest-parity.js';

describe('mobile use starts native quest conversations', () => {
  it('opens a registered conversation instead of an NPC paperdoll', () => {
    const world = new World();
    const player = world.createMobile({ name: 'Player', body: 0x190, x: 10, y: 10, z: 0, map: 1 });
    const npc = world.createMobile({ name: 'Quest NPC', kind: '__use-quest-npc', body: 0x190, x: 11, y: 10, z: 0, map: 1 });
    npc.kind = '__use-quest-npc';
    conversations.registerConversation(npc.kind, {
      entry: 'hello', nodes: [{ id: 'hello', text: 'A reachable quest dialogue.', choices: [] }],
    });
    const state = {
      id: 91, stage: Stage.InWorld, mobile: player,
      ctx: { world, systems: { questConversation: conversations } },
      send: vi.fn(), sendSystemMessage: vi.fn(),
    };
    player.client = state;
    contextMenus.use(state, npc.serial);
    expect(state.sendSystemMessage).toHaveBeenCalledWith('A reachable quest dialogue.');
    expect(state.questConvo[npc.serial]).toMatchObject({ kind: npc.kind, currentNode: 'hello' });
  });

  it('completes the Impresario purchase only when payment succeeds', () => {
    registerServUOP1QuestParity({ systems: { questConversation: conversations } });
    const npc = { serial: 92 };

    const richPlayer = { gold: 10, mlQuests: [{ id: 'collector', progress: {} }] };
    const richState = { mobile: richPlayer };
    conversations.beginConversation({ playerState: richState, npc, kind: 'impresario' });
    expect(conversations.advanceConversation({ playerState: richState, npc, input: 'accept' })).toMatchObject({
      id: 'GetSheetMusicConversation',
      terminal: true,
    });
    expect(richPlayer.gold).toBe(0);
    expect(richPlayer.collectorSheetMusic).toBe(true);
    expect(richPlayer.mlQuests[0].progress['talk:sheet music']).toBe(true);

    const poorPlayer = { gold: 0 };
    const poorState = { mobile: poorPlayer };
    conversations.beginConversation({ playerState: poorState, npc, kind: 'impresario' });
    expect(conversations.advanceConversation({ playerState: poorState, npc, input: 'accept' })).toMatchObject({
      id: 'NoGoldForSheetMusicConversation',
      terminal: true,
    });
    expect(poorPlayer.collectorSheetMusic).toBeUndefined();
  });
});

describe('quest creature appearance', () => {
  it.each(['catalog-first', 'quest-first'])('spawns an untinted Tiger Cub with %s registration', (order) => {
    const world = new World();
    const monsters = new MonsterRegistry();
    const observer = world.createMobile({ x: 602, y: 802, map: 5 });
    observer.client = { send: vi.fn() };
    const api = {
      world, monsters, combat: {}, ctx: {}, spawner: {},
      ai: { registerBehavior() {}, attach() {} },
      commands: { register() {} },
      lifecycle: { setTimeout() {} },
      protocol: { mobileIncoming },
    };

    if (order === 'catalog-first') registerMobileCatalog(api);
    registerServUOP1QuestParity(api);
    if (order === 'quest-first') registerMobileCatalog(api);
    registerAggressive(api);

    const cub = api.ctx.spawnFactory(world, 'TigerCub', { x: 603, y: 803, z: 6, map: 5 });
    expect(cub).toMatchObject({ kind: 'tiger-cub', bodyId: 1309, hue: 0 });
    expect(monsters.get('Panther').bodyId).toBe(214);
    expect(observer.client.send).toHaveBeenCalledWith(mobileIncoming({
      serial: cub.serial, body: 1309, hue: 0, x: cub.x, y: cub.y, z: cub.z,
      direction: cub.direction, flags: cub.flags, notoriety: cub.notoriety,
    }));
  });
});
