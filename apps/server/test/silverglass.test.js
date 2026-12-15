import { afterEach, describe, expect, it, vi } from 'vitest';
import { containerContentUpdate, graphicalEffect, removeEntity } from '@uo/protocol';
import { World } from '../src/world/world.js';
import { createItem, destroyItem, setItemParent } from '../src/world/items.js';
import { snapshotWorld, restoreWorld } from '../src/world/persistence.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import { createWorldQueryApi } from '../src/world/query-api.js';
import { createWorldOpsApi } from '../src/world/ops-api.js';
import { extendTargeting } from '../src/world/targeting.js';
import * as auctionHouse from '../src/systems/economy/auction-house.js';
import registerAuction from '../../scripts/src/commands/economy/auction.js';
import register from '../../scripts/src/commands/system/photography.js';
import { develop, PLATE_ID } from '../../scripts/src/commands/system/_silverglass.js';

const pos = {x:128,y:111,z:0,map:1};
function player(world,name) {
  const mob = world.createMobile({...pos,body:400,name,hue:0x8402});
  mob.isPlayer=true;
  const pack = createItem(world,{...pos,parent:mob.serial,layer:21,itemId:0xe75,gumpId:0x3c});
  const scroll = createItem(world,{...pos,parent:pack.serial,definitionId:'blank-scroll',itemId:0xe34,amount:2});
  createItem(world,{...pos,parent:pack.serial,itemId:0xeed,amount:350});
  createItem(world,{...pos,parent:mob.serial,layer:20,itemId:0x1515,hue:13,name:'Private cloak name'});
  return {mob,pack,scroll};
}

function studio(world) {
  const commands = new Map(), scripts = new Map();
  const api = {
    world,systems:{auctionHouse},query:createWorldQueryApi(world),ops:createWorldOpsApi(world),
    protocol:{containerContentUpdate,removeEntity,graphicalEffect},items:{createItem,destroyItem,setItemParent},
    targeting:{request:vi.fn()},gumps:{send:vi.fn()},
    itemScripts:{register:s=>scripts.set(s.name,s),unregister:name=>scripts.delete(name)},
    commands:{register:c=>commands.set(c.name,c),unregister:name=>commands.delete(name)},
    tileData:{table:()=>({statics:{[0x1515]:{animId:539}},land:[{name:'forest grass'},{name:'water'}]})},
    landProvider:{landAt:(_,x)=>({tileId:Number(x>128),z:0})},
  };
  extendTargeting(api.targeting,{world});
  api.game = createScriptGameApi(api);
  for (const mob of world.mobiles.values()) mob.client={mobile:mob,send:vi.fn(),sendSystemMessage:vi.fn()};
  registerAuction(api);
  const close=register(api);
  const run = (sender,name,...args) => commands.get(name).run({sender,state:sender.client,args},args);
  const pick = target => api.targeting.request.mock.lastCall[1]({serial:target.serial});
  const invite = async (actor,other) => {
    const response=run(actor,'photo','invite');
    pick(other);
    await response;
    const message=api.gumps.send.mock.lastCall;
    expect(message[0]).toBe(other.client);
    return id=>message[2]({buttonId:id});
  };
  const photos = ()=>[...world.items.values()].filter(item=>item.photograph);
  const use = (actor,item)=>scripts.get(item.script).onUse(world,item,actor);
  return {api,run,close,photos,invite,pick,use};
}

function setup() {
  const world = new World();
  return {world,first:player(world,'Selene'),second:player(world,'Aster'),...studio(world)};
}

