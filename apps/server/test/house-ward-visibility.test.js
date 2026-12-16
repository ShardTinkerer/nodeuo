import registerDoor from '../../scripts/src/commands/housing/door.js';
import * as templates from '../src/world/templates.js';
import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as protocol from '@uo/protocol';
import { buildSpellSchemaCodexScript } from '../../scripts/src/items/scripts/functional/spell-schema.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import { getItemScript, registerItemScript, unregisterItemScript } from '../src/world/item-scripts.js';
import { landProvider } from '../src/world/land-provider.js';
import { setRuntimeSolidAt } from '../src/world/movement.js';
import { NODEUO_JSON_SUBPROTOCOL, NodeUOJsonKind, NodeUOWorldField } from '@uo/nodeuo-protocol';
import { DayNightCycle } from '../src/day-night.js';
import { GuildRegistry } from '../src/guild.js';
import { buildHandlers, refreshSurroundings, gumps as liveGumps } from '../src/net/handlers.js';
import { handleHouseDesignRequest } from '../src/net/handlers/client-extensions.js';
import { handleOPLRequest } from '../src/net/handlers/presentation.js';
import {
  handleNodeUOJsonMessage, sendNodeUOProgressiveSnapshot, sendNodeUOWorldSnapshot, trySendNodeUOEntityDelta,
} from '../src/net/handlers/nodeuo-modern.js';
import { NetState, Stage } from '../src/net/net-state.js';
import { HouseRegistry } from '../src/systems/housing/houses.js';
import { HouseWards, wardTime } from '../src/systems/housing/wards.js';
import { World } from '../src/world/world.js';

const clients = [];
afterEach(() => {
  for (const state of clients.splice(0)) {
    state.mobile.client = null;
    state.mobile = null;
    state.ws.emit('close');
  }
});

// Keep the transport in memory while exercising real NetState serialization,
// visibility batches, the negotiated JSON protocol and the regular world clock.
function connect(ctx, mobile, modern = false) {
  const packets = [], messages = [];
  const ws = Object.assign(new EventEmitter(), {
    readyState: 1, bufferedAmount: 0,
    send(frame) {
      if (typeof frame === 'string') messages.push(JSON.parse(frame));
      else packets.push(Buffer.from(frame));
    },
    sendBatch(rows) { for (const row of rows) this.send(row); },
  });
  const state = new NetState(ws, {
    ...ctx, id: mobile.serial, config: { huffmanOutgoing: false }, handlers: {},
    nodeUOTransportVersion: modern ? NODEUO_JSON_SUBPROTOCOL : '',
  });
  clients.push(state);
  state.mobile = mobile;
  mobile.client = state;
  state.stage = Stage.InWorld;
  if (modern) {
    state.nodeUOProtocol = { major: 2, minor: 0, json: true };
    for (const feature of ['world.delta', 'world.components', 'world.progressive-snapshot', 'properties.structured']) {
      state.nodeUOFeatures.set(feature, 1);
    }
  }
  ctx.world.markMobileOnline(mobile);
  return {
    state, packets, messages,
    reset() { packets.length = messages.length = 0; },
    byOpcode: op => packets.filter(p => p[0] === op),
    items: () => packets.filter(p => p[0] === 0xf3).map(p => ({
      type: p[3], serial: p.readUInt32BE(4), art: p.readUInt16BE(8), hue: p.readUInt16BE(21),
    })),
    removed: () => packets.filter(p => p[0] === 0x1d).map(p => p.readUInt32BE(1)),
    entities: () => messages.flatMap(m => m.payload?.entities ?? []),
  };
}

function fixture() {
  const world = new World();
  const dayNight = new DayNightCycle(world);
  const hour = h => dayNight.deserialize({ startedAt: Date.now() - h * 60_000 });
  const houses = new HouseRegistry().attachWorld(world);
  const position = { x: 100, y: 100, z: 0, map: 1 };
  const owner = world.createMobile({ ...position, name: 'Owner' });
  const visitor = world.createMobile({ ...position, x: 102, name: 'Visitor' });
  const anchor = world.createItem({
    ...position, itemId: 0x13ec, multiId: 0x13ec, _multiAnchor: true, movable: false,
  });
  const lamp = world.createItem({
    ...position, x: 101, name: 'Lamp', definitionId: 'original-lamp', itemId: 0x0b20, hue: 77, movable: false,
  });
  const house = houses.place(owner, {
    x1: 97, y1: 97, x2: 104, y2: 104, z: 0, map: 1, multiSerial: anchor.serial, customizable: true,
  });
  house.lockdowns.add(lamp.serial);
  house.revision = 42;
  const guildRegistry = new GuildRegistry(world);
  const wards = new HouseWards({ world, houses, dayNight, guildRegistry });
  const ctx = { world, houses, wards, dayNight, guildRegistry };
  const rule = {
    name: 'Night garden', enabled: true, effect: 'veil', form: 'grove', when: 'night',
    audience: 'outsiders', list: 'friends', hue: 242,
  };
  const bind = (...rules) => wards.edit(owner, { houseId: house.id, revision: house.wardRevision ?? 0, rules });
  hour(19);
  return { ctx, hour, world, owner, visitor, anchor, lamp, house, houses, wards, rule, bind };
}

