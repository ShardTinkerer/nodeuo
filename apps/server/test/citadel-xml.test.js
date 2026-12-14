import { afterEach, expect, it, vi } from 'vitest';
import * as protocol from '@uo/protocol';
import { World } from '../src/world/world.js';
import { resolveItemType } from '../src/world/item-types.js';
import { dispatchItemEvent, getItemScript, registerItemScript, unregisterItemScript } from '../src/world/item-scripts.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import { MonsterRegistry } from '../src/world/monsters.js';
import { AIScheduler } from '../src/world/ai.js';
import { Spawner } from '../src/spawner.js';
import { killMobile } from '../src/corpse.js';
import { snapshotWorld, restoreWorld } from '../src/world/persistence.js';
import * as quests from '../src/systems/quests/quests.js';
import * as mlQuests from '../src/systems/quests/mlquests.js';
import * as peerlessBosses from '../src/systems/bosses/peerless-bosses.js';
import monsters from '../../scripts/src/data/config/monsters.json';
import items from '../../scripts/src/data/config/items.json';
import aggressive from '../../scripts/src/npcs/ai/aggressive.js';
import journal from '../../scripts/src/commands/quest/questbook.js';
import { applyXmlSpawners } from '../../scripts/src/commands/admin/xmlload.js';
import { CITADEL_BUILDERS, CITADEL_ITEMS, CITADEL_QUESTS, registerCitadelMonsters, citadelLoot } from '../../scripts/src/items/scripts/world/citadel.js';

const cleanup=[];
afterEach(()=>{
  vi.restoreAllMocks();
  vi.useRealTimers();
  while(cleanup.length) cleanup.pop()();
  mlQuests.clearAll();
});

function fixture() {
  const world = new World();
  const commands = new Map();
  const api = {
    world, game:createScriptGameApi({world,protocol}), protocol, events:world.events,
    itemTypes:{ resolve:resolveItemType }, itemScripts:{get:getItemScript},
    templates:new Map(items.map(t=>[t.definitionId,t])), mlQuests, quests,
    lifecycle:{event:(bus,key,fn)=>fn ? bus.on(key,fn) : world.events.on(bus,key)},
    systems:{peerlessBosses}, ctx:{}, ai:new AIScheduler(world, {}), combat:{},
    commands:{register:cmd=>commands.set(cmd.name,cmd), unregister:key=>commands.delete(key)},
    monsters:new MonsterRegistry(),
    gumps:{send(state,opts,reply) {
      state.lines=opts.texts;
      state.click=(idx=0)=>reply({buttonId:100+idx});
    }},
  };
  api.spawner = new Spawner(world,(...args)=>api.ctx.spawnFactory(...args));
  for (const row of monsters) api.monsters.register(row);
  cleanup.push(aggressive(api),registerCitadelMonsters(api),journal(api));
  for (const def of CITADEL_QUESTS) mlQuests.registerQuest(def);
  for (const build of CITADEL_BUILDERS) {
    const script=build(api);
    registerItemScript(script);
    cleanup.push(()=>unregisterItemScript(script.name));
  }
  api.events.on('mobile:killed',ev=>citadelLoot(api,ev));
  expect(applyXmlSpawners(api,{facets:[4],fileFilter:'citadel crate'}).items).toBe(1);
  applyXmlSpawners(api,{facets:[3]});
  const sects=new Map();
  for (const group of api.spawner.groups.values()) {
    if (group.rect.x1>=300 || group.rect.y1<1700 || group.rect.y1>2100) continue;
    for (const member of group.kinds) {
      if (!/^(serpentsfang|tigersclaw|dragonsflame)/i.test(member.raw)) continue;
      expect(member.kind.replaceAll('-','')).toBe(member.raw.split('/')[0].toLowerCase());
      sects.set(member.kind,group);
    }
  }
  expect(sects.size).toBe(6);
  for (const row of CITADEL_ITEMS) api.game.item.create(row);
  const crate=api.game.findItem(i=>i.script==='citadel-crate');
  const altar=api.game.findItem(i=>i.station==='altar');
  const player=world.createMobile({name:'Sam',hp:100,body:400,map:4,x:crate.x,y:crate.y,z:crate.z});
  player.client={mobile:player,send:vi.fn(),sendSystemMessage:vi.fn()};
  api.game.item.create({itemId:0xe75,parent:player.serial,layer:21});
  const use=item=>dispatchItemEvent(world,item,'onUse',player);
  const accept=()=>{
    use(crate);player.client.click();
    use(crate);player.client.click(1);
    use(crate);player.client.click();
    expect(player).toMatchObject({map:3,x:107,y:1883});
    expect(mlQuests.listActive(player)).toHaveLength(2);
  };
  const defeat=kind=>{
    const {rect,map}=sects.get(kind);
    const enemy=api.spawner.spawn(kind,{map,x:rect.x1,y:rect.y1,z:0});
    expect(api.ai.bindings.has(enemy.serial)).toBe(true);
    killMobile(world,enemy,player);
  };
  const leaders=['serpents-fang-high-executioner','tigers-claw-master','dragons-flame-grand-mage'];
  const prepare=()=>{accept();for(const kind of leaders) defeat(kind);};
  const get=id=>api.game.inventory.findInPack(player,i=>i.definitionId===id);
  const fight=()=>api.game.findMobile(m=>m.kind==='travesty');
  const turn=id=>commands.get('mlquest').run({sender:player,state:player.client,args:['turn',id]});
  return {api,world,altar,crate,player,defeat,prepare,get,fight,turn,use,accept};
}