afterEach(()=>vi.useRealTimers());
describe('Silverglass photography',()=>{
  it('uses a single consent, records only art, and sends a complete standard UO gump',async ()=>{
    const {api,first,second,invite,photos}=setup();
    const reply=await invite(first.mob,second.mob);
    expect(photos()).toHaveLength(0);
    reply(1);
    reply(1);
    expect(first.scroll.amount).toBe(1);
    expect(photos()).toHaveLength(1);
    const item=photos()[0];
    expect(item.photograph).toEqual({version:1,subject:'Aster',date:expect.any(String),plates:[[12,1026],[50539,13]]});
    expect(item.stackable).toBe(false);
    const [state,frame]=api.gumps.send.mock.lastCall;
    expect(state).toBe(first.mob.client);
    expect(frame.gumpId).toBe(PLATE_ID);
    expect(frame.layout).toContain('{ gumppic 42 69 50539 hue=13 }');
  });

  it.each(['decline','expire','hide','move','logout','lost paper','cancel'])('never charges on %s',async failure=>{
    vi.useFakeTimers();
    const {run,first,second,invite,photos}=setup();
    const reply=await invite(first.mob,second.mob);
    if (failure==='expire') vi.advanceTimersByTime(25001);
    if (failure==='hide') second.mob.hidden=true;
    if (failure==='move') second.mob.x++;
    if (failure==='logout') second.mob.client._closed=true;
    if (failure==='lost paper') first.scroll.movable=false;
    if (failure==='cancel') run(first.mob,'photo','stop');
    reply(failure==='decline'?0:1);
    reply(1);
    expect(first.scroll.amount).toBe(2);
    expect(photos()).toHaveLength(0);
  });

  it('captures terrain without mobiles, owner, houses, coordinates or hidden scene data',()=>{
    const {run,first,photos}=setup();
    run(first.mob,'photo','landscape');
    const picture=photos()[0].photograph;
    expect(picture).toEqual({version:1,date:expect.any(String),subject:'Meadow',
      tiles:Array(5).fill([0x177d,0x177d,0x177d,0x1796,0x1796]).flat()});
    expect(develop(picture).layout.match(/tilepic/g)).toHaveLength(31);
    picture.tiles[3]='1 } { button 0 0';
    expect(develop(picture)).toBeNull();
  });

  it('samples a bounded, relative six-second echo and releases its timer',()=>{
    vi.useFakeTimers();
    const {run,first,photos,close}=setup();
    run(first.mob,'echoes');
    first.mob.x++;
    vi.advanceTimersByTime(5999);
    expect(photos()).toHaveLength(0);
    vi.advanceTimersByTime(1);
    const echo=photos()[0].photograph;
    expect(echo.steps).toEqual([[0,0],...Array(24).fill([1,0])]);
    expect(develop(echo).layout).toContain('{ text 368 242 70 6 }');
    run(first.mob,'photo','echo');
    close();
    vi.advanceTimersByTime(7000);
    expect(photos()).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['dead','facet','teleport','stop'])('aborts recording on %s',mode=>{
    vi.useFakeTimers();
    const {run,first,photos}=setup();
    run(first.mob,'photo','echo');
    if (mode==='dead') first.mob.hp=0;
    if (mode==='facet') first.mob.map=4;
    if (mode==='teleport') first.mob.x+=12;
    if (mode==='stop') run(first.mob,'photo','stop');
    vi.advanceTimersByTime(7000);
    expect(photos()).toHaveLength(0);
    expect(first.scroll.amount).toBe(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('records only the actor’s deeds and replays private standard effects on site',()=>{
    vi.useFakeTimers();
    const {api,world,run,first,second,photos,use}=setup();
    run(first.mob,'photo','echo');
    vi.advanceTimersByTime(250);
    first.mob.x++;
    world.events.emit('instrument:played',{player:second.mob,notes:'private'});
    world.events.emit('schema:cast',{player:first.mob,spellId:61001});
    world.events.emit('spell:resolved',{player:first.mob,spellId:61001});
    vi.advanceTimersByTime(750);
    world.events.emit('combat:damage',{attacker:first.mob,victim:second.mob,amount:42});
    world.events.emit('craft:completed',{player:first.mob,result:{ok:false}});
    vi.advanceTimersByTime(5000);
    const plate=photos()[0];
    expect(plate.photograph.scene.events).toEqual([[1,'spell'],[4,'strike']]);
    expect(JSON.stringify(plate.photograph)).not.toContain('Aster');
    expect(JSON.stringify(plate.photograph)).not.toContain('private');
    const reply=api.gumps.send.mock.lastCall[2];
    const state=first.mob.client;
    state.send.mockClear();
    first.mob.x+=7;
    reply({buttonId:1});
    expect(state.send).not.toHaveBeenCalled();
    first.mob.x-=7;
    use(first.mob,plate);
    api.gumps.send.mock.lastCall[2]({buttonId:1});
    vi.advanceTimersByTime(1500);
    expect(state.send.mock.calls.some(([packet])=>packet[0]===0x70)).toBe(true);
    expect(second.mob.client.send).not.toHaveBeenCalled();
    expect(world.mobiles.size).toBe(2);
    setItemParent(world,plate,second.pack.serial);
    const count=state.send.mock.calls.length;
    vi.advanceTimersByTime(500);
    expect(state.send.mock.calls.length).toBe(count);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('replays a saved echo using a single negotiated mod message and consumes no extra paper',()=>{
    vi.useFakeTimers();
    const {world,run,first,photos}=setup();
    run(first.mob,'echoes');
    for(let i=0;i<20;i++) {
      world.events.emit('instrument:played',{player:first.mob});
      vi.advanceTimersByTime(250);
    }
    vi.advanceTimersByTime(1000);
    const restored=new World();
    restoreWorld(restored,JSON.parse(JSON.stringify(snapshotWorld(world))));
    const s=studio(restored), owner=restored.mobiles.get(first.mob.serial);
    const plate=restored.items.get(photos()[0].serial);
    s.api.nodeUO={send:vi.fn(()=>true)};
    owner.client.supportsNodeUO=key=>key==='mods.channels';
    s.use(owner,plate);
    const reply=s.api.gumps.send.mock.lastCall[2];
    reply({buttonId:1}); reply({buttonId:1});
    expect(s.api.nodeUO.send).toHaveBeenCalledTimes(1);
    const clip=s.api.nodeUO.send.mock.lastCall[1];
    expect(clip.namespace).toBe('nodeuo.silverglass');
    expect(clip.payload.origin).toEqual([1,128,111,0]);
    expect(clip.payload.events.length).toBe(12);
    expect(clip.payload.poses).toHaveLength(25);
    expect(clip.payload.outfit).toEqual([[20,0x1515,13]]);
    expect(restored.items.get(first.scroll.serial).amount).toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('sells through an auction, persists and opens only in the current owner’s pack',()=>{
    const {world,first,second,run,photos,pick}=setup();
    run(first.mob,'photo','self');
    const plate=photos()[0];
    run(first.mob,'auction','sell','55');
    pick(plate);
    expect(auctionHouse.lotById(world,1).item.photograph).toEqual(plate.photograph);
    const restored=new World();
    restoreWorld(restored,JSON.parse(JSON.stringify(snapshotWorld(world))));
    const s=studio(restored);
    const buyer=restored.mobiles.get(second.mob.serial);
    const seller=restored.mobiles.get(first.mob.serial);
    s.run(buyer,'auction','buy','1');
    const bought=s.photos()[0];
    expect(bought.parent).toBe(second.pack.serial);
    expect(bought.photograph).toEqual(plate.photograph);
    s.use(seller,bought);
    expect(s.api.gumps.send).not.toHaveBeenCalled();
    s.use(buyer,bought);
    expect(s.api.gumps.send.mock.lastCall[1].texts[2]).toBe('Selene');
    const again=new World();
    restoreWorld(again,JSON.parse(JSON.stringify(snapshotWorld(restored))));
    expect(again.items.get(bought.serial).photograph).toEqual(plate.photograph);
  });
});
