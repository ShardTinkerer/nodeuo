import { describe,expect,it } from 'vitest';
import * as protocol from '@uo/protocol';
import { books,buildHandlers } from '../src/net/handlers.js';
import { Stage } from '../src/net/net-state.js';
import { World } from '../src/world/world.js';
import { HouseRegistry } from '../src/systems/housing/houses.js';
import { serializeItem } from '../src/world/persistence.js';
import { registerLetters } from '../../scripts/src/items/behaviors/_letters.js';
import readable from '../../scripts/src/items/scripts/tools/readable-book.js';
import { reviewDesign } from '../../scripts/src/commands/housing/_design-review.js';
import { validateGumpDefinition } from '../src/net/gump-security.js';

function fixture() {
  const world = new World();
  const houses = new HouseRegistry().attachWorld(world);
  const handlers=buildHandlers();
  const make=(name,x)=>{
    const mob=world.createMobile({name,map:1,x,y:100,z:0});
    const pack=world.createItem({itemId:0xe75,parent:mob.serial,layer:21});
    const packets=[],messages=[];
    const state=mob.client={mobile:mob,ctx:{world},stage:Stage.InWorld,packets,messages,
      send:packet=>packets.push(Buffer.from(packet)),sendSystemMessage:msg=>messages.push(msg)};
    mob.hp=40;
    return {mob,state,pack};
  };
  const alice=make('Alice',100),bob=make('Bob',102),eve=make('Eve',101);
  const parchment=world.createItem({itemId:3636,definitionId:'blank-scroll',amount:3,parent:alice.pack.serial});
  let command,target;
  const api={world,houses,protocol,books,game:{inventory:{isInPack:(item,user)=>world.items.get(item.parent)?.parent===user.serial}},
    commands:{register:cmd=>{command=cmd;}},
    targeting:{request:(_state,cb)=>{target=cb;}}};
  registerLetters(api);
  const run=(actor,text,...targets)=>{
    command.run({sender:actor.mob,state:actor.state,args:text.split(' ')});
    for (const picked of targets) {const cb=target;target=null;cb(picked);}
  };
  const script=readable(api);
  const open=(actor,item)=>{
    actor.state.packets.length=0;
    script.onUse(world,item,actor.mob);
    return actor.state.packets.filter(p=>p[0]===0x66).flatMap(p=>protocol.readBookPages(p).pages);
  };
  const newLetter=()=>{
    run(alice,'write',parchment);
    const item=[...world.items.values()].find(i=>i.letter);
    open(alice,item);
    handlers[0xd4](alice.state,protocol.openBookNew({
      serial:item.serial,writable:true,pages:2,title:'At the gate',author:'Forged name',
    }));
    handlers[0x66](alice.state,protocol.bookPages({serial:item.serial,pages:[['North'],['Hidden words']]}));
    return item;
  };
  return {alice,bob,eve,world,houses,run,newLetter,parchment,open,handlers};
}

describe('physical letters and blueprints',()=>{
  it('lets co-owners propose a component, rechecks the proposal and leaves the final decision to the owner',()=>{
    const {world,houses,alice,bob}=fixture();
    const h=houses.place(alice.mob,{map:1,x1:100,x2:110,y1:100,y2:110,z:0});
    h.coowners.add(bob.mob.serial);
    houses.beginEditing(h,alice.mob);
    houses.addCustomItem(h,'floor',0x31f4,100,100,7);
    const api={world,houses,protocol,gumps:{send:(state,gump,cb)=>{validateGumpDefinition(gump);state.answer=buttonId=>cb({buttonId});}}};
    reviewDesign(api,bob.state,h);
    bob.state.answer(6);
    expect(h.editing.tiles.length).toBe(1);
    expect(h.editing.review).toHaveLength(1);
    reviewDesign(api,alice.state,h);
    h.coowners.clear();
    alice.state.answer(10);
    expect(h.editing.tiles.length).toBe(1);
    h.coowners.add(bob.mob.serial);
    reviewDesign(api,alice.state,h);
    alice.state.answer(10);
    expect(h.editing.tiles[1]).toMatchObject({kind:'floor',x:102,y:100,z:7});
    expect(h.tiles).toEqual([]);
    expect(alice.state.packets.at(-1)[0]).toBe(0xbf);
    expect(houses.undoCustom(h)).toBe(true);
    expect(h.editing.tiles.length).toBe(1);
  });
  it('updates item-backed pages on the classic protocol and protects the server signature',()=>{
    const {alice,bob,newLetter,parchment,run,open,handlers}=fixture();
    const item=newLetter();
    expect(parchment.amount).toBe(2);
    expect(open(alice,item)).toEqual([['North'],['Hidden words']]);
    expect(item.title).toBe('At the gate');
    expect(item.author).toBe('Alice');
    run(alice,'sign',item);
    item.parent=bob.pack.serial;
    handlers[0x66](bob.state,protocol.bookPages({serial:item.serial,pages:[['Forged']]}));
    expect(open(bob,item)).toEqual([['North'],['Hidden words']]);
    expect(serializeItem(item)).toMatchObject({writable:false,author:'Alice',letter:{mode:'public',writer:alice.mob.serial}});
  });
  it.each(['seal','secret'])('projects %s even on a direct request for a private page',mode=>{
    const {alice,bob,eve,newLetter,run,open,handlers}=fixture();
    const item=newLetter();
    run(alice,mode,item,bob.mob);
    item.parent=eve.pack.serial;
    const pages=open(eve,item);
    expect(pages.flat()).not.toContain('Hidden words');
    expect(pages.length).toBe(mode==='secret'?2:0);
    const request=Buffer.alloc(13);
    request[0]=0x66;request.writeUInt16BE(13,1);request.writeUInt32BE(item.serial,3);
    request.writeUInt16BE(1,7);request.writeUInt16BE(2,9);request.writeUInt16BE(0xffff,11);
    handlers[0x66](eve.state,request);
    expect(Buffer.concat(eve.state.packets).includes('Hidden words')).toBe(false);
    item.parent=bob.pack.serial;
    expect(open(bob,item)).toEqual([['North'],['Hidden words']]);
  });
  it('transfers a normalized plan without touching the live design or sharing house access',()=>{
    const {world,houses,alice,bob,run,parchment}=fixture();
    const home=houses.place(alice.mob,{map:1,x1:100,x2:110,y1:100,y2:110,z:6});
    houses.beginEditing(home,alice.mob);
    houses.addCustomItem(home,'floor',0x31f4,101,101,13);
    houses.saveCustomTemplate(home,'Lobby');
    run(alice,'plan Lobby',parchment);
    const item=[...world.items.values()].find(i=>i.letter);
    expect(item.letter.plan.tiles[0]).toMatchObject({x:0,y:0,z:7});
    expect(serializeItem(item).letter.plan.name).toBe('Lobby');
    item.parent=bob.pack.serial;
    bob.mob.x=200;
    const recipient=houses.place(bob.mob,{map:1,x1:200,x2:210,y1:100,y2:110,z:2});
    run(bob,'study Corner',item);
    expect(recipient.customTemplates?.Corner?.tiles[0]).toMatchObject({x:0,y:0,z:9});
    expect(recipient.editing).toBeFalsy();
    expect(home.coowners.size).toBe(0);
    expect(houses.beginEditing(recipient,bob.mob)).toBe(true);
    expect(houses.applyCustomTemplate(recipient,'Corner',201,101)).toBe(1);
    expect(recipient.editing.tiles[0]).toMatchObject({x:201,y:101,z:9});
  });
});