describe('house ward books', () => {
  describe('signal-bound rooms', () => {
    function room(trigger, modern = false) {
      const f=fixture(), {ctx,visitor,owner,lamp,bind,rule}=f;
      const client=connect(ctx,visitor,modern), host=connect(ctx,owner);
      for (const [view,name] of [[client,'visitor'],[host,'owner']]) {
        view.state.accountName=name;
        view.state.mobile.hp=30;
        refreshSurroundings(view.state);
      }
      const change={...rule,effect:'change',form:'lantern',audience:'everyone',targets:[lamp.serial],
        trigger:{anchor:lamp.serial,seconds:5,...trigger}};
      bind(change);
      return {...f,client,host,change};
    }

    it.each([false,true])('arms only the speaker for the specified time and revokes on unlock, modern %s',modern=>{
      const {world,wards,visitor,owner,lamp,house,houses}=room({type:'phrase',value:'Światło nocy!'},modern);
      const mask=mob=>wards.project(lamp,mob).itemId;
      const speak=(text,type=0)=>world.events.emit('speech',{speaker:visitor,type,text});
      speak('other phrase'); speak('Światło nocy!', 9);
      expect(mask(visitor)).toBe(lamp.itemId);
      const now=Date.now();
      speak('ŚWIATŁO    NOCY!');
      expect(mask(visitor)).toBe(0xa15);
      expect(mask(owner)).toBe(lamp.itemId);
      expect(wards.inspect(owner).activity).toMatchObject([{rule:1,signal:'phrase'}]);
      expect(wards.signals.ready(house,house.wards[0],visitor,now+5100)).toBe(false);
      house.lockdowns.delete(lamp.serial);
      expect(mask(visitor)).toBe(lamp.itemId);
      house.lockdowns.add(lamp.serial);
      const restored=new HouseRegistry().attachWorld(world);
      restored.restoreSnapshot(JSON.parse(JSON.stringify(houses.snapshot())));
      expect(restored.get(house.id).wards[0].trigger.value).toBe('światło nocy!');
    });

    it('requires distinct accounts and a fresh crossing after a circle has fired',()=>{
      const {client,host,wards,visitor,lamp,owner}=room({type:'circle',voices:2});
      client.state.accountName='OWNER';
      wards.tick();
      expect(wards.project(lamp,visitor)).toBe(lamp);
      client.state.accountName='visitor';
      wards.tick();wards.tick();
      expect(wards.project(lamp,visitor).itemId).toBe(0xa15);
      expect(wards.project(lamp,owner).itemId).toBe(0xa15);
      expect(wards.inspect(owner).activity).toHaveLength(2);
      expect(host.byOpcode(0x54).length).toBeGreaterThan(0);
    });

    it('filters a valid score, a pressure plate and a presence sensor independently',()=>{
      const {wards,world,visitor,lamp,change,bind,house}=room({type:'melody',value:'CEG'});
      const play=notes=>world.events.emit('instrument:played',{player:visitor,notes});
      play('CEA');
      expect(wards.project(lamp,visitor)).toBe(lamp);
      play('CEG');
      expect(wards.project(lamp,visitor).itemId).toBe(0xa15);
      bind({...change,trigger:{...change.trigger,type:'step'}});
      wards.tick();
      expect(wards.project(lamp,visitor)).toBe(lamp);
      visitor.x=lamp.x;
      wards.tick();
      expect(wards.project(lamp,visitor).itemId).toBe(0xa15);
      bind({...change,trigger:{...change.trigger,type:'entry'}});
      visitor.x++;
      wards.tick();
      expect(wards.project(lamp,visitor).itemId).toBe(0xa15);
      house.bans.add(visitor.serial);
      expect(wards.project(lamp,visitor)).toBe(lamp);
    });

    it.each(['vista','mirror','memory'])('shows only permitted art in a %s, updating or freezing it as appropriate',form=>{
      const {world,owner,lamp,bind,house,houses,change,wards,client}=room({type:'entry'});
      const centre=world.createItem({x:100,y:102,z:0,map:1,itemId:0xc37,name:'Private'});
      const exhibit=world.createItem({x:101,y:102,z:0,map:1,itemId:0x1224,hue:30});
      house.lockdowns.add(centre.serial);house.lockdowns.add(exhibit.serial);
      const frame={...change,trigger:null,form,exhibits:[centre.serial,exhibit.serial],camera:centre.serial,radiusTiles:1,
        frame:[[exhibit.serial,0,0,122,123]]};
      expect(()=>bind({...frame,camera:lamp.serial})).toThrow(/centre/);
      exhibit.z=20;
      expect(()=>bind(frame)).toThrow(/one floor/);
      exhibit.z=0;
      bind(frame);
      exhibit.hue=70;
      bind(...wards.inspect(owner).rules);
      wards.tick();
      const send=vi.fn();
      expect(wards.usePainting(client.state,lamp.serial,{send})).toBe(true);
      const gump=send.mock.calls[0][1];
      expect(JSON.stringify(gump)).not.toContain('Private');
      expect(gump.layout).toContain('tilepichue '+(form==='mirror'?176:220)+' 202 4644 '+(form==='memory'?30:70));
      const saved=new HouseRegistry().attachWorld(world);
      saved.restoreSnapshot(JSON.parse(JSON.stringify(houses.snapshot())));
      expect(saved.get(house.id).wards[0]).toEqual(house.wards[0]);
      house.lockdowns.delete(exhibit.serial);
      wards.paintingCooldown.delete(client.state);
      send.mock.calls[0][2]({buttonId:1});
      expect(send.mock.calls[1][1].layout).not.toContain('4644');
      house.lockdowns.delete(centre.serial);
      wards.paintingCooldown.delete(client.state);
      send.mock.calls[1][2]({buttonId:1});
      expect(send).toHaveBeenCalledTimes(2);
    });

    it('refreshes a standard live window only on change and closes it when the camera loses consent',()=>{
      const {world,house,bind,change,wards,client,lamp}=room({type:'entry'},true);
      client.state.nodeUOFeatures.set('effects.structured',1);
      const camera=world.createItem({x:100,y:102,z:0,map:1,itemId:0xc37,name:'Private'});
      house.tiles=[{x:100,y:102,z:0,g:1234,kind:'floor'},{x:99,y:102,z:0,g:1235,kind:'wall'},
        {x:100,y:103,z:0,g:1236,kind:'door'},{x:100,y:102,z:20,g:1237,kind:'floor'}];
      house.lockdowns.add(camera.serial);
      bind({...change,form:'vista',exhibits:[camera.serial],camera:camera.serial,radiusTiles:1,architecture:true,trigger:null});
      wards.tick();
      client.reset();
      wards.usePainting(client.state,lamp.serial,liveGumps);
      const shown=()=>client.messages.filter(m=>m.payload?.sceneCue).map(m=>m.payload.sceneCue);
      expect(shown().at(-1)?.kind).toBe('vista');
      expect(shown().at(-1)?.projection).toContainEqual([0,0,0xc37,0,2]);
      expect(shown().at(-1)?.projection.flat()).not.toContain(camera.serial);
      expect(shown().at(-1)?.projection.flat()).not.toContain(1236);
      expect(shown().at(-1)?.projection.flat()).not.toContain(1237);
      const session=wards.windows.get(client.state);
      expect(session.layout).toContain('1234 0');
      expect(session.layout).toContain('1235 0');
      expect(session.layout).not.toMatch(/1236|1237|Private/);
      const entry=session.entry;
      wards.tick();
      expect(session.entry).toBe(entry);
      camera.hue=33;
      wards.tick();
      expect(session.entry).not.toBe(entry);
      expect(session.layout).toContain('3127 33');
      expect(client.state.activeGumps.size).toBe(1);
      house.lockdowns.delete(camera.serial);
      wards.tick();
      expect(client.state.activeGumps.size).toBe(0);
      expect(wards.windows.has(client.state)).toBe(false);
      expect(shown().at(-1)).toMatchObject({kind:'dismiss',serial:lamp.serial});
    });

    it('changes seasonal garden art and lets an eligible ghost steward notify the owner once',()=>{
      const {ctx,visitor,owner,lamp,bind,change,wards,client}=room({type:'entry'});
      bind({...change,form:'garden',trigger:null});
      ctx.dayNight.season=0;
      wards.tick();expect(wards.project(lamp,visitor).itemId).toBe(0xc37);
      ctx.dayNight.season=3;
      client.reset();wards.tick();
      expect(client.items().map(i=>i.art)).toContain(0x17bd);
      bind({...change,form:'host',effect:'awaken',trigger:null,radius:5});
      wards.tick();
      const send=vi.fn(),notify=vi.spyOn(owner.client,'sendSystemMessage');
      const ghost=wards.views.get(client.state).get(lamp.serial).extra[0];
      expect(wards.useGuardian(client.state,ghost,{send})).toBe(true);
      send.mock.calls[0][2]({buttonId:1});
      send.mock.calls[0][2]({buttonId:1});
      expect(notify).toHaveBeenCalledTimes(1);
      expect(notify).toHaveBeenCalledWith(expect.stringContaining('Visitor'));
    });

    it.each(['phrase','melody','circle'])('operates a real house door on %s and reports only the gate status',type=>{
      const {ctx,visitor,owner,lamp,bind,world,house,change,wards,client}=room({type,value:type==='phrase'?'Lux':'CEG',voices:2});
      const api={world,templates,protocol,ctx,items:{},commands:{register:vi.fn(),unregister:vi.fn()}};
      const cleanup=registerDoor(api);
      try {
        const door=world.createItem({x:102,y:101,z:0,map:1,itemId:0x675,_customHouseId:house.id,
          movable:false,door:{closedId:0x675,openId:0x676,isOpen:false}});
        const rule={...change,form:type==='phrase'?'shelf':'lock',targets:[door.serial]};
        expect(()=>bind(rule)).toThrow(/door/);
        house.customItemSerials=[door.serial];
        expect(()=>bind(rule,rule)).toThrow(/only one/);
        house.friends.add(visitor.serial);
        bind(rule);
        refreshSurroundings(client.state);
        expect(wards.inspect(owner).doors[0].serial).toBe(door.serial);
        expect(wards.debug(null,visitor.serial).rules[0].active).toBe(false);
        expect(wards.project(door,visitor).itemId).toBe(type==='phrase'?0xa97:0x675);
        templates.useItem(world,door,visitor);
        expect(door.door.isOpen).toBe(false);
        if (type==='phrase') world.events.emit('speech',{speaker:visitor,type:0,text:'Lux'});
        else if (type==='melody') world.events.emit('instrument:played',{player:visitor,notes:'CEG'});
        else wards.tick();
        expect(door.door.isOpen).toBe(true);
        expect(JSON.stringify(door.door)).not.toContain('_closeTimer');
        const result=wards.debug(house.id,visitor.serial);
        expect(result.rules[0]).toMatchObject({active:true,signal:type});
        expect(JSON.stringify(result)).not.toMatch(/Lux|CEG/);
        templates.useItem(world,door,visitor);
        expect(door.door.isOpen).toBe(false);
        house.lockdowns.delete(lamp.serial);
        expect(wards.doorPermitted(door,visitor)).toBe(false);
        clearTimeout(door.door._closeTimer);
      } finally {cleanup();}
    });

    it('sends a classic gallery containing only pinned, explicitly approved art',()=>{
      const {bind,world,wards,client,visitor,change,house,lamp}=room({type:'entry'});
      const artwork=world.createItem({x:100,y:102,z:0,map:1,itemId:0x1224,hue:30,name:'Private data'});
      const frame={...change,trigger:undefined,form:'painting',exhibits:[artwork.serial]};
      expect(()=>bind(frame)).toThrow(/exhibits/);
      house.lockdowns.add(artwork.serial);
      bind(frame);
      wards.tick();
      const gumps={send:vi.fn()};
      expect(wards.project(lamp,visitor).itemId).toBe(19552);
      expect(wards.usePainting(client.state,lamp.serial,gumps)).toBe(true);
      expect(gumps.send).toHaveBeenCalledOnce();
      const page=gumps.send.mock.calls[0][1];
      expect(page.layout).toContain('tilepichue 58 60 4644 30');
      expect(JSON.stringify(page)).not.toContain('Private data');
      expect(()=>bind({...frame,exhibits:[lamp.serial]})).toThrow(/exhibits/);
      expect(()=>bind({...change,trigger:{...change.trigger,type:'melody',value:'ABC1'}})).toThrow(/notes/);
      expect(()=>bind({...change,trigger:{...change.trigger,seconds:3600}})).toThrow(/duration/);
      expect(()=>bind({...change,trigger:{...change.trigger,anchor:99999}})).toThrow(/sensor/);
    });
  });
  it('rejects unauthorized and stale edits and rolls back an invalid batch without mutating the old rules', () => {
    const { owner, visitor, lamp, rule, bind, wards, house } = fixture();
    const first = bind(rule);
    first.rules[0].enabled = false;
    expect(house.wards[0].enabled).toBe(true);
    expect(wards.inspect(visitor, house.id).rules).toEqual([]);
    house.coowners.add(visitor.serial);
    expect(() => wards.edit(visitor, { houseId: house.id, revision: 1, rules: [] })).toThrow(/owner/i);
    expect(() => wards.edit(owner, { houseId: house.id, revision: 0, rules: [] })).toThrow(/changed/i);
    expect(() => bind({ ...rule, enabled: false }, { ...rule, effect: 'change', form: 'statue', targets: [lamp.serial + 1] }))
      .toThrow(/locked down/i);
    expect(house.wardRevision).toBe(1);
    expect(house.wards).toHaveLength(1);
    expect(wards.active.has(house.id)).toBe(true);
    expect(() => bind(...Array(9).fill(rule))).toThrow(/eight/i);
    expect(bind({ ...rule, enabled: false }).revision).toBe(2);
    expect(wards.active.has(house.id)).toBe(false);
    expect(wards.concealed(house, visitor)).toBe(false);
  });

  it('allows only locked-down decorations on the correct foundation, including after a saved book is restored', () => {
    const { ctx, owner, visitor, lamp, house, houses, rule, bind, wards } = fixture();
    const change = { ...rule, effect: 'change', form: 'flowers', targets: [lamp.serial] };
    for (const patch of [
      { parent: owner.serial }, { visible: false }, { x: 120 }, { map: 2 },
      { multiId: 0x13ec }, { door: {} }, { container: true }, { gumpId: 0x3c },
    ]) {
      const previous = { ...lamp };
      Object.assign(lamp, patch);
      expect(() => bind(change), JSON.stringify(patch)).toThrow(/locked down/i);
      for (const field of Object.keys(patch)) lamp[field] = previous[field];
    }
    house.secures.add(lamp.serial);
    expect(() => bind(change)).toThrow(/locked down/i);
    house.secures.delete(lamp.serial);
    bind(change);
    expect(wards.project(lamp, visitor).itemId).toBe(0x0c37);
    house.lockdowns.delete(lamp.serial);
    expect(wards.project(lamp, visitor)).toBe(lamp);
    expect(wards.inspect(owner).decorations).toEqual([]);
    expect(() => bind(change)).toThrow(/locked down/i);
    const registry = new HouseRegistry().attachWorld(ctx.world);
    registry.restoreSnapshot(houses.snapshot());
    const loaded = new HouseWards({ ...ctx, houses: registry });
    expect(loaded.project(lamp, visitor)).toBe(lamp);
    expect(loaded.inspect(owner).rules[0].targets).toEqual([lamp.serial]);
    // Pause remains possible when a decoration is no longer available.
    expect(loaded.edit(owner, { houseId: house.id, revision: 1, rules: [{ ...change, enabled: false }] }).revision).toBe(2);
  });

  it('resolves invited lists against live guilds, selected friends, bans and co-ownership', () => {
    const { ctx, owner, visitor, rule, bind, wards, house } = fixture();
    const visible = () => !wards.concealed(house, visitor);
    bind({ ...rule, list: 'guild' });
    expect(visible()).toBe(false);
    ctx.guildRegistry.join(owner.serial, 'Librarians');
    ctx.guildRegistry.join(visitor.serial, 'Librarians');
    expect(visible()).toBe(true);
    house.bans.add(visitor.serial);
    expect(visible()).toBe(false);
    house.bans.delete(visitor.serial);
    ctx.guildRegistry.leave(visitor.serial);
    expect(visible()).toBe(false);
    const chosen = { ...rule, list: 'chosen', guests: [visitor.serial] };
    expect(() => bind(chosen)).toThrow(/friends/i);
    house.friends.add(visitor.serial);
    house.bans.add(visitor.serial);
    expect(() => bind(chosen)).toThrow(/friends/i);
    house.bans.delete(visitor.serial);
    bind({ ...chosen, guests: [] });
    expect(visible()).toBe(false);
    bind(chosen);
    expect(visible()).toBe(true);
    house.friends.delete(visitor.serial);
    expect(visible()).toBe(false);
    house.coowners.add(visitor.serial);
    bind({ ...rule, list: 'owners' });
    expect(visible()).toBe(true);
    expect(wards.concealed(house, owner)).toBe(false);
  });

  it('uses inclusive starts, exclusive ends and wrapping windows on the shard clock', () => {
    const { visitor, house, wards, rule, bind, hour } = fixture();
    bind({ ...rule, when: 'hours', start: 22, end: 3 });
    for (const [h, expected] of [[21.9, false], [22, true], [0, true], [2.9, true], [3, false]]) {
      hour(h);
      expect(!!wards.concealed(house, visitor)).toBe(expected);
    }
    for (const [when, start, end] of [['dawn', 5, 8], ['day', 6, 18], ['dusk', 17, 20], ['night', 18, 6]]) {
      expect(wardTime({ when }, start)).toBe(true);
      expect(wardTime({ when }, end)).toBe(false);
    }
    expect(() => bind({ ...rule, when: 'hours', start: 3, end: 3 })).toThrow(/hours/i);
  });
});

