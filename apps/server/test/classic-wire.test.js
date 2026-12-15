import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PacketWriter, bookPages, readBookPages, displayGump } from '@uo/protocol';
import { decodeMahjongTable, mahjongPacket, moveMahjongTile } from '@uo/protocol';
import {
  buildBatchQueryProperties, buildClientViewRange, buildLogoutRequest, buildLookReq, buildMovementReq,
  buildBookHeader, buildBookHeaderOld, buildBookPage, buildBookPageDataRequest,
  buildChatOpen, buildChatCreateConf, buildChatJoinConf, buildChatLeaveConf, buildChatMessage,
  buildGuildMenuRequest, buildQuestMenuRequest, buildUseCombatAbility,
  buildShowPublicHouseContent, buildOpenUOStore,
  buildMenuResponse, buildTipRequest, buildUnicodeSpeech,
  buildNameRequest, buildObjectHelpRequest, buildPopupMenuChoice, buildPopupMenuRequest,
  buildProfileRequest, buildProfileUpdate, buildStatusRequest,
} from '../../client/src/net/outgoing.js';
import {
  decodeAllNames, decodeCharacterProfile, decodeConferenceChat, decodeContextMenu, decodeHelpResponse, decodeLogoutResponse, decodeOpenBook,
  decodeOpenMenu, decodeTipWindow,
} from '../../client/src/net/incoming.js';
import { AuthKeyRegistry } from '../src/net/auth.js';
import { books, buildHandlers, refreshSurroundings } from '../src/net/handlers.js';
import { NetState, Stage } from '../src/net/net-state.js';
import { World } from '../src/world/world.js';
import { AIScheduler } from '../src/world/ai.js';
import { runtimeGovernor } from '../src/systems/runtime-governor.js';
import { CommandRegistry } from '../src/net/commands.js';
import { createItem } from '../src/world/items.js';
import { addUseItemHook } from '../src/world/templates.js';
import { queryTarget } from '../src/net/handlers/query-visibility.js';
import registerGuildbook from '../../scripts/src/commands/guild/guildbook.js';
import registerQuestbook from '../../scripts/src/commands/quest/questbook.js';
import registerStore from '../../scripts/src/commands/economy/store.js';
import registerTips from '../../scripts/src/commands/tips.js';
import { buildMahjongSet } from '../../scripts/src/items/scripts/functional/board-games.js';
import * as channels from '../src/chat-channels.js';

const states = [];
afterEach(() => {
  for (const state of states.splice(0)) state.close();
});

function session({ active = true, world = new World(), x = 100 } = {}) {
  const packets = [];
  const ws = Object.assign(new EventEmitter(), {
    readyState: 1, bufferedAmount: 0,
    send(data) { packets.push(Buffer.from(data)); },
    sendBatch(rows) { for (const packet of rows) this.send(packet); },
    close() { this.readyState = 3; this.emit('close'); },
  });
  const mobile = world.createMobile({ name: 'Scribe', body: 400, x, y: 100, map: 1 });
  Object.assign(mobile, { isPlayer: true, accountName: 'scribe' });
  const account = { username: 'scribe', accessLevel: 'Player', mobileSerial: mobile.serial };
  const ctx = {
    world, id: mobile.serial, config: { huffmanOutgoing: false, shardName: 'Wire', characterSlots: 1,
      port: 2593, advertisedAddress: '127.0.0.1' },
    handlers: buildHandlers(), authKeys: new AuthKeyRegistry(),
    accounts: { saveSync: vi.fn(), accounts: new Map([['scribe', account]]),
      authenticate: vi.fn(() => ({ ok: true, account })) },
  };
  const state = new NetState(ws, ctx);
  states.push(state);
  if (active) {
    Object.assign(state, { mobile, stage: Stage.InWorld, account, accountName: 'scribe' });
    mobile.client = state;
    world.markMobileOnline(mobile);
  }
  const send = (...rows) => ws.emit('message', Buffer.concat(rows), true);
  return { ctx, mobile, packets, send, state, world, opcodes: () => packets.map(p => p[0]) };
}

function loginCF() {
  const w = new PacketWriter(78);
  w.writeU8(0xCF); w.writeU16(78);
  w.writeAsciiFixed('scribe', 30); w.writeAsciiFixed('local fixture', 30);
  w.writeZero(15);
  return w.bytes();
}