it('maps all six sect classes from XML to live AI, awards badges and exchanges the three keys for Travesty',()=>{
  const {api,world,altar,player,prepare,get,fight,turn,use,defeat}=fixture();
  prepare();
  for (const kind of ['serpents-fang-assassin','tigers-claw-thief','dragons-flame-mage']) {
    for(let i=0;i<4;i++) defeat(kind);
  }
  turn('black-order-badges');
  expect(get('TreasureBag')).toBeTruthy();
  expect([...api.game.inventory.childrenOf(get('TreasureBag'))]).toHaveLength(3);
  for (const type of ['SerpentFang','TigerClaw','DragonFlame']) expect(get(type+'Key')).toBeTruthy();
  use(altar);player.client.click();
  const boss=fight();
  expect(boss).toMatchObject({x:86,y:1955,map:3});
  expect(player.y).toBe(1955);
  for (const type of ['SerpentFang','TigerClaw','DragonFlame']) expect(get(type+'Key')).toBeNull();
  killMobile(world,boss,player);
  expect(get('OrdersFromMinax')).toBeTruthy();
  turn('evidence');
  expect(get('OrdersFromMinax')).toBeNull();
  expect([...api.game.inventory.childrenOf(get('RewardBox'))]).toHaveLength(6);
  use(api.game.findItem(i=>i.station==='return'));
  use(api.game.findItem(i=>i.station==='leave'));
  expect(player).toMatchObject({map:4,x:1355,y:779});
});

it('rejects a stale crate reply, insufficient offerings and an invalid spawn, then cleans up on abandon',()=>{
  const {api,world,crate,altar,player,accept,defeat,get,fight,use}=fixture();
  use(crate);player.x+=8;player.client.click();
  expect(mlQuests.listActive(player)).toHaveLength(0);
  player.x=crate.x;
  accept();
  defeat('serpents-fang-high-executioner');
  use(altar);player.client.click();
  expect(fight()).toBeNull();
  defeat('tigers-claw-master');defeat('dragons-flame-grand-mage');
  const broken=vi.spyOn(api.spawner,'spawn').mockReturnValueOnce(null);
  use(altar);player.client.click();
  expect(get('SerpentFangKey')).toBeTruthy();
  broken.mockRestore();
  use(altar);player.client.click();
  const boss=fight();
  expect(boss).toBeTruthy();
  const echo=world.createMobile({kind:'travesty-echo',x:88,y:1955,map:3,hp:500});
  boss._mirrors=[echo.serial];
  expect(mlQuests.abandon(player,'evidence')).toBe(true);
  dispatchItemEvent(world,altar,'onTick',1000);
  expect(fight()).toBeNull();
  expect(api.ai.bindings.has(boss.serial)).toBe(false);
  expect(api.game.mobileBySerial(echo.serial)).toBeNull();
});

it('restores a reservation and releases it after a disconnected summoner fails to return',()=>{
  vi.useFakeTimers();
  const {world,api,altar,player,prepare,use,fight}=fixture();
  prepare();use(altar);player.client.click();
  const serial=fight().serial;
  restoreWorld(world,JSON.parse(JSON.stringify(snapshotWorld(world))));
  const restored=api.game.itemBySerial(altar.serial);
  expect(restored._xmlData.travesty).toBe(serial);
  vi.advanceTimersByTime(119_000);
  dispatchItemEvent(world,restored,'onTick',1000);
  expect(fight().serial).toBe(serial);
  vi.advanceTimersByTime(1_000);
  dispatchItemEvent(world,restored,'onTick',1000);
  expect(fight()).toBeNull();
});