describe('house wards across visibility and replication', () => {
  it('streams the real foundation and revision to the owner, but a normal item and no design to an outsider', () => {
    const { ctx, owner, visitor, anchor, lamp, rule, bind } = fixture();
    bind(rule);
    const inside = connect(ctx, owner), outside = connect(ctx, visitor);
    refreshSurroundings(outside.state);
    refreshSurroundings(inside.state);
    expect(outside.items()).toEqual([{ type: 0, serial: anchor.serial, art: 0x0c9e, hue: rule.hue }]);
    expect(outside.removed()).toContain(lamp.serial);
    expect(outside.byOpcode(0xbf)).toHaveLength(0);
    expect(handleHouseDesignRequest(outside.state, anchor.serial)).toBe(false);
    expect(outside.byOpcode(0xd8)).toHaveLength(0);
    expect(inside.items()).toContainEqual({ type: 2, serial: anchor.serial, art: 0x13ec, hue: 0 });
    expect(inside.items()).toContainEqual({ type: 0, serial: lamp.serial, art: 0x0b20, hue: 77 });
    const revisions = inside.byOpcode(0xbf).filter(p => p.readUInt16BE(3) === 0x1d);
    expect(revisions).toHaveLength(1);
    expect(revisions[0].readUInt32BE(9)).toBe(42);
    expect(handleHouseDesignRequest(inside.state, anchor.serial)).toBe(true);
    expect(inside.byOpcode(0xd8)).toHaveLength(1);
    expect(anchor.multiId).toBe(0x13ec);
    expect(lamp.itemId).toBe(0x0b20);
  });

  it('applies the same veil to progressive baselines, full snapshots, deltas and unmasking at dawn', () => {
    const { ctx, hour, visitor, anchor, lamp, rule, bind, wards } = fixture();
    bind(rule);
    const client = connect(ctx, visitor, true);
    refreshSurroundings(client.state);
    client.reset();
    wards.tick(1000);
    expect(client.items().filter(row => row.serial === anchor.serial).length).toBeLessThanOrEqual(1);
    const facade = client.items().filter(row => row.serial !== anchor.serial);
    expect(facade).toHaveLength(4);
    for (const snapshot of [sendNodeUOProgressiveSnapshot, sendNodeUOWorldSnapshot]) {
      client.reset();
      snapshot(client.state);
      const rows = client.entities();
      expect(rows.find(row => row.serial === anchor.serial)?.components.appearance).toMatchObject({
        artId: 0x0c9e, hue: rule.hue,
      });
      expect(rows.some(row => row.serial === lamp.serial)).toBe(false);
    }
    const { baseline, finalSequence } = client.state._nodeUOWorld;
    handleNodeUOJsonMessage(client.state, {
      feature: 'world.components', kind: NodeUOJsonKind.Ack, payload: { baseline }, ack: finalSequence,
    });
    client.reset();
    expect(trySendNodeUOEntityDelta(client.state, lamp.serial, NodeUOWorldField.Appearance)).toBe(false);
    expect(trySendNodeUOEntityDelta(client.state, anchor.serial, NodeUOWorldField.Appearance)).toBe(true);
    expect(client.entities()[0].components.appearance.artId).toBe(0x0c9e);
    client.reset();
    hour(6);
    wards.tick(2000);
    expect(client.removed()).toEqual(expect.arrayContaining(facade.map(row => row.serial)));
    expect(client.items().map(row => row.art)).toEqual(expect.arrayContaining([0x13ec, 0x0b20]));
    expect(client.byOpcode(0xbf)).toHaveLength(1);
    expect(trySendNodeUOEntityDelta(client.state, lamp.serial, NodeUOWorldField.Appearance)).toBe(true);
    expect(client.entities()[0].components.appearance).toMatchObject({ artId: 0x0b20, hue: 77 });
    expect(wards.views.has(client.state)).toBe(false);
  });

  it('sends an awakening cue only for the visible actor, never the source or a private ward', () => {
    const { ctx, visitor, owner, lamp, rule, bind, wards } = fixture();
    const visitorView = connect(ctx, visitor, true);
    const ownerView = connect(ctx, owner, true);
    const effects = view => view.messages.filter(row => row.feature === 'effects.structured');
    for (const view of [visitorView, ownerView]) {
      view.state.nodeUOFeatures.set('effects.structured', 1);
      refreshSurroundings(view.state);
      view.reset();
    }
    bind({ ...rule, effect: 'awaken', form: 'stag', targets: [lamp.serial], radius: 2 });
    wards.tick(1000);
    const serial = visitorView.byOpcode(0x78)[0].readUInt32BE(3);
    expect(effects(visitorView)).toHaveLength(1);
    expect(effects(visitorView)[0].payload.sceneCue).toEqual({ kind: 'awaken', serial, map: visitor.map });
    expect(JSON.stringify(effects(visitorView))).not.toContain(String(lamp.serial));
    expect(JSON.stringify(effects(visitorView))).not.toContain(rule.name);
    expect(effects(ownerView)).toHaveLength(0);
    wards.tick(8000);
    expect(effects(visitorView)).toHaveLength(1);
    visitor.x = 104;
    wards.tick(9000);
    expect(visitorView.removed()).toContain(serial);
    visitorView.state.nodeUOFeatures.delete('effects.structured');
    visitor.x = 102;
    wards.tick(10000);
    expect(visitorView.byOpcode(0x78)).toHaveLength(2);
    expect(effects(visitorView)).toHaveLength(1);
  });

  it('removes a guardian when leaving its radius, keeps serials virtual and restores the original decoration', () => {
    const { ctx, world, visitor, lamp, rule, bind, wards } = fixture();
    bind({ ...rule, effect: 'awaken', form: 'stag', targets: [lamp.serial], radius: 2, greeting: 'Hello' });
    const client = connect(ctx, visitor);
    refreshSurroundings(client.state);
    client.reset();
    wards.tick(1000);
    const incoming = client.byOpcode(0x78)[0];
    const serial = incoming.readUInt32BE(3);
    expect(incoming.readUInt16BE(7)).toBe(0xea);
    expect(world.mobiles.has(serial)).toBe(false);
    expect(client.removed()).toContain(lamp.serial);
    expect(client.byOpcode(0xae)).toHaveLength(1);
    client.reset();
    wards.tick(2000);
    expect(client.packets).toHaveLength(0);
    visitor.x = 104;
    wards.tick(3000);
    expect(client.removed()).toContain(serial);
    expect(client.items().map(row => row.art)).toContain(lamp.itemId);
    visitor.x = 102;
    wards.tick(4000);
    expect(client.byOpcode(0x78)[0].readUInt32BE(3)).toBe(serial);
    visitor.x = 900;
    refreshSurroundings(client.state);
    client.reset();
    wards.tick(5000);
    expect(client.removed()).toContain(serial);
    expect(client.items()).toEqual([]);
    expect(wards.views.has(client.state)).toBe(false);
  });

  it('restores valid wards independently and clears them for both viewers on ownership transfer', () => {
    const { ctx, hour, world, owner, visitor, lamp, house, houses, rule, bind } = fixture();
    bind({
      ...rule, effect: 'change', form: 'crystal', when: 'hours', start: 22, end: 2,
      targets: [lamp.serial],
    });
    const snapshot = JSON.parse(JSON.stringify(houses.snapshot()));
    snapshot.houses[0].wards.unshift({ effect: 'invalid' });
    const restored = new HouseRegistry().attachWorld(world);
    expect(restored.restoreSnapshot(snapshot)).toBe(1);
    const home = restored.get(house.id);
    const wards = new HouseWards({ ...ctx, houses: restored });
    const context = { ...ctx, houses: restored, wards };
    const client = connect(context, visitor, true);
    const original = connect(context, owner);
    expect(home.wards).toHaveLength(1);
    expect(home.wardRevision).toBe(1);
    hour(22);
    refreshSurroundings(client.state);
    refreshSurroundings(original.state);
    wards.tick(1000);
    expect(original.items().find(row => row.serial === lamp.serial).art).toBe(lamp.itemId);
    expect(client.items().find(row => row.serial === lamp.serial).art).toBe(0x0e2d);
    hour(1);
    sendNodeUOWorldSnapshot(client.state);
    const masked = client.entities().find(row => row.serial === lamp.serial);
    expect(masked.components.appearance).toEqual({ artId: 0x0e2d, hue: rule.hue, amount: 1 });
    expect(restored.transferOwnership(home, visitor)).toBe(true);
    client.reset();
    wards.tick(2000);
    expect(home.wards).toEqual([]);
    expect(home.wardRevision).toBe(2);
    expect(wards.active.size).toBe(0);
    expect(wards.inspect(owner).houses).toEqual([]);
    expect(wards.inspect(visitor).rules).toEqual([]);
    expect(() => wards.edit(owner, { houseId: home.id, revision: 2, rules: [rule] })).toThrow(/owner/i);
    expect(client.items().find(row => row.serial === lamp.serial).art).toBe(lamp.itemId);
    sendNodeUOWorldSnapshot(client.state);
    expect(client.entities().find(row => row.serial === lamp.serial).components.appearance.artId).toBe(lamp.itemId);
    expect(wards.views.has(client.state)).toBe(false);
  });

  it('re-evaluates house access and disposes synthetic scenery when a house is removed', () => {
    const { ctx, visitor, anchor, house, houses, wards, rule, bind } = fixture();
    bind(rule);
    const client = connect(ctx, visitor);
    refreshSurroundings(client.state);
    wards.tick(1000);
    house.friends.add(visitor.serial);
    client.reset();
    wards.tick(2000);
    expect(client.items().find(row => row.serial === anchor.serial).type).toBe(2);
    expect(client.byOpcode(0xbf)).toHaveLength(1);
    house.friends.delete(visitor.serial);
    client.reset();
    wards.tick(3000);
    const scenery = client.items().filter(row => row.serial !== anchor.serial);
    expect(scenery).toHaveLength(4);
    expect(scenery.every(row => !ctx.world.items.has(row.serial))).toBe(true);
    expect(houses.remove(house.id)).toBe(true);
    client.reset();
    wards.tick(4000);
    expect(client.removed()).toEqual(expect.arrayContaining(scenery.map(row => row.serial)));
    expect(wards.views.has(client.state)).toBe(false);
    client.reset();
    wards.tick(5000);
    expect(client.packets).toHaveLength(0);
  });

  it('restores an initial projected packet if the clock changes before the first ward tick', () => {
    const { ctx, visitor, anchor, lamp, rule, bind, wards, hour } = fixture();
    bind(rule);
    const client = connect(ctx, visitor);
    refreshSurroundings(client.state);
    expect(client.items()[0].art).toBe(0x0c9e);
    client.reset();
    hour(6);
    wards.tick(1000);
    expect(client.items().map(row => row.serial)).toEqual(expect.arrayContaining([anchor.serial, lamp.serial]));
    expect(client.byOpcode(0xbf)).toHaveLength(1);
  });

  it('removes a projected NodeUO delta if its rule is switched off before the next tick', () => {
    const { ctx, visitor, lamp, rule, bind, wards } = fixture();
    const client = connect(ctx, visitor, true);
    refreshSurroundings(client.state);
    sendNodeUOWorldSnapshot(client.state);
    const { baseline, finalSequence } = client.state._nodeUOWorld;
    handleNodeUOJsonMessage(client.state, {
      feature: 'world.components', kind: NodeUOJsonKind.Ack, payload: { baseline }, ack: finalSequence,
    });
    client.reset();
    bind({ ...rule, effect: 'change', form: 'candles', targets: [lamp.serial] });
    expect(trySendNodeUOEntityDelta(client.state, lamp.serial, NodeUOWorldField.Appearance)).toBe(true);
    expect(client.entities()[0].components.appearance.artId).toBe(0xb1a);
    client.reset();
    bind();
    wards.tick(1000);
    expect(client.items().find(row => row.serial === lamp.serial)?.art).toBe(lamp.itemId);
  });

  it('suppresses real tooltips for projected or hidden items on both channels until the veil lifts', async () => {
    const { ctx, hour, visitor, lamp, anchor, rule, bind, wards } = fixture();
    bind(rule);
    ctx.propertyProvider = () => ({ entries: [{ cliloc: 1042971, args: 'private decoration' }] });
    const client = connect(ctx, visitor, true);
    refreshSurroundings(client.state);
    const query = async id => {
      const request = Buffer.alloc(11);
      request[0] = 0xd6;
      request.writeUInt16BE(request.length, 1);
      request.writeUInt32BE(anchor.serial, 3);
      request.writeUInt32BE(lamp.serial, 7);
      handleOPLRequest(client.state, request);
      handleNodeUOJsonMessage(client.state, {
        id, feature: 'properties.structured', kind: NodeUOJsonKind.Request,
        payload: { serials: [anchor.serial, lamp.serial] },
      });
      await new Promise(resolve => setImmediate(resolve));
      return client.messages.find(m => m.replyTo === id)?.payload?.results;
    };
    expect((await query('masked')).map(p => p.ok)).toEqual([false, false]);
    expect(client.byOpcode(0xd6)).toHaveLength(0);
    hour(6);
    wards.tick();
    expect((await query('real')).map(p => p.ok)).toEqual([true, true]);
    expect(client.byOpcode(0xd6)).toHaveLength(2);
  });
});