describe('classic login, session lifecycle and acknowledgements', () => {
  it('resolves a 0x12/0x58 door macro to the visible door directly ahead through standard use', () => {
    const { world, mobile, send } = session();
    const use = vi.fn(() => true);
    const remove = addUseItemHook(use);
    const door = (x,y,z, visible=true) => {
      const item=createItem(world,{x,y,z,map:1,itemId:0x675});
      item.door={isOpen:false};
      item.visible=visible;
      return item;
    };
    try {
      mobile.direction = 0x82;
      door(100,99,0);
      door(101,100,20);
      door(101,100,0,false);
      door(102,100,0);
      const macro = Buffer.from([0x12,0,5,0x58,0]);
      send(macro);
      expect(use).not.toHaveBeenCalled();
      const front=door(101,100,0);
      send(macro);
      expect(use).toHaveBeenCalledTimes(1);
      expect(use.mock.calls[0][1]).toBe(front);
      mobile.dead=true;
      send(macro);
      expect(use).toHaveBeenCalledTimes(1);
    } finally { remove(); }
  });
  it('accepts a split variable-length CF, relays, fires login/logout once and returns a held item to the spatial index', () => {
    const { ctx, mobile, packets, send, state, world, opcodes } = session({ active: false });
    const events = [];
    for (const event of ['player:login', 'player:logout']) {
      world.events.on(event, payload => events.push({
        event, mobile: payload.mobile === mobile, state: payload.state === state,
        stage: state.stage, owner: mobile.client === state, loginComplete: opcodes().includes(0x55),
      }));
    }
    const credentials = loginCF();
    send(credentials.subarray(0, 4));
    expect(ctx.accounts.authenticate).not.toHaveBeenCalled();
    send(credentials.subarray(4), Uint8Array.of(0xA0, 0, 0));
    expect(ctx.accounts.authenticate).toHaveBeenCalledWith('scribe', 'local fixture', expect.anything());
    expect(opcodes()).toEqual([0xA8, 0x8C]);
    const game = new PacketWriter(65);
    game.writeU8(0x91); game.writeU32(packets[1].readUInt32BE(7));
    game.writeAsciiFixed('scribe', 30); game.writeAsciiFixed('', 30);
    send(game.bytes());
    expect(state.stage).toBe(Stage.CharList);
    expect(events).toHaveLength(0);
    const play = Buffer.alloc(73);
    play[0] = 0x5D;
    send(play);
    expect(events).toHaveLength(1);
    const held = world.createItem({ itemId: 0x0EED, parent: mobile.serial });
    state.heldItem = held;
    send(buildLogoutRequest(), Uint8Array.of(0x73, 1));
    state.ws.emit('close');
    expect([...packets.at(-1)]).toEqual([0xD1, 1]);
    expect(decodeLogoutResponse(packets.at(-1))).toEqual({ allowed: true });
    expect(events).toEqual(['player:login', 'player:logout'].map(event => ({
      event, mobile: true, state: true, stage: Stage.InWorld, owner: true, loginComplete: true,
    })));
    expect(mobile.client).toBeNull();
    expect(held.parent).toBeNull();
    expect(world._childrenByParent.get(mobile.serial)?.has(held.serial)).toBeFalsy();
    expect([...world.sectors.itemSerialsNear(1, mobile.x, mobile.y, 1)]).toContain(held.serial);
  });

  it('rejects short CF and unadvertised shard indices before issuing a relay', () => {
    const short = session({ active: false });
    short.send(Uint8Array.of(0xCF, 0, 5, 1, 2));
    expect(short.ctx.accounts.authenticate).not.toHaveBeenCalled();
    expect(short.opcodes()).toEqual([0x82]);
    const stale = session({ active: false });
    stale.send(loginCF(), Uint8Array.of(0xA0, 0, 1));
    expect(stale.opcodes()).toEqual([0xA8, 0x82]);
    expect(stale.ctx.authKeys.byKey.size).toBe(0);
  });

  it('does not detach a replacement session or emit spurious logout on a late close', () => {
    const { state, mobile, world } = session();
    const replacement = { mobile };
    const logout = vi.fn();
    world.events.on('player:logout', logout);
    mobile.client = replacement;
    state.close();
    expect(mobile.client).toBe(replacement);
    expect(world._onlineMobiles.has(mobile.serial)).toBe(true);
    expect(logout).not.toHaveBeenCalled();
  });

  it('answers TripTime and UTripTime with their sequence, server ticks, and no stream drift', () => {
    const { send, packets } = session();
    send(Uint8Array.of(0xC9, 0x81, 1, 2, 3, 4, 0xCA, 5, 0, 0, 0, 0, 0x73, 9));
    expect(packets.map(p => [...p.slice(0, 2)])).toEqual([[0xC9, 0x81], [0xCA, 5], [0x73, 9]]);
    for (const p of packets.slice(0, 2)) {
      expect(p.length).toBe(6);
      expect(p.readUInt32BE(2)).toBeLessThanOrEqual(Math.floor(performance.now()));
    }
  });
});

