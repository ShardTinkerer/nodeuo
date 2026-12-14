import { afterEach, expect, it, vi } from 'vitest';
import * as protocol from '@uo/protocol';
import { World } from '../src/world/world.js';
import { MonsterRegistry } from '../src/world/monsters.js';
import { AIScheduler } from '../src/world/ai.js';
import { resolveItemType } from '../src/world/item-types.js';
import { setItemParent } from '../src/world/items.js';
import { registerItemScript, unregisterItemScript, getItemScript, dispatchItemEvent } from '../src/world/item-scripts.js';
import { snapshotWorld, restoreWorld, serializeItem } from '../src/world/persistence.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import { killMobile } from '../src/corpse.js';
import { effectiveStat } from '../src/combat-formulas.js';
import * as peerlessBosses from '../src/systems/bosses/peerless-bosses.js';
import * as peerless from '../src/systems/bosses/peerless.js';
import * as instancedPeerless from '../src/systems/bosses/instanced-peerless.js';
import monsters from '../../scripts/src/data/config/monsters.json';
import aggressive from '../../scripts/src/npcs/ai/aggressive.js';
import encounter from '../../scripts/src/systems/twisted-weald.js';
import { XML_OBJECT_BUILDERS } from '../../scripts/src/items/scripts/world/xml-objects.js';
import { applyXmlSpawners } from '../../scripts/src/commands/admin/xmlload.js';

const cleanup = [];
afterEach(() => {
  vi.useRealTimers();
  while (cleanup.length) cleanup.pop()();
  unregisterItemScript('twisted-weald-key');
  peerless._resetArenasForTest();
  instancedPeerless.reset();
});

function fixture() {
  const world = new World();
  const api = {
    world, game:createScriptGameApi({ world, protocol, query:{findStandingZ:(map,x,y,z)=>z} }), protocol,
    events:world.events, lifecycle:{ event:(bus,name,fn)=>fn ? bus.on(name,fn) : world.events.on(bus,name) },
    itemTypes:{ resolve:resolveItemType },
    itemScripts:{ register:registerItemScript, unregister:unregisterItemScript, get:getItemScript },
    systems:{ peerlessBosses, peerless, instancedPeerless }, ctx:{}, ai:new AIScheduler(world, {}), combat:{},
    commands:{ register() {}, unregister() {} }, monsters:new MonsterRegistry(),
    spawner:{groups:new Map(), add(group) { this.groups.set(group.id,group); }},
    gumps:{send(state,opts,reply) {
      state.lines = opts.texts;
      state.confirm = () => reply({buttonId:106});
    }},
  };
  const names = ['gnaw','irk','lady-sabrix','lady-lissith'];
  for (const row of monsters.filter(m => names.includes(m.definitionId) || m.definitionId === 'dread-horn')) api.monsters.register(row);
  cleanup.push(aggressive(api), encounter(api));
  registerItemScript(XML_OBJECT_BUILDERS.map(b=>b(api)).find(s=>s.name==='twisted-weald-key'));
  const seed = api.systems.worldContentSeeds.get('twisted-weald');
  expect(seed.apply().added).toBe(2);
  expect(seed.apply().added).toBe(0);
  const altar = api.game.findItem(i=>i.script==='twisted-weald-altar');
  const exit = api.game.findItem(i=>i.script==='twisted-weald-exit');
  const makePlayer = () => {
    const m = world.createMobile({x:2171,y:1255,z:-60,map:2,name:'Hunter',str:100,dex:90,int:80,hp:100});
    m.client = {mobile:m,send:vi.fn(),sendSystemMessage:vi.fn()};
    api.game.item.create({itemId:0xe75,layer:21,parent:m.serial});
    return m;
  };
  const player = makePlayer();
  const pack = api.game.inventory.findBackpack(player);
  const keys = () => [...api.game.inventory.packItems(player)].filter(i=>i.script==='twisted-weald-key');
  const use = (m=player) => dispatchItemEvent(world,altar,'onUse',m);
  const boss = () => api.game.findMobile(m=>m.kind==='dread-horn');
  const gather = () => {
    applyXmlSpawners(api,{facets:[2]});
    for (const id of ['BlightedCotton','ThornyBriar']) {
      const item = api.game.findItem(i=>i.definitionId===id);
      expect(item).toMatchObject({blessed:true,movable:true,script:'twisted-weald-key'});
      setItemParent(world,item,pack.serial);
      dispatchItemEvent(world,item,'onPickUp',player);
    }
    for (const name of names) {
      const group = [...api.spawner.groups.values()].find(g=>g.kinds.some(k=>(k.kind??k[0])===name));
      expect(group,name).toBeDefined();
      const victim = api.ctx.spawnFactory(world,name,{map:group.map,x:group.rect.x1,y:group.rect.y1,z:-60});
      const corpse = killMobile(world,victim,player);
      const item = [...api.game.inventory.childrenOf(corpse)].find(i=>i.script==='twisted-weald-key');
      expect(item,name).toMatchObject({blessed:true,parent:corpse.serial});
      setItemParent(world,item,pack.serial);
    }
    expect(keys()).toHaveLength(6);
  };
  return {api,world,altar,exit,player,pack,makePlayer,gather,keys,use,boss,seed};
}

