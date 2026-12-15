import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as protocol from '@uo/protocol';
import register from '../../scripts/src/commands/housing/architect.js';
import { registerLetters } from '../../scripts/src/items/behaviors/_letters.js';
import * as auctionHouse from '../src/systems/economy/auction-house.js';
import { validateGumpDefinition } from '../src/net/gump-security.js';
import { World } from '../src/world/world.js';
import { HouseRegistry } from '../src/systems/housing/houses.js';
import { HouseWards } from '../src/systems/housing/wards.js';
import { architect } from '../src/systems/housing/architect.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import { landProvider } from '../src/world/land-provider.js';
import { serializeItem } from '../src/world/persistence.js';

const catalog=JSON.parse(readFileSync(new URL('../../scripts/src/data/config/housedata.json',import.meta.url)));
afterEach(()=>vi.restoreAllMocks());

function setup() {
  const world=new World();
  const game=createScriptGameApi({world,protocol});
  const houses=new HouseRegistry().attachWorld(world);
  houses.setCustomPieceCatalog(catalog);
  const wards=new HouseWards({world,houses,dayNight:{hourOfDay:()=>18,season:0}});
  const api={world,game,protocol,houses,ctx:{wards},systems:{auctionHouse},gumps:{send:vi.fn((state,definition)=>validateGumpDefinition(definition))},
    commands:{register:vi.fn(),unregister:vi.fn()},targeting:{request:vi.fn()}};
  register(api);
  registerLetters(api);
  const [cmd,letter]=api.commands.register.mock.calls.map(args=>args[0]);
  const pick=item=>api.targeting.request.mock.calls.at(-1)[1](item);
  const last=()=>api.gumps.send.mock.calls.at(-1);
  const reply=buttonId=>last()[2]({buttonId});
  function player(name,x) {
    const mob=world.createMobile({name,map:1,x,y:100,z:0});
    mob.hp=50;
    const state=mob.client={mobile:mob,send:vi.fn(),sendItem:vi.fn(),sendRemove:vi.fn(),sendSystemMessage:vi.fn(),_visibleItems:new Set()};
    world.markMobileOnline(mob);
    const pack=world.createItem({itemId:0xe75,parent:mob.serial,layer:21});
    const give=data=>world.createItem({...data,map:1,parent:pack.serial});
    const coins=give({itemId:0xeed,amount:500});
    const paper=give({itemId:0x0ef3,definitionId:'blank-scroll',amount:3});
    const h=houses.place(mob,{map:1,x1:x-2,x2:x+10,y1:97,y2:109,z:0,customizable:true});
    const fixture=(dx,id=0xc37)=>{
      const it=world.createItem({map:1,x:x+dx,y:101,z:0,itemId:id,movable:false});
      state._visibleItems.add(it.serial);h.lockdowns.add(it.serial);
      return it;
    };
    const run=(text,action=cmd)=>action.run({sender:mob,state,args:text.split(' ')});
    const read=()=>[...world.items.values()].find(it=>it.parent===pack.serial && it.letter);
    return {mob,h,state,pack,coins,paper,fixture,run,read};
  }
  const owner=player('Owner',100), buyer=player('Buyer',130);
  const source=owner.fixture(1), sensor=owner.fixture(2);
  const change={name:'Autumn hall',enabled:true,effect:'change',form:'garden',hue:0,targets:[source.serial],
    when:'always',audience:'everyone',list:'friends',trigger:{type:'phrase',seconds:15,value:'Never share',anchor:sensor.serial}};
  wards.edit(owner.mob,{houseId:owner.h.id,revision:0,rules:[change,{...change,form:'lantern',targets:[sensor.serial],trigger:null}]});
  const trade=()=>{
    owner.run('sell 120');pick(owner.read());
    buyer.run('market');reply(1);
    expect(last()[1].texts.join(' ')).toContain('Buy for 120 gp');
    const buy=last()[2];
    buy({buttonId:2});buy({buttonId:2});
    expect(buyer.coins.amount).toBe(380);
    const gold=[...world.items.values()].filter(i=>i.parent===owner.pack.serial&&i.itemId===0xeed);
    expect(gold.reduce((sum,i)=>sum+i.amount,0)).toBe(620-auctionHouse.listingFee(120));
  };
  return {owner,buyer,world,api,wards,houses,pick,reply,last,trade,letter,source,sensor};
}

