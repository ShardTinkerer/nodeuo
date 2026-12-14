import { afterEach, expect, it, vi } from 'vitest';
import * as protocol from '@uo/protocol';
import { World } from '../src/world/world.js';
import { MonsterRegistry } from '../src/world/monsters.js';
import { resolveItemType } from '../src/world/item-types.js';
import { AIScheduler } from '../src/world/ai.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import { buildScriptCombatApi } from '../src/net/handlers.js';
import * as spells from '../src/systems/spells/index.js';
import { setItemParent } from '../src/world/items.js';
import register from '../../scripts/src/spells/index.js';
import aggressive from '../../scripts/src/npcs/ai/aggressive.js';
import monsters from '../../scripts/src/data/config/monsters.json';
import build from '../../scripts/src/items/scripts/tools/magic-scroll.js';
import { applyXmlSpawners } from '../../scripts/src/commands/admin/xmlload.js';

const cleanup=[];
afterEach(()=>{
  vi.clearAllTimers();
  vi.useRealTimers();
  while(cleanup.length) cleanup.pop()();
});

function fixture() {
  vi.useFakeTimers();
  const world=new World();
  const pos={map:5,x:653,y:2900,z:0};
  const user=world.createMobile({...pos,hp:100,body:400});
  const state={mobile:user,send:vi.fn(),sendSystemMessage:vi.fn(),account:{accessLevel:'Player'}};
  user.client=state;
  user.mana=0;
  user.skills={55:120,56:120};
  const api={
    world, game:createScriptGameApi({world,protocol}), protocol, systems:{spells},combat:buildScriptCombatApi(world),
    itemTypes:{resolve:resolveItemType},spawner:{},ctx:{},monsters:new MonsterRegistry(),
    ai:new AIScheduler(world,{}),commands:{register(){},unregister(){}},
    targeting:{request:(s,cb,options)=>{s.answer=cb;s.cursor=options;}},
  };
  for (const m of monsters) api.monsters.register(m);
  api.ai.registerBehavior({name:'pet',tick(){}});
  cleanup.push(aggressive(api),register(api));
  const pack=api.game.item.create({itemId:0xe75,parent:user.serial,layer:21});
  const scroll=build(api);
  return {api,user,world,pack,state,pos,use:item=>scroll.onUse(world,item,user)};
}

it('targets a mobile with a real XML Nether Bolt scroll and consumes exactly one accepted cast',()=>{
  const {world,user,api,pack,state,pos,use}=fixture();
  applyXmlSpawners(api,{facets:[5],fileFilter:'mysticism scrolls 1'});
  const item=api.game.findItem(i=>i.spellId===677);
  expect(item).toMatchObject({script:'magic-scroll'});
  const victim=world.createMobile({...pos,x:655,hp:100});
  const answer=()=>state.answer({serial:victim.serial});
  use(item);
  expect(state.answer).toBeUndefined();
  setItemParent(world,item,pack.serial);
  use(item);state.answer(null);answer();
  expect(victim.hp).toBe(100);
  use(item);setItemParent(world,item,null);answer();
  expect(victim.hp).toBe(100);
  setItemParent(world,item,pack.serial);
  use(item);victim.x+=50;answer();victim.x-=50;
  expect(api.game.itemBySerial(item.serial)).toBe(item);
  use(item);
  expect(state.cursor.kind).toBe(0);
  answer();
  expect(victim.hp).toBeLessThan(100);
  const hp=victim.hp;
  answer();
  expect(victim.hp).toBe(hp);
  expect(user.hp).toBe(100);
  expect(user.mana).toBe(0);
  expect(api.game.itemBySerial(item.serial)).toBeNull();
});

it.each([[607,'pixie'],[608,'arcane-daemon']])('summons the expected controlled ally for spell %i',(spellId,kind)=>{
  const {api,user,state,use}=fixture();
  const item=api.game.mobile.giveItem(user,{itemId:0x2d57+spellId-607,spellId,amount:2,script:'magic-scroll'});
  use(item);
  expect(state.answer).toBeUndefined();
  const ally=api.game.findMobile(m=>m.kind===kind);
  expect(ally?.controlMaster).toBe(user.serial);
  expect(item.amount).toBe(1);
  use(item);
  expect(item.amount).toBe(1);
  vi.advanceTimersByTime(120_000);
  expect(api.game.mobileBySerial(ally.serial)).toBeNull();
});
