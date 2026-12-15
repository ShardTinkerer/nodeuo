import { afterEach, describe, expect, it, vi } from 'vitest';
import * as protocol from '@uo/protocol';
import { World } from '../src/world/world.js';
import { killMobile } from '../src/corpse.js';
import { createVault } from '../src/lab/vault.js';
import { center } from '../src/lab/green-acres.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import { dispatchItemEvent, unregisterItemScript } from '../src/world/item-scripts.js';
import { snapshotWorld, restoreWorld } from '../src/world/persistence.js';
import { landProvider } from '../src/world/land-provider.js';
import { tileDataTable } from '../src/world/movement.js';
import { createMovement } from '../src/world/movement-core.js';

// CI checkouts have no proprietary map. Prefer the actual exported facet
// whenever present, otherwise exercise the same resolver on a flat fixture.
const meadow = landProvider.landAt(1,5870,1257) ? landProvider :
  {landAt:()=>({tileId:3,z:0}),staticsAt:()=>[]};
const {resolveStep,setRuntimeSolidAt} = createMovement(meadow,tileDataTable);

afterEach(() => {
  vi.unstubAllEnvs();
  unregisterItemScript('gm-land-ember-vault');
  setRuntimeSolidAt(null);
});

function setup(snapshot) {
  vi.stubEnv('UO_LAB_CHILD','1');
  const world = new World();
  if (snapshot) restoreWorld(world,JSON.parse(JSON.stringify(snapshot)));
  const handlers = {refreshSurroundings:vi.fn()};
  const game = createScriptGameApi({world,handlers,protocol});
  const ctx = {
    world,game,handlers,protocol,landProvider:meadow,connections:new Set(),
    scriptRuntime:{api:{gumps:{send:vi.fn()}}},
    monsters:{get:()=>true},
    spawnFactory:(w,kind,p)=>Object.assign(w.createMobile({...p,body:50,name:kind}),{kind}),
  };
  setRuntimeSolidAt(function*(map,x,y) {
    for (const id of world.sectors.itemSerialsAt(map,x,y)) {
      const i=world.items.get(id);
      if (i.x===x && i.y===y && i.solid) yield i;
    }
  });
  const vault = createVault(ctx);
  function connect(name,accessLevel='Player') {
    let mob = [...world.mobiles.values()].find(m=>m.name===name);
    if (!mob) {
      mob=world.createMobile({...center,name});
      mob.isPlayer=true;
      mob.accountName=name;
      world.createItem({itemId:0xe75,parent:mob.serial,layer:21});
    }
    const client = {mobile:mob,account:{username:name,accessLevel},send:vi.fn(),sendSystemMessage:vi.fn()};
    mob.client=client;
    ctx.connections.add(client);
    world.markMobileOnline(mob);
    return mob;
  }
  const gm=connect('architect','Admin');
  const items = ()=>[...world.items.values()];
  const get = role=>items().find(i=>i.vaultRole===role);
  const guard = n=>world.mobiles.get(get('atlas').vaultRun.guards[n].serial);
  const act = (mob,role,walk=false)=>{
    const item = get(role);
    game.mobile.move(mob,{...item,x:item.x,y:item.y+1,z:0});
    return dispatchItemEvent(world,item,walk?'onWalkOn':'onUse',mob);
  };
  return {gm,vault,ctx,world,items,connect,get,guard,act};
}

// Exercise the same movement resolver as the live server with real meadow
// height data, rather than verifying the generator against its own graph.
function reachable(mob) {
  const tiles = [[mob.x,mob.y]];
  const seen = new Set([mob.x*10000+mob.y]);
  for (const [x,y] of tiles) {
    for (const [a,b] of [[x+1,y],[x-1,y],[x,y+1],[x,y-1]]) {
      const id=a*10000+b;
      if (seen.has(id)||resolveStep(1,x,y,0,a,b)!==0) continue;
      seen.add(id);
      tiles.push([a,b]);
      if (tiles.length>330) throw Error('Open boundary');
    }
  }
  return target=>tiles.some(([x,y])=>Math.max(Math.abs(x-target.x),Math.abs(y-target.y))<=1);
}