describe('architect profession and portable mechanisms',()=>{
  it('sells a real installation, redacts secrets and local ids and binds distinct local objects atomically',()=>{
    const {owner,buyer,pick,reply,last,trade,world,source,sensor}=setup();
    owner.run('kit 1 2');pick(owner.paper);
    expect(owner.paper.amount).toBe(2);
    const serialized=JSON.stringify(serializeItem(owner.read()).letter);
    expect(serialized).not.toContain('never share');
    for (const id of [source.serial,sensor.serial]) expect(serialized).not.toContain(String(id));
    trade();
    const paper=buyer.read();
    expect(paper.letter.kit.sockets).toHaveLength(2);
    const local=buyer.fixture(1), trigger=buyer.fixture(2);
    buyer.run('install Night falls');pick(paper);
    pick(local);pick(local);
    expect(world.items.has(paper.serial)).toBe(true);
    buyer.run('install Night falls');pick(paper);pick(local);pick(trigger);
    buyer.h.lockdowns.delete(trigger.serial);reply(1);
    expect(world.items.has(paper.serial)).toBe(true);
    expect(buyer.h.wards??[]).toHaveLength(0);
    buyer.h.lockdowns.add(trigger.serial);
    buyer.run('install Night falls');pick(paper);pick(local);pick(trigger);
    const confirm=last()[2];confirm({buttonId:1});confirm({buttonId:1});
    expect(world.items.has(paper.serial)).toBe(false);
    expect(buyer.h.wards).toMatchObject([
      {form:'garden',targets:[local.serial],list:'owners',audience:'invited',trigger:{anchor:trigger.serial,value:'night falls'}},
      {form:'lantern',targets:[trigger.serial]},
    ]);
    owner.run('market');
    expect(last()[1].texts.join(' ')).toContain('Draughtsman');
  });

  it('previews and sells a signed plan and imports it into a different house without moving the original',()=>{
    const {owner,buyer,trade,pick,last,letter}=setup();
    const design={name:'Atrium',tiles:[{kind:'floor',x:2,y:2,z:7,g:catalog.floors[0].styles[0].pieces[0]}]};
    owner.h.customTemplates={Atrium:design};
    owner.run('plan Atrium',letter);pick(owner.paper);
    owner.run('view');pick(owner.read());
    expect(last()[1].texts.join(' ')).toContain('Storey 1/1');
    trade();
    buyer.run('study Dawn',letter);pick(buyer.read());
    expect(buyer.h.customTemplates.Dawn).toMatchObject({tiles:design.tiles,author:'Owner'});
    expect(buyer.h.tiles??[]).toHaveLength(0);
  });

  it('reviews a co-owner suggestion without granting commit or inspecting a private draft',()=>{
    const {owner,buyer,houses,pick}=setup(), h=owner.h;
    const {mob}=buyer;
    expect(houses.beginEditing(h,owner.mob)).toBe(true);
    mob.x=101;
    h.coowners.add(mob.serial);
    const revision=h.editing.revision;
    const apply=(command,change)=>architect(houses,h,{command,revision,change});
    expect(()=>houses.suggest(h,mob,revision,{mode:'floor',rect:[0,0,2,2],floor:1})).toThrow(/closed/);
    apply('share',{shared:true});
    buyer.run('studio room 1');pick({x:99,y:98});pick({x:104,y:101});
    const plan=apply('open').plan;
    expect(plan.proposals).toHaveLength(1);
    expect(plan.rows).toHaveLength(0);
    expect(plan.furnishings.some(row=>row[3]===0xffffff)).toBe(true);
    expect(houses.beginEditing(h,mob)).toBe(false);
    const change=plan.proposals[0].proposal;
    expect(apply('preview',change).plan.rows.length).toBeGreaterThan(1);
    expect(h.editing.tiles).toHaveLength(0);
    expect(apply('apply',change).plan.proposals).toEqual([]);
    expect(apply('apply',change).ok).toBe(false);
    expect(houses.undoCustom(h)).toBe(true);
    expect(h.editing.tiles).toEqual([]);
  });

  it('keeps a door mechanism at its original hinge across rebuilds and deactivates it when demolished',()=>{
    const {owner,houses,world,wards,sensor}=setup();
    const h=owner.h;
    const door={kind:'door',x:101,y:102,z:7,g:1657};
    houses._materializeCustomTiles(h,[door]);
    const old=h.customItemSerials[0];
    const rule={...h.wards[0],form:'lock',targets:[old]};
    wards.edit(owner.mob,{houseId:h.id,revision:h.wardRevision,rules:[rule]});
    const revision=h.wardRevision;
    const current=world.items.get(old);
    current.door.closedX=current.x;
    current.x--;
    houses._materializeCustomTiles(h,[door]);
    const replacement=h.customItemSerials[0];
    expect(replacement).not.toBe(old);
    expect(h.wardRevision).toBeGreaterThan(revision);
    expect(h.wards[0]).toMatchObject({enabled:true,targets:[replacement],trigger:{anchor:sensor.serial}});
    houses._materializeCustomTiles(h,[{...door,x:102}]);
    expect(h.wards[0].enabled).toBe(false);
  });

  it('moves a locked furnishing and undoes it, respecting ownership, occupancy and active sensors',()=>{
    const {owner,buyer,pick,reply,sensor,houses,api}=setup();
    vi.spyOn(landProvider,'landAt').mockReturnValue({tileId:3,z:0});
    vi.spyOn(landProvider,'staticsAt').mockReturnValue([]);
    const decoration=owner.fixture(-1);
    owner.run('furnish');pick(decoration);reply(4);
    expect(decoration.y).toBe(102);
    reply(5);expect(decoration.y).toBe(101);
    const move=item=>houses.arrange(owner.mob,item,0,1,api.game.item.move);
    expect(()=>move(sensor)).toThrow(/sensor/);
    expect(()=>move(buyer.fixture(0))).toThrow(/decoration/);
    expect(()=>houses.arrange(owner.mob,decoration,1,0,api.game.item.move)).not.toThrow();
    expect(()=>houses.arrange(owner.mob,decoration,1,0,api.game.item.move)).toThrow(/occupied/);
  });
});