describe('house guardian trials', () => {
  function academy(voices = 1) {
    const f = fixture();
    const { ctx, lamp, rule, bind, wards } = f;
    const trial = { question:'Which word returns to you?', choices:['Wind','Echo','Cloud'],
      correct:1, voices, success:'Beacon earned', failure:'Listen again' };
    const guardian = { ...rule, effect:'awaken', audience:'everyone', form:'stag', targets:[lamp.serial], radius:6, trial };
    const reward = { ...rule, effect:'change', audience:'everyone', form:'lantern', targets:[lamp.serial], after:1 };
    bind(guardian,reward);
    const handlers = buildHandlers();
    function offer(mob, modern = false) {
      mob.hp = mob.mana = mob.manaMax = 20;
      const client = connect(ctx,mob,modern);
      client.state.account = { username:mob.name };
      refreshSurroundings(client.state);
      client.reset();
      wards.tick();
      const click = Buffer.alloc(5);
      click[0] = 6;
      client.byOpcode(0x78)[0].copy(click,1,3,7);
      handlers[6](client.state,click);
      const gump = client.byOpcode(0xb0)[0];
      expect(gump).toBeDefined();
      const answer = (id=2) => {
        const reply = Buffer.alloc(23);
        reply[0] = 0xb1;
        reply.writeUInt16BE(reply.length,1);
        gump.copy(reply,3,3,11);
        reply.writeUInt32BE(id,11);
        handlers[0xb1](client.state,reply);
      };
      return { answer, client, clickAgain: () => handlers[6](client.state,click) };
    }
    return { ...f, guardian, reward, trial, offer };
  }

  it('uses 0x06 and an ordinary 0xB0/0xB1, charges once, persists a private seal and resets on transfer', () => {
    const { visitor, owner, house, houses, lamp, offer, wards } = academy();
    const { answer, client } = offer(visitor);
    answer();
    answer();
    expect(visitor.mana).toBe(15);
    expect(client.messages).toEqual([]);
    expect(client.byOpcode(0xa2)).toHaveLength(1);
    expect(house.wardSeals.get(visitor.serial)).toBe(1);
    wards.tick();
    expect(client.items().map(i=>i.art)).toContain(0xa15);
    expect(wards.project(lamp,owner)).toBeNull();
    houses.restoreSnapshot(JSON.parse(JSON.stringify(houses.snapshot())));
    expect(wards.project(lamp,visitor).itemId).toBe(0xa15);
    const restored = houses.get(house.id);
    houses.transferOwnership(restored,visitor);
    expect(restored.wardSeals.size).toBe(0);
    expect(wards.project(lamp,visitor)).toBe(lamp);
  });

  it('waits for two distinct accounts and grants seals to a mixed classic and modern circle', () => {
    const { visitor, owner, house, offer } = academy(2);
    offer(visitor).answer();
    expect(visitor.mana).toBe(20);
    offer(owner,true).answer();
    expect([visitor.mana,owner.mana]).toEqual([15,15]);
    expect(house.wardSeals.size).toBe(2);
  });

  it('withdraws immediately on a second double click and ignores the earlier answer on replay', () => {
    const { visitor, owner, house, offer } = academy(2);
    const { answer, clickAgain } = offer(visitor);
    answer();
    clickAgain();
    answer();
    offer(owner,true).answer();
    expect([visitor.mana,owner.mana]).toEqual([20,20]);
    expect(house.wardSeals.size).toBe(0);
  });

  it.each(['ban','movement','logout','mana','same account','wrong answer','rebind','release'])(
    'does not charge anyone after %s invalidates the circle', reason => {
      const { visitor, owner, house, offer, guardian, reward, bind, lamp } = academy(2);
      const { client, answer } = offer(visitor);
      answer(reason==='wrong answer'?1:2);
      const other = offer(owner);
      if (reason==='ban') house.bans.add(visitor.serial);
      if (reason==='movement') visitor.x+=3;
      if (reason==='logout') client.state._closed=true;
      if (reason==='mana') visitor.mana=2;
      if (reason==='same account') other.client.state.account.username=visitor.name.toUpperCase();
      if (reason==='rebind') bind({...guardian,name:'New trial'},reward);
      if (reason==='release') house.lockdowns.delete(lamp.serial);
      const oldMana = visitor.mana;
      other.answer();
      expect([visitor.mana,owner.mana]).toEqual([oldMana,20]);
      expect(house.wardSeals.size).toBe(0);
    });

  it('rejects invalid roles, duplicate choices and broken links without replacing the live rules', () => {
    const { guardian, reward, trial, bind, house } = academy();
    expect(()=>bind(reward,guardian)).toThrow(/earlier/);
    expect(()=>bind({...guardian,trial:{...trial,voices:5}})).toThrow(/voices/);
    expect(()=>bind({...guardian,trial:{...trial,choices:['A','a','B']}})).toThrow(/answers/);
    expect(()=>bind({...reward,after:0,trial})).toThrow(/awakened/);
    expect(house.wardRevision).toBe(1);
  });

  describe('sealed passage',()=>{
    let previous;
    afterEach(()=>{
      if (previous) registerItemScript(previous);
      else unregisterItemScript('spell-schema-codex');
      setRuntimeSolidAt(null);
      vi.restoreAllMocks();
    });
    function gallery(modern=false) {
      previous=getItemScript('spell-schema-codex');
      const f=academy();
      const {visitor,ctx,world,house,wards,bind,guardian,lamp,offer}=f;
      vi.spyOn(landProvider,'landAt').mockReturnValue({tileId:3,z:0});
      vi.spyOn(landProvider,'staticsAt').mockReturnValue([]);
      ctx.regions={allowGate:()=>true};
      ctx.game=createScriptGameApi({world,protocol,handlers:{refreshSurroundings}});
      registerItemScript(buildSpellSchemaCodexScript(ctx));
      const anchor=world.createItem({x:101,y:103,map:1,z:0,itemId:0xb20,movable:false});
      house.lockdowns.add(anchor.serial);
      house.friends.add(visitor.serial);
      visitor.stam=50;
      visitor.str=70;
      const guide={...guardian,trial:undefined,after:1,passage:anchor.serial};
      bind(guardian,guide);
      const {client,answer,clickAgain}=offer(visitor,modern);
      answer();
      expect(house.wardSeals.get(visitor.serial)).toBe(1);
      client.reset();
      wards.trials.cooldowns.delete(visitor);
      wards.tick();
      expect(wards.match(lamp,visitor,wards.hour())?.rule.passage).toBe(anchor.serial);
      clickAgain();
      const gump=client.byOpcode(0xb0)[0];
      expect(gump).toBeDefined();
      const confirm=(button=1)=>{
        const reply=Buffer.alloc(23);
        reply[0]=0xb1;
        reply.writeUInt16BE(reply.length,1);
        gump.copy(reply,3,3,11);
        reply.writeUInt32BE(button,11);
        buildHandlers()[0xb1](client.state,reply);
      };
      return {...f,confirm,anchor,guide,client};
    }

    it('sends the visible moon gate only, with no route, seal, visitor or destination', () => {
      const { visitor, house, anchor, bind, wards, lamp, guide, client } = gallery(true);
      const sunrise = (Math.ceil(Date.now() / 7200000) * 8 + 5) * 900000;
      vi.spyOn(Date, 'now').mockReturnValue(sunrise - 100);
      client.state.nodeUOFeatures.set('effects.structured', 1);
      client.reset();
      bind({ ...guide, form: 'moongate', effect: 'change', after: 0, when: 'full', passage: anchor.serial });
      wards.tick();
      const cues = () => client.messages.filter(row => row.feature === 'effects.structured');
      expect(cues()).toHaveLength(1);
      expect(cues()[0].payload.sceneCue).toEqual({ kind: 'portal', serial: lamp.serial, map: visitor.map });
      expect(JSON.stringify(cues())).not.toContain(String(anchor.serial));
      house.friends.delete(visitor.serial);
      wards.tick();
      expect(client.removed()).toContain(lamp.serial);
      expect(wards.project(lamp, visitor)).toBe(lamp);
      expect(cues()).toHaveLength(1);
    });

    it.each([true,false])('allows a gate only during full moon and verifies the phase again on travel (%s)',stillFull=>{
      const {visitor,anchor,bind,wards,lamp,guide,client}=gallery(stillFull);
      if(stillFull)client.state.nodeUOFeatures.set('effects.structured',1);
      const sunrise=(Math.ceil(Date.now()/7200000)*8+5)*900000;
      const clock=vi.spyOn(Date,'now').mockReturnValue(sunrise-100);
      const rule={...guide,form:'moongate',effect:'change',after:0,when:'full',passage:anchor.serial};
      expect(()=>bind({...rule,when:'day'})).toThrow(/full moon/);
      bind(rule);
      wards.tick();
      const send=vi.fn(()=>42);
      expect(wards.project(lamp,visitor).itemId).toBe(0xf6c);
      expect(wards.usePainting(client.state,lamp.serial,{send})).toBe(true);
      if(stillFull){
        const cues=client.messages.filter(m=>m.payload?.sceneCue?.projection);
        expect(cues).toHaveLength(1);
        expect(cues[0].payload.sceneCue.projection.flat()).not.toContain(anchor.serial);
      }
      expect(send).toHaveBeenCalledOnce();
      if (!stillFull) clock.mockReturnValue(sunrise+100);
      send.mock.calls[0][2]({buttonId:1});
      expect(visitor.y).toBe(stillFull?103:100);
      if(stillFull)expect(client.messages.some(m=>m.payload?.sceneCue?.kind==='end-preview')).toBe(true);
    });

    it.each([false,true])('moves the friend only after confirmation and preserves the same lane (modern %s)',modern=>{
      const {confirm,client,visitor,house,houses,anchor}=gallery(modern);
      expect(visitor.y).toBe(100);
      confirm();confirm();
      expect(visitor).toMatchObject({x:102,y:103,z:0,map:1,mana:15});
      expect(client.byOpcode(0x20).length).toBeGreaterThan(0);
      houses.restoreSnapshot(JSON.parse(JSON.stringify(houses.snapshot())));
      expect(houses.get(house.id).wards[1].passage).toBe(anchor.serial);
    });

    it.each(['cancel','seal','friend','owner','ban','move','edit','unlocked','shift','door','trap','wall','occupied',
      'frozen','cursor','criminal','sigil','combat','region','unloaded','clock'])('refuses %s after opening',reason=>{
      const {visitor,confirm,anchor,world,house,client,ctx,houses,owner,hour}=gallery();
      if(reason==='seal') house.wardSeals.clear();
      if(reason==='friend') house.friends.clear();
      if(reason==='owner') houses.transferOwnership(house,visitor);
      if(reason==='ban') house.bans.add(visitor.serial);
      if(reason==='move') visitor.x--;
      if(reason==='edit') house.editing={};
      if(reason==='unlocked') house.lockdowns.delete(anchor.serial);
      if(reason==='shift') anchor.y--;
      if(reason==='door') world.createItem({map:1,x:102,y:101,z:0,itemId:0x675,door:{isOpen:false}});
      if(reason==='trap') world.createItem({map:1,x:102,y:101,z:0,itemId:0x12,visible:false,script:'pressure-plate'});
      if(reason==='wall') setRuntimeSolidAt((_m,x,y)=>x===102&&y===101?[{z:0,solid:true,height:20}]:[]);
      if(reason==='occupied') world.createMobile({map:1,x:102,y:103,z:0,name:'Guest'});
      if(reason==='frozen') visitor.frozen=true;
      if(reason==='cursor') client.state.heldItem={};
      if(reason==='criminal') visitor.criminalUntil=Date.now()+5000;
      if(reason==='sigil') ctx.systems={sigils:{isSigilCarrier:serial=>serial===visitor.serial}};
      if(reason==='combat') visitor._inCombatUntil=Date.now()+5000;
      if(reason==='region') ctx.regions.allowGate=(_m,_x,y)=>y!==102;
      if(reason==='unloaded') landProvider.landAt.mockReturnValue(null);
      if(reason==='clock') hour(12);
      confirm(reason==='cancel'?0:1);
      expect(visitor.y).toBe(100);
      expect(owner.y).toBe(100);
    });

    it('does not bind invalid endpoints or unsealed guides',()=>{
      const {guide,guardian,anchor,lamp,bind}=gallery();
      expect(()=>bind(guardian,{...guide,after:0})).toThrow(/seal/);
      expect(()=>bind(guardian,{...guide,trial:guardian.trial})).toThrow(/guide/);
      expect(()=>bind(guardian,{...guide,passage:lamp.serial})).toThrow(/separate/);
      anchor.x++;
      expect(()=>bind(guardian,guide)).toThrow(/Align/);
      anchor.x--;anchor.z=20;
      expect(()=>bind(guardian,guide)).toThrow(/Align/);
    });
  });
});