describe('Green Acres · Ember Vault',() => {
  it('refuses to build on a normal shard',()=>{
    vi.stubEnv('UO_LAB_CHILD','0');
    expect(()=>createVault({world:new World()})).toThrow(/GM Land/);
  });

  it('generates repeatable connected rooms with a sealed finale on the real flat meadow',()=>{
    const {gm,vault,get,items}=setup();
    const shapes = new Set();
    function shape(seed) {
      const state = vault.enter(gm,seed);
      expect(state.objects).toBeLessThan(370);
      expect(state.entry.x-center.x).toBeGreaterThan(96);
      const near = reachable(gm);
      expect(near(get('atlas'))).toBe(true);
      expect(near(get('lever0'))).toBe(true);
      expect(near(get('lever1'))).toBe(true);
      expect(near(get('treasure'))).toBe(false);
      return items().filter(i=>i.vaultId).map(i=>[i.x,i.y,i.itemId].join('/')).join(',');
    }
    for (const seed of [0,1,2,3,4,5,6,7,8,9,10,4294967295]) shapes.add(shape(seed));
    expect(shapes.size).toBeGreaterThan(8);
    expect(shape(685)).toBe(shape(685));
    vault.clear();
    expect(items().filter(i=>i.vaultId)).toHaveLength(0);
  });

  it('requires real deaths and close interaction, lights both pedestals, then pays each party member once',()=>{
    const {gm,vault,ctx,get,items,connect,guard,world,act}=setup();
    const ally=connect('Guest');
    vault.enter(gm,91);
    vault.enter(ally);
    act(gm,'atlas');
    expect(ctx.scriptRuntime.api.gumps.send.mock.calls[0][1].texts).toContain('Crown');
    act(gm,'lever0');
    expect(vault.status().switches).toBe(0);
    killMobile(world,guard(0),gm);
    ctx.game.mobile.move(gm,center);
    dispatchItemEvent(world,get('lever0'),'onUse',gm);
    expect(vault.status().switches).toBe(0);
    act(gm,'lever0');
    act(ally,'lever0');
    expect(vault.status().switches).toBe(1);
    killMobile(world,guard(1),ally);
    act(ally,'lever1');
    expect(get('seal')).toBeUndefined();
    expect(reachable(ally)(get('treasure'))).toBe(true);
    act(ally,'treasure');
    expect(vault.status().claimed).toBe(0);
    killMobile(world,guard(4),ally);
    act(ally,'treasure');
    act(ally,'treasure');
    act(gm,'treasure');
    expect(vault.status()).toMatchObject({seed:91,complete:true,claimed:2,entrants:2});
    const bags=items().filter(i=>i.name==='Ember cache · 91');
    expect(bags).toHaveLength(2);
    expect(items().filter(i=>i.parent===bags[0].serial)).toHaveLength(3);
    act(ally,'return',true);
    expect(ally).toMatchObject(center);
    vault.clear();
    expect(gm).toMatchObject(center);
    expect(world.mobiles.size).toBe(2);
    expect(items().filter(i=>i.name==='Ember cache · 91')).toHaveLength(2);
  });

  it('reconnects the same level and its remaining guard through save and restore',()=>{
    const first=setup();
    first.vault.enter(first.gm,309);
    killMobile(first.world,first.guard(1),first.gm);
    first.act(first.gm,'lever1');
    const {gm,vault,act,get,world,guard}=setup(snapshotWorld(first.world));
    expect(vault.status()).toMatchObject({switches:1,open:false,entrants:1});
    vault.enter(gm);
    killMobile(world,guard(0),gm);
    act(gm,'lever0');
    expect(vault.status().open).toBe(true);
    expect(get('seal')).toBeUndefined();
    vault.clear();
    expect(world.mobiles.size).toBe(1);
  });

  it('protects the previous run on invalid seeds, unauthorized rebuilds, occupied terrain and allocation errors',()=>{
    const {gm,ctx,world,vault,get,connect,items}=setup();
    const before=vault.enter(gm,100);
    const original=get('atlas');
    const guest=connect('Player');
    expect(()=>vault.enter(guest,10)).toThrow(/game master/);
    expect(()=>vault.enter(gm,1.5)).toThrow(/integer/);
    const obstacle=world.createItem({...before.entry,itemId:0x58,solid:true});
    expect(()=>vault.enter(gm,123)).toThrow(/scenery/);
    world.destroyItem(obstacle.serial);
    const first=ctx.spawnFactory;
    ctx.spawnFactory=(w,kind,p)=>kind==='headless'?null:first(w,kind,p);
    expect(()=>vault.enter(gm,34)).toThrow(/summon/);
    expect(get('atlas')).toBe(original);
    expect(vault.status()).toEqual(before);
    expect(items().filter(i=>i.vaultId)).toHaveLength(before.objects);
    expect(world.mobiles.size).toBe(6);
    expect(gm).toMatchObject(before.entry);
  });

  it('leaves other props, player deposits, unrelated monsters and controlled creatures untouched on rebuild',()=>{
    const {world,vault,gm,guard,connect}=setup();
    const ally=connect('Second');
    const {entry}=vault.enter(gm,102);
    vault.enter(ally);
    const corpse=killMobile(world,guard(1),ally);
    const deposit=world.createItem({itemId:0xf16,parent:corpse.serial});
    const prop=world.createItem({...entry,itemId:0x1224,movable:true});
    const guest=world.createMobile({...entry,body:44});
    const owned=guard(2);
    owned.controlMaster=ally.serial;
    vault.enter(gm,222);
    expect(ally).toMatchObject(center);
    expect(world.mobiles.get(guest.serial)).toBe(guest);
    expect(world.mobiles.get(owned.serial)).toBe(owned);
    for(const i of [corpse,deposit,prop]) expect(world.items.get(i.serial)).toBe(i);
    expect(vault.status().seed).toBe(222);
  });
});