it('collects two XML sources and four real drops, enters as a party, kills Dread Horn and leaves',()=>{
  const {api,world,altar,exit,makePlayer,player,keys,use,boss,gather}=fixture();
  const member=makePlayer(), outsider=makePlayer();
  api.party={partyOf:()=>({members:[player.serial,member.serial]})};
  gather();
  use();
  expect(player.client.lines[0]).toContain('6/6');
  player.client.confirm();
  expect(keys()).toHaveLength(0);
  expect(player).toMatchObject({x:2151,y:1261,map:2});
  expect(member.x).toBe(2171);
  use(outsider);
  expect(outsider.x).toBe(2171);
  use(member);
  expect(member.x).toBe(2151);
  const monster=boss();
  expect(monster).toMatchObject({x:2137,y:1247,z:-60,body:257,kind:'dread-horn',hp:20000});
  expect(api.ai.bindings.has(monster.serial)).toBe(true);
  monster.hp=4000;
  peerlessBosses.tickBosses(world,8100,{findTargetsInRange:()=>[player]});
  expect(monster.hp).toBe(4000);
  expect(effectiveStat(player,'str')).toBe(80);
  expect(effectiveStat(player,'str',Date.now()+61_000)).toBe(100);
  expect(serializeItem(altar).peerless.members).toEqual([player.serial,member.serial]);
  const corpse=killMobile(world,monster,player);
  expect([...api.game.inventory.childrenOf(corpse)].some(i=>i.definitionId==='DreadHornMane')).toBe(true);
  expect(altar.peerless.readyAt).toBeGreaterThan(Date.now());
  expect(instancedPeerless.isOccupied('dread-horn')).toBe(false);
  api.game.mobile.move(player,{x:exit.x,y:exit.y,z:exit.z});
  dispatchItemEvent(world,exit,'onWalkOn',player);
  expect(player).toMatchObject({map:2,x:1448,y:1537,z:-28});
});

it('revalidates the altar, keys and spawn before charging and will not award forged or stale keys',()=>{
  const {api,world,player,keys,gather,use,boss,pack}=fixture();
  gather();
  const first=keys()[0];
  const forged=api.game.mobile.giveItem(player,{itemId:first.itemId,name:first.name,blessed:true});
  use();
  setItemParent(world,first,null);
  player.client.confirm();
  expect(boss()).toBeNull();
  expect(api.game.itemBySerial(forged.serial)).toBe(forged);
  setItemParent(world,first,pack.serial);
  use();player.map=0;player.client.confirm();player.map=2;
  expect(boss()).toBeNull();
  first.spawnedAt=Date.now()-8*86_400_000;
  use();player.client.confirm();
  expect(boss()).toBeNull();
  first.spawnedAt=Date.now();
  const original=api.ctx.spawnFactory;
  api.ctx.spawnFactory=(world,kind,pos)=>{ original(world,kind,pos); throw new Error('test spawn rollback'); };
  use();player.client.confirm();
  expect(boss()).toBeNull();
  expect(keys()).toHaveLength(6);
  expect(instancedPeerless.isOccupied('dread-horn')).toBe(false);
  api.ctx.spawnFactory=original;
  use();player.client.confirm();
  expect(boss()).toBeTruthy();
  expect(keys()).toHaveLength(0);
});

it('persists an active hunt and releases an abandoned arena after the timer',()=>{
  const {api,world,altar,gather,player,use,boss}=fixture();
  gather();use();player.client.confirm();
  const serial=boss().serial;
  const snap=JSON.parse(JSON.stringify(snapshotWorld(world)));
  restoreWorld(world,snap);
  const restored=api.game.itemBySerial(altar.serial);
  expect(restored.peerless.bossSerial).toBe(serial);
  dispatchItemEvent(world,restored,'onTick',1000);
  expect(boss().serial).toBe(serial);
  restored.peerless.expiresAt=Date.now()-1;
  dispatchItemEvent(world,restored,'onTick',1000);
  expect(boss()).toBeNull();
  expect(instancedPeerless.isOccupied('dread-horn')).toBe(false);
});