describe('classic right click, profiles and information queries', () => {
  it('synchronizes DA seats, dice, private draws, discards and leave without trusting another player', () => {
    const alice = session();
    const bob = session({ world: alice.world });
    const far = session({ world: alice.world, x: 120 });
    const commands = new CommandRegistry();
    for (const player of [alice, bob, far]) player.ctx.commands = commands;
    const table = createItem(alice.world, { x: 101, y: 100, map: 1, itemId: 0x0FAB });
    const script = buildMahjongSet({ commands, world: alice.world });
    script.onCreate(alice.world, table);
    const use = player => script.onUse(alice.world, table, player.mobile);
    const packet = (sub, write) => mahjongPacket(table.serial, sub, write);
    const snapshot = player => player.packets.map(decodeMahjongTable).filter(p => p?.sub === 4).at(-1).tiles;
    use(alice);
    expect(alice.packets.map(p => decodeMahjongTable(p)?.sub).slice(0, 4)).toEqual([0x19, 2, 5, 4]);
    use(bob);
    use(far);
    const game = table.mahjong;
    expect(game.seats).toEqual([alice.mobile.serial, bob.mobile.serial, null, null]);
    far.send(buildUnicodeSpeech('[mahjong ' + table.serial + ' reset'));
    bob.send(buildUnicodeSpeech('[mahjong ' + table.serial + ' reset'));
    expect(table.mahjong).toBe(game);
    const draw = moveMahjongTile(table.serial, snapshot(alice).at(-1), 165, 5, 0);
    bob.send(draw);
    expect(game.wall).toHaveLength(136);
    alice.send(draw, draw);
    expect(game.wall).toHaveLength(135);
    const privateTile = snapshot(alice).at(-1);
    expect(privateTile.value).toBeGreaterThan(0);
    expect(snapshot(bob).at(-1).value).toBe(0);
    alice.send(packet(0x16, w => w.writeU32(1)));
    expect(snapshot(bob).at(-1).value).toBe(privateTile.value);
    const discard = moveMahjongTile(table.serial, privateTile, 260, 260, 0);
    bob.send(discard);
    expect(game.hands[0]).toHaveLength(1);
    alice.send(discard);
    expect(game.hands[0]).toHaveLength(0);
    expect(game.discards[0]).toHaveLength(1);
    alice.send(packet(0x0B));
    expect(decodeMahjongTable(bob.packets.at(-1)).dice).toEqual(game.dice);
    alice.send(packet(0x0A, w => { w.writeU8(1); w.writeU32(200); }));
    bob.send(packet(0x0D), packet(0x0A, w => { w.writeU8(0); w.writeU32(0xFFFFFFFF); }));
    expect(game.scores).toEqual([29800, 30200, 30000, 30000]);
    alice.send(packet(0x0F, w => w.writeU8(1)));
    bob.send(packet(0x0D));
    expect(game.scores).toEqual([30000, 30000, 30000, 30000]);
    bob.mobile.x = 120;
    bob.send(packet(0x0B));
    expect(game.seats[1]).toBeNull();
    expect(game.dealer).toBe(0);
    alice.send(packet(0x06));
    expect(game.seats.every(seat => !seat)).toBe(true);
    expect(decodeMahjongTable(alice.packets.at(-1)).sub).toBe(0x1A);
    expect(game.wall).toHaveLength(135);
    use(alice);
    alice.send(buildUnicodeSpeech('[mahjong ' + table.serial + ' draw'));
    expect(game.hands[0]).toHaveLength(1);
    alice.state.close();
    expect(game.seats[0]).toBeNull();
    expect(game.hands[0]).toHaveLength(0);
    expect(game.wall).toHaveLength(135);
    expect(game.discards[0]).toHaveLength(1);
  });

  it('uses speech [tips, 7C/7D and A6/A7 to choose, browse and wrap a server guide', () => {
    const { ctx, state, send, packets } = session();
    ctx.commands = new CommandRegistry();
    const unregister = registerTips({ commands: ctx.commands });
    send(buildTipRequest(0, 1));
    expect(packets).toHaveLength(0);
    send(buildUnicodeSpeech('[tips'));
    const menu = decodeOpenMenu(packets.pop());
    expect(menu.items.map(i => i.label)).toEqual(['Equipment', 'Targeting', 'Skills', 'Containers', 'Getting help']);
    const reply = buildMenuResponse(menu.dialogId, menu.menuId, 1);
    send(reply.subarray(0, 8));
    expect(packets).toHaveLength(0);
    send(reply.subarray(8), reply, Uint8Array.of(0x73, 7));
    expect(packets.map(p => p[0])).toEqual([0xA6, 0x73]);
    expect(decodeTipWindow(packets[0])).toMatchObject({ tipId: 1, text: expect.stringContaining('paperdoll') });
    packets.length = 0;
    send(buildTipRequest(4, 1), buildTipRequest(1, 2));
    expect(packets).toHaveLength(0);
    send(buildTipRequest(1, 0), buildTipRequest(5, 1), buildTipRequest(1, 1));
    expect(packets.map(p => decodeTipWindow(p).tipId)).toEqual([5, 1, 2]);
    expect(decodeTipWindow(packets[2]).text).toContain('Targeting\n\n');
    unregister();
    state.close();
    expect(state._classicTips).toBeNull();
  });

  it('isolates item menus per session and accepts an index only once, without trusting graphics', () => {
    const { state, send, packets } = session();
    const other = session();
    const onResponse = vi.fn();
    const onCancel = vi.fn();
    const items = [{ itemId: 0x0F0E, hue: 0x123, label: 'Bottle' }];
    const options = { title: 'Pick', items, menuId: 43, onResponse, onCancel };
    const id = state.openMenu(options);
    expect(id >>> 31).toBe(1);
    expect(decodeOpenMenu(packets.pop())).toEqual({ dialogId: id, menuId: 43, title: 'Pick', items });
    const choose = buildMenuResponse(id, 43, 1, 0xFFFF, 0xFFFF);
    other.send(choose);
    send(buildMenuResponse(id, 1, 1), buildMenuResponse(id + 1, 43, 1));
    expect(onResponse).not.toHaveBeenCalled();
    send(choose, choose);
    expect(onResponse).toHaveBeenCalledExactlyOnceWith(state, 0);
    const cancel = buildMenuResponse(state.openMenu(options), 43, 0);
    const invalid = buildMenuResponse(state.openMenu(options), 43, 2);
    send(cancel, cancel, invalid);
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(onResponse).toHaveBeenCalledTimes(1);
    expect(state._classicMenus.size).toBe(0);
  });

  it('bounds unacknowledged menu state and expires stale choices', () => {
    const { state, send } = session();
    const onResponse = vi.fn();
    const options = { title: 'Ready?', items: ['Yes'], onResponse };
    const ids = Array.from({ length: 18 }, () => state.openMenu(options));
    expect(state._classicMenus.size).toBe(16);
    state._classicMenus.get(ids[17]).expires = 0;
    send(buildMenuResponse(ids[0], 0, 1), buildMenuResponse(ids[17], 0, 1));
    expect(onResponse).not.toHaveBeenCalled();
    state.close();
    expect(state._classicMenus.size).toBe(0);
  });

  it('opens a classic store with FA, confirms a current offer once and rejects a stale price', () => {
    const {ctx,state,send,packets}=session();
    ctx.commands=new CommandRegistry();
    const product={id:'cuff',label:'Cuff',category:'jewelry',cost:50};
    const store={balance:()=>100,catalogue:()=>[product],buy:vi.fn(()=>({ok:true,item:product,remaining:50}))};
    let reply;
    registerStore({commands:ctx.commands,systems:{ultimaStore:store},
      gumps:{send:(target,data,callback)=>{reply=callback;target.send(displayGump({serial:state.mobile.serial,...data}));}}});
    send(buildOpenUOStore());
    expect(packets.at(-1)[0]).toBe(0xb0);
    reply({buttonId:100});
    expect(store.buy).not.toHaveBeenCalled();
    product.cost=75;
    reply({buttonId:100});
    expect(store.buy).not.toHaveBeenCalled();
    send(buildOpenUOStore());
    reply({buttonId:100});reply({buttonId:100});reply({buttonId:100});
    expect(store.buy).toHaveBeenCalledTimes(1);
    expect(store.buy.mock.calls[0][2]).toBe('cuff');
  });

  it('routes D7 paperdoll buttons to the two real journal scripts and receives standard B0 gumps', () => {
    const { ctx, mobile, packets, send, world } = session();
    ctx.commands = new CommandRegistry();
    mobile._guild = { name:'Minoc Guild', members:new Set([mobile.serial]), leader:mobile.serial };
    const api = { world, commands:ctx.commands, quests:{ allQuests:()=>[{id:'lost',name:'Lost map'}] },
      gumps:{send:(state,data)=>state.send(displayGump({serial:mobile.serial,...data}))} };
    registerGuildbook(api);
    registerQuestbook(api);
    send(buildGuildMenuRequest(mobile.serial), buildQuestMenuRequest(mobile.serial));
    const gumps=packets.filter(p=>p[0]===0xb0);
    expect(gumps.map(p=>p.readUInt32BE(7))).toEqual([0x4755494c,0x51554553]);
    expect(gumps[0].includes(Buffer.from('Minoc Guild','utf16le').swap16())).toBe(true);
    expect(gumps[1].includes(Buffer.from('Lost map','utf16le').swap16())).toBe(true);
  });

  it('respects FB per viewer, keeps structural tiles and restores furnishings on entry or opt-in', () => {
    const {ctx,mobile,state,send,world,packets}=session();
    const chair=createItem(world,{x:104,y:100,z:0,map:1,itemId:0xb2c});
    const door=createItem(world,{x:103,y:100,z:0,map:1,itemId:0x675});
    door.door=true;
    const house={isPublic:true,map:1,x1:103,x2:107,y1:97,y2:102,lockdowns:new Set([chair.serial])};
    ctx.houses={houseAt:(x,y)=>x>=103&&x<=107&&y>=97&&y<=102?house:null};
    refreshSurroundings(state);
    expect(state._visibleItems.has(chair.serial)).toBe(true);
    packets.length=0;
    send(buildShowPublicHouseContent(false));
    expect(packets.some(p=>p[0]===0x1d&&p.readUInt32BE(1)===chair.serial)).toBe(true);
    expect(state._visibleItems.has(chair.serial)).toBe(false);
    expect(state._visibleItems.has(door.serial)).toBe(true);
    expect(queryTarget(state,chair.serial)).toBeNull();
    expect(state.packetForItem(chair)[0]).toBe(0x1d);
    mobile.x=104;refreshSurroundings(state);
    expect(state._visibleItems.has(chair.serial)).toBe(true);
    mobile.x=100;refreshSurroundings(state);
    expect(state._visibleItems.has(chair.serial)).toBe(false);
    send(buildShowPublicHouseContent(true));
    expect(queryTarget(state,chair.serial)).toBe(chair);
    expect(state._visibleItems.has(chair.serial)).toBe(true);
  });

  it('distinguishes D7 encoded commands from BF, consuming the Int32 marker and terminator', () => {
    const { state, mobile, send } = session();
    const notify = vi.spyOn(state, 'sendSystemMessage');
    send(buildGuildMenuRequest(mobile.serial), buildQuestMenuRequest(mobile.serial));
    expect(notify.mock.calls.map(args => args[0])).toEqual(['You are not in a guild.', 'You have no active quests.']);
    const select = buildUseCombatAbility(7, mobile.serial);
    send(select);
    expect(mobile._secondaryAbility).toBe(7);
    const truncated = select.slice(0, 10);
    truncated[2] = 10;
    send(truncated);
    expect(mobile._secondaryAbility).toBe(7);
  });
  it('sends ClassicUO BF/13 and BF/15, dispatches once and still accepts earlier web packets', () => {
    const { ctx, mobile, packets, send } = session();
    const onPick = vi.fn();
    ctx.contextMenuProvider = vi.fn(() => [{ cliloc: 3006123, responseId: 7, onPick }]);
    const request = buildPopupMenuRequest(mobile.serial);
    const choice = buildPopupMenuChoice(mobile.serial, 7);
    expect([...request.slice(0, 5)]).toEqual([0xBF, 0, 9, 0, 0x13]);
    expect([...choice.slice(0, 5)]).toEqual([0xBF, 0, 11, 0, 0x15]);
    send(request, choice, choice);
    expect(ctx.contextMenuProvider).toHaveBeenCalledOnce();
    expect(packets).toHaveLength(1);
    expect([...packets[0].slice(0, 5)]).toEqual([0xBF, 0, 20, 0, 0x14]);
    expect(decodeContextMenu(packets[0].subarray(5))).toMatchObject({
      serial: mobile.serial, version: 2, entries: [{ cliloc: 3006123, responseId: 7 }],
    });
    expect(onPick).toHaveBeenCalledOnce();
    request[4] = 0x15; choice[4] = 0x16;
    send(request, choice);
    expect(onPick).toHaveBeenCalledTimes(2);
  });

  it('discards disabled and stale context actions after moving away or opening another menu', () => {
    const { ctx, mobile, send, world } = session();
    const npc = world.createMobile({ name: 'Sage', x: 101, y: 100, map: 1 });
    const onPick = vi.fn();
    ctx.contextMenuProvider = () => [
      { responseId: 1, cliloc: 3006101, flags: 1, onPick }, { responseId: 2, cliloc: 3006102, onPick },
    ];
    const open = buildPopupMenuRequest(npc.serial);
    const answer = buildPopupMenuChoice(npc.serial, 2);
    send(open, buildPopupMenuChoice(npc.serial, 1));
    send(open, buildPopupMenuRequest(mobile.serial), answer);
    send(open);
    npc.x = 130;
    send(answer);
    npc.x = 101;
    send(answer);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('uses the B8 header without padding, preserves Unicode and limits edits to self and 511 code units', () => {
    const { mobile, packets, send, world } = session();
    const other = world.createMobile({ name: 'Other', x: 101, y: 100, map: 1 });
    const serial = mobile.serial;
    const text = 'Zażółć gęślą jaźń\n✦';
    const update = buildProfileUpdate(serial, text);
    expect(update[3]).toBe(1);
    expect(Buffer.from(update).readUInt32BE(4)).toBe(serial);
    expect([...update.slice(8, 12)]).toEqual([0, 1, 0, text.length]);
    send(update, buildProfileRequest(serial), buildProfileUpdate(other.serial, text));
    expect(packets).toHaveLength(2);
    expect(mobile.profileBody).toBe(text);
    expect(other.profileBody).not.toBe(text);
    for (const packet of packets) {
      expect(packet[7]).toBe('P'.charCodeAt(0));
      expect(decodeCharacterProfile(packet)).toEqual({ serial, header: 'Profile of Scribe', title: '', body: text });
    }
    send(buildProfileUpdate(serial, 'x'.repeat(700)));
    expect(mobile.profileBody).toHaveLength(511);
    send(buildProfileUpdate(serial, 'x'.repeat(510) + '🐉'));
    expect(mobile.profileBody).toBe('x'.repeat(510));
  });

  it('returns a full-width mobile name and B7 UTF-16BE object help', () => {
    const { packets, send, world } = session();
    const name = 'A'.repeat(30);
    const npc = world.createMobile({ name, x: 101, y: 100, map: 1 });
    const sign = world.createItem({ name: 'Ładna kuźnia', itemId: 0xBA4, x: 101, y: 101, map: 1 });
    const request = buildNameRequest(npc.serial);
    expect(request.length).toBe(7);
    send(request, buildNameRequest(sign.serial), buildObjectHelpRequest(sign.serial, 'POL'));
    expect(packets).toHaveLength(2);
    expect(packets[0].length).toBe(37);
    expect(decodeAllNames(packets[0])).toEqual({ serial: npc.serial, name });
    expect(packets[1][0]).toBe(0xB7);
    expect(decodeHelpResponse(packets[1])).toEqual({ serial: sign.serial, text: sign.name });
  });

  it('shares visibility for single and batch OPL, discards misaligned D6, and respects real item parents', () => {
    const { ctx, mobile, packets, send, state, world } = session();
    ctx.propertyProvider = vi.fn(() => ({ entries: [{ cliloc: 1042971, args: 'Item' }] }));
    const other = world.createMobile({ name: 'Other', x: 101, y: 100, map: 1 });
    const box = owner => world.createItem({ itemId: 0xE75, parent: owner.serial, layer: 21 });
    const content = pack => world.createItem({ itemId: 0xEED, parent: pack.serial });
    const own = content(box(mobile));
    const foreign = content(box(other));
    const ground = world.createItem({ itemId: 0xE75, x: 101, y: 100, map: 1 });
    const coin = content(ground);
    const single = buildPopupMenuRequest(own.serial);
    single[4] = 0x10;
    send(single, buildBatchQueryProperties([own.serial, own.serial, foreign.serial, coin.serial]));
    state.openContainers.add(ground.serial);
    send(buildBatchQueryProperties([coin.serial]));
    ground.map = 0;
    send(buildBatchQueryProperties([coin.serial]), Uint8Array.of(0xD6, 0, 8, 0, 0, 0, 1, 0));
    expect(ctx.propertyProvider.mock.calls.map(args => args[0])).toEqual([own.serial, own.serial, coin.serial]);
    expect(packets.map(p => p[0])).toEqual([0xD6, 0xD6, 0xD6]);
  });

  it.each([{ x: 119 }, { map: 0 }, { hidden: true }, { mounted: true }, { isPlayer: true },
    { nodeUOWorldLayer: 'other' }])('does not disclose a mobile through serial queries with %j', attributes => {
    const { ctx, send, world, opcodes } = session();
    const npc = world.createMobile({ name: 'Sage', x: 101, y: 100, map: 1 });
    Object.assign(npc, attributes);
    ctx.propertyProvider = vi.fn(() => ({ entries: [] }));
    ctx.contextMenuProvider = vi.fn(() => []);
    const s = npc.serial;
    send(buildLookReq(s), buildNameRequest(s), buildStatusRequest(s), buildObjectHelpRequest(s),
      buildProfileRequest(s), buildBatchQueryProperties([s]), buildPopupMenuRequest(s));
    expect(ctx.contextMenuProvider).not.toHaveBeenCalled();
    expect(ctx.propertyProvider).not.toHaveBeenCalled();
    expect(opcodes()).toEqual([]);
  });
});

describe('classic visibility boundaries', () => {
  it('respects each observer’s C8 range for moving NPCs and under item budget pressure', () => {
    const viewer = session();
    const narrow = session({ world: viewer.world });
    const npc = viewer.world.createMobile({ name: 'Sage', body: 400, x: 118, y: 100, map: 1 });
    const ai = new AIScheduler(viewer.world, {
      mobileMovingPacket: () => Uint8Array.of(0x77),
      mobileIncomingPacketFor: () => Uint8Array.of(0x78),
      removeEntityPacket: () => Uint8Array.of(0x1d),
    });
    viewer.send(buildClientViewRange(24));
    refreshSurroundings(narrow.state);
    ai._broadcastMove(npc);
    npc.x = 119;
    ai._broadcastMove(npc);
    expect(viewer.state._visibleMobiles.has(npc.serial)).toBe(true);
    expect(narrow.state._visibleMobiles.has(npc.serial)).toBe(false);
    npc.x = 124;
    const budget = runtimeGovernor.budgets.visibility;
    const current = budget.current;
    try {
      budget.current = 0;
      refreshSurroundings(viewer.state, { priority: 1 });
      expect(viewer.state._visibleMobiles.has(npc.serial)).toBe(true);
    } finally { budget.current = current; }
    ai._broadcastMove(npc);
    npc.x = 125;
    ai._broadcastMove(npc);
    expect(viewer.state._visibleMobiles.has(npc.serial)).toBe(false);
    npc.x = 124;
    ai._broadcastMove(npc);
    expect(viewer.state._visibleMobiles.has(npc.serial)).toBe(true);
    npc.hidden = true;
    ai._broadcastMove(npc);
    expect(viewer.state._visibleMobiles.has(npc.serial)).toBe(false);
  });
  it('synchronizes C8 immediately, including 0x1D when shrinking and no offline or hidden characters', () => {
    const { state, world, packets, send } = session();
    const npc = world.createMobile({ name: 'Sage', body: 400, x: 124, y: 100, map: 1 });
    const item = world.createItem({ itemId: 0xEED, x: 120, y: 104, map: 1 });
    const hidden = world.createMobile({ name: 'Ninja', body: 400, x: 105, y: 100, map: 1 });
    hidden.hidden = true;
    const offline = world.createMobile({ name: 'Absent', body: 400, x: 108, y: 100, map: 1 });
    offline.isPlayer = true;
    refreshSurroundings(state);
    expect(state._visibleMobiles.size).toBe(0);
    packets.length = 0;
    send(buildClientViewRange(24));
    expect([...packets[0]]).toEqual([0xC8, 24]);
    expect([...state._visibleMobiles]).toEqual([npc.serial]);
    expect([...state._visibleItems]).toEqual([item.serial]);
    packets.length = 0;
    send(buildClientViewRange(5));
    expect([...packets[0]]).toEqual([0xC8, 18]);
    expect(packets.filter(p => p[0] === 0x1D).map(p => p.readUInt32BE(1)).sort())
      .toEqual([item.serial, npc.serial].sort());
  });

  it('informs a stationary observer about entry, facing changes and exit, excluding a hidden actor', () => {
    const viewer = session();
    const actor = session({ world: viewer.world, x: 124 });
    viewer.state._visibleMobiles = new Set();
    viewer.state.updateRange = 24;
    actor.mobile.direction = 0;
    actor.send(buildMovementReq(2, 1), buildMovementReq(4, 2));
    expect(viewer.opcodes()).toEqual([0x78, 0x77]);
    actor.mobile.x = 125;
    actor.send(buildMovementReq(6, 3));
    expect(viewer.opcodes()).toEqual([0x78, 0x77, 0x1D]);
    actor.mobile.x = 124; actor.mobile.hidden = true;
    actor.send(buildMovementReq(0, 4));
    expect(viewer.opcodes()).toEqual([0x78, 0x77, 0x1D]);
  });
});

describe('packet boundaries from ServUO scripts', () => {
  it('routes B5 → B2 → B3 through actual client and server handlers, delivering chat only to the conference', async () => {
    const sender = session();
    const listener = session({ world: sender.world });
    const other = session({ world: sender.world });
    const connections = new Set([sender.state, listener.state, other.state]);
    for (const state of connections) state.ctx.connections = connections;
    vi.stubGlobal('localStorage', { getItem: () => null, setItem() {}, removeItem() {} });
    const { bus } = await import('../../client/src/core/event-bus.js');
    const { registerHandlers } = await import('../../client/src/net/handlers.js');
    const { net } = await import('../../client/src/net/net-client.js');
    const { chatManager } = await import('../../client/src/managers/chat-manager.js');
    const journal = [];
    const unsubscribe = bus.on('chat:conference', entry => journal.push(entry.text));
    const handlers = new Map();
    const outbound = vi.spyOn(net, 'send').mockImplementation(packet => sender.send(packet));
    registerHandlers({ on: (op, callback) => handlers.set(op, callback), send: net.send.bind(net) });
    function drain() {
      for (const packet of sender.packets) handlers.get(packet[0])?.(packet);
      sender.packets.length = 0;
    }
    try {
      chatManager.open();
      expect(outbound.mock.calls[0][0].length).toBe(64);
      expect(outbound.mock.calls[0][0][0]).toBe(0xB5);
      drain();
      expect(chatManager.native).toBe(true);
      expect(chatManager.conferences.has('trade')).toBe(true);
      expect(channels.isMember('General', sender.mobile)).toBe(true);
      listener.send(buildChatOpen('Spoof'), buildChatJoinConf('Trade'));
      other.send(buildChatOpen(), buildChatJoinConf('General'));
      chatManager.join('trade');
      drain();
      expect(chatManager.activeChannel).toBe('trade');
      expect(channels.isMember('General', sender.mobile)).toBe(false);
      listener.packets.length = other.packets.length = 0;
      chatManager.sendToCurrent('Zażółć gęślą');
      drain();
      expect(journal).toEqual(['Scribe: {Trade} Zażółć gęślą']);
      expect(listener.packets.map(decodeConferenceChat)).toEqual([{
        command: 0x25, language: 'ENU', first: '0<' + sender.mobile.serial + '>Scribe', second: '{Trade} Zażółć gęślą',
      }]);
      expect(other.packets).toHaveLength(0);
      chatManager.leave('trade');
      drain();
      expect(chatManager.joined.size).toBe(0);
      expect(channels.isMember('Trade', sender.mobile)).toBe(false);
    } finally {
      unsubscribe();
      bus.emit('net:close', {});
      outbound.mockRestore();
      vi.unstubAllGlobals();
    }
  }, 30_000);

  it('uses the logged-in name, enforces channel password and mute, and removes empty temporary channels', () => {
    const alice = session();
    const bob = session({ world: alice.world });
    bob.mobile.name = 'Bob';
    bob.state.account.id = 'b';
    alice.send(buildChatOpen(), buildChatCreateConf('Private Room', 'test'));
    bob.send(buildChatOpen('Fake name'), buildChatJoinConf('General'), buildChatJoinConf('Private Room', 'bad'));
    expect(decodeConferenceChat(bob.packets[0]).first).toBe('Bob');
    expect(channels.isMember('Private Room', bob.mobile)).toBe(false);
    expect(channels.isMember('General', bob.mobile)).toBe(true);
    bob.send(buildChatJoinConf('Private Room', 'test'));
    expect(channels.isMember('Private Room', bob.mobile)).toBe(true);
    expect(channels.isMember('General', bob.mobile)).toBe(false);
    expect(channels.mute('Private Room', alice.mobile, bob.mobile)).toBe(true);
    alice.packets.length = 0;
    bob.send(buildChatMessage('Muted message'));
    expect(alice.packets).toHaveLength(0);
    bob.send(buildChatLeaveConf());
    alice.state.close();
    expect(channels.conferences().some(c => c.name === 'Private Room')).toBe(false);
  });
  it('keeps the packet following fragmented hardware data and a Mahjong request aligned', () => {
    const { send, packets } = session();
    const hardware = Buffer.alloc(268, 0xFE);
    hardware[0] = 0xD9;
    send(hardware.subarray(0, 136));
    send(hardware.subarray(136), Uint8Array.of(0xDA, 0, 6, 1, 2, 3, 0x73, 4));
    expect(packets.map(p => [...p])).toEqual([[0x73, 4]]);
  });

  it('routes 93 and D4 headers, writes and requests just the second page, preserving UTF-8 and the next packet', () => {
    const { mobile, world, send, packets } = session();
    const { serial } = world.createItem({ itemId: 0x0FF1, parent: mobile.serial });
    const rec = { writable: true, pages: [['One'], ['Two'], ['Three']] };
    books.register(serial, rec);
    try {
      send(buildBookHeaderOld(serial, 'Diary', 'Scribe'));
      expect(rec).toMatchObject({ title: 'Diary', author: 'Scribe' });
      const page = buildBookPage(serial, 2, ['Zażółć', 'gęślą']);
      expect(Buffer.from(page).readUInt16BE(1)).toBe(page.length);
      send(buildBookHeader(serial, 'Księga', 'Wędrowiec'), page, buildBookPageDataRequest(serial, 2), Uint8Array.of(0x73, 3));
      expect(rec).toMatchObject({ title: 'Księga', author: 'Wędrowiec', pages: [['One'], ['Zażółć', 'gęślą'], ['Three']] });
      expect(readBookPages(packets[0])).toMatchObject({ serial, numbers: [2], pages: [['Zażółć', 'gęślą']] });
      expect([...packets[1]]).toEqual([0x73, 3]);
      send(bookPages({ serial, pages: [['Should not apply'], ['x'.repeat(80)]] }));
      send(buildBookPage(serial, 1, new Array(9).fill('too many')));
      expect(rec.pages[0]).toEqual(['One']);
      rec.writable = false;
      books.open(mobile.client, serial);
      expect(decodeOpenBook(packets.at(-2))).toMatchObject({ title: 'Księga', author: 'Wędrowiec', writable: 0 });
      send(buildBookPage(serial, 3, ['Do not overwrite']), buildBookHeaderOld(serial, 'Bad', 'Bad'));
      expect(rec.pages[2]).toEqual(['Three']);
      expect(rec.title).toBe('Księga');
    } finally { books.unregister(serial); }
  });
});
